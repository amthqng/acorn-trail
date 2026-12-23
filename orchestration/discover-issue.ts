import { Agent, run } from '@openai/agents';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { role, clip } from './roles.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const review = z.object({
  outcome: z.string(),
  checks: z.string(),
  decision: z.string(),
});

async function main(): Promise<void> {
  if (!process.env.OPENAI_API_KEY) throw Error('Missing OPENAI_API_KEY');
  const issueNo = process.env.FEATURE_ISSUE_NUMBER ?? '';
  if (!/^\d+$/.test(issueNo)) throw Error('A numeric feature issue number is required');

  const raw = await readFile(join(root, 'inputs', 'feature-issue.json'), 'utf8');
  const issue = JSON.parse(raw) as { number?: number; title?: string; body?: string; pull_request?: unknown };
  if (issue.pull_request || issue.number !== Number(issueNo)) throw Error('Input must be a matching feature issue, not a PR');

  const title = (issue.title ?? '').slice(0, 300);
  const agent = new Agent({
    name: 'Acorn Trail feature discovery',
    model: process.env.ACORN_AGENT_MODEL || 'gpt-4.1-mini',
    outputType: review,
    instructions: (await role('discovery')) + '\nFor a small UI request, focus checks on behavior the player can see, including touch or keyboard access when relevant.',
    modelSettings: { maxTokens: 300 },
  });
  const response = await run(agent, `Issue #${issueNo}: ${title}\n${(issue.body ?? '').slice(0, 12000)}`, { maxTurns: 1 });
  if (!response.finalOutput) throw Error('Discovery returned no assessment');
  const outcome = clip(response.finalOutput.outcome, 30);
  const checks = clip(response.finalOutput.checks, 30);
  const decision = clip(response.finalOutput.decision, 30);
  const report = [
    `# Issue #${issueNo}: ${title}`,
    '',
    `- **Outcome** — ${outcome}`,
    `- **Acceptance** — ${checks}`,
    `- **Decision** — ${decision}`,
    '',
  ].join('\n');

  const outDir = join(root, 'artifacts', 'feature-discovery');
  await mkdir(outDir, { recursive: true });
  await Promise.all([
    writeFile(join(outDir, 'internal.md'), report, 'utf8'),
    writeFile(join(outDir, 'report.md'), report, 'utf8'),
    writeFile(join(outDir, 'comment.md'), `<!-- acorn-feature-discovery -->\n${report}`, 'utf8'),
  ]);
  console.log('Saved artifacts/feature-discovery/report.md');
}

main().catch((error: unknown) => {
  console.error('Discovery failed:', error instanceof Error ? error.message : 'unknown error');
  process.exitCode = 1;
});
