import { Agent, run } from '@openai/agents';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { role, clip } from './roles.js';

// QA gate before a candidate is merged into uat. Inputs are written by the
// qa-handoff job in product-pipeline.yml after its automated tests pass.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'artifacts', 'qa');
const Check = z.object({
  item: z.string(),
  status: z.enum(['PASS', 'FAIL', 'UNTESTED']),
  evidence: z.string(),
});
const Report = z.object({ checks: z.array(Check), summary: z.string() });

async function main(): Promise<void> {
  const no = process.env.ISSUE_NUMBER ?? '';
  if (!/^\d+$/.test(no)) throw Error('Missing issue number');
  const [issueRaw, commentsRaw, diff, tests] = await Promise.all([
    readFile(join(root, 'inputs', 'dev-issue.json'), 'utf8'),
    readFile(join(root, 'inputs', 'issue-comments.json'), 'utf8'),
    readFile(join(dir, 'diff.txt'), 'utf8'),
    readFile(join(dir, 'test-evidence.txt'), 'utf8'),
  ]);
  if (!tests.includes('AUTOMATED_QA_RESULT: PASS')) throw Error('Automated tests did not pass; QA agent will not run');
  if (!diff.trim()) throw Error('Empty candidate diff');
  const issue = JSON.parse(issueRaw) as { number: number; title: string; body?: string };
  if (issue.number !== Number(no)) throw Error('Issue mismatch');
  const comments = JSON.parse(commentsRaw) as Array<{ body?: string; user?: { login?: string } }>;
  const owner = process.env.GITHUB_REPOSITORY?.split('/')[0] ?? 'amthqng';
  const intake = comments.filter(c => (c.body ?? '').includes('<!-- acorn-tech-lead-gate -->')).at(-1)?.body ?? '';
  const section = (from: string, to: string) => intake.split(from)[1]?.split(to)[0]?.trim() ?? '';
  const inventory = section('### Required change inventory (Developer and independent QA)', '### Preserve unchanged');
  const criteria = section('### Acceptance criteria', '### Regression checks');
  const regression = section('### Regression checks', '### Architecture notes');
  if (!criteria) throw Error('No approved acceptance criteria found');
  const lastAccepted = comments.reduce((n, c, i) => c.user?.login === owner && (c.body ?? '').includes('UAT-ACCEPTED: #' + no + ' ') ? i : n, -1);
  const feedback = comments.slice(lastAccepted + 1)
    .filter(c => c.user?.login === owner && !/UAT-ACCEPTED:/i.test(c.body ?? ''))
    .map(c => (c.body ?? '').slice(0, 1500)).filter(Boolean).slice(-6).join('\n---\n');

  const agent = new Agent({
    name: 'Acorn Trail QA',
    model: process.env.ACORN_AGENT_MODEL || 'gpt-4.1',
    outputType: Report,
    instructions: await role('qa'),
    modelSettings: { maxTokens: 900 },
  });
  const result = await run(agent,
    `Issue #${no}: ${issue.title}\n${(issue.body ?? '').slice(0, 4000)}\n\n`
    + `ACCEPTANCE CRITERIA:\n${criteria}\n\nCHANGE INVENTORY:\n${inventory || 'None'}\n\nREGRESSION AREAS:\n${regression || 'None'}\n\n`
    + `OWNER FEEDBACK SINCE LAST ACCEPTANCE:\n${feedback || 'None'}\n\n`
    + `TEST EVIDENCE (written by CI after the tests passed):\n${tests}\n\n`
    + `CANDIDATE DIFF AGAINST uat:\n${diff.slice(0, 90000)}`,
    { maxTurns: 1 });
  const out = result.finalOutput;
  if (!out || !out.checks.length) throw Error('QA agent returned no checks');
  const checks = out.checks.slice(0, 8).map(c => ({ ...c, item: clip(c.item, 25), evidence: clip(c.evidence, 25) }));
  const verdict = checks.some(c => c.status === 'FAIL') ? 'FAIL' : 'PASS';
  const icon = { PASS: '✅', FAIL: '❌', UNTESTED: '⬜' } as const;
  const report = `<!-- acorn-qa-review -->\n## QA check: ${verdict}\n\n${clip(out.summary, 40)}\n\n`
    + checks.map(c => `- ${icon[c.status]} ${c.item}: ${c.evidence}`).join('\n')
    + (checks.some(c => c.status === 'UNTESTED') ? '\n\n⬜ items could not be checked automatically. Please check them during UAT.' : '')
    + '\n';
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'verdict.txt'), verdict + '\n');
  await writeFile(join(dir, 'report.md'), report);
  console.log('QA verdict: ' + verdict);
}
main().catch(e => { console.error(e); process.exitCode = 1; });
