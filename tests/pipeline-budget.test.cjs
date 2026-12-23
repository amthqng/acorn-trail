'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {policy}=require('../scripts/attempt-budget.cjs');
test('small changes select Luna low',()=>{const v=policy({number:83,title:'Fix panel border',body:'Remove border'},[],'amthqng');assert.equal(v.model,'gpt-6-luna');assert.equal(v.effort,'low');});

const {parseCodexUsage}=require('../scripts/agent-usage-report.cjs');
test('reports Codex token count',()=>{const x=parseCodexUsage('2026-10-24T02:11:48.423Z tokens used\n2026-10-24T02:11:48.424Z 193,763\n2026-10-24T02:11:48.425Z model: gpt-6.1-sol');assert.equal(x.tokens,193763);});

const bot={login:'github-actions[bot]'};
const issue={number:7,title:'Change label',body:'Rename the start button'};
const rev=policy(issue,[],'amthqng').revision;
const mark=(m,user=bot)=>({user,body:'<!-- '+m+':'+rev+' -->'});
test('two dispatched attempts exhaust the budget',()=>{
  const v=policy(issue,[mark('acorn-attempt-budget'),mark('acorn-attempt-budget')],'amthqng');
  assert.equal(v.attempts,2);assert.equal(v.allow,false);assert.equal(v.exhaustedNotified,false);
});
test('failures before the coding agent ran are refunded, at most twice',()=>{
  const two=[mark('acorn-attempt-budget'),mark('acorn-attempt-budget'),mark('acorn-attempt-refund'),mark('acorn-attempt-refund')];
  assert.equal(policy(issue,two,'amthqng').allow,true);
  const many=[...Array(4)].map(()=>mark('acorn-attempt-budget')).concat([...Array(4)].map(()=>mark('acorn-attempt-refund')));
  const v=policy(issue,many,'amthqng');
  assert.equal(v.refunds,2);assert.equal(v.attempts,2);assert.equal(v.allow,false);
});
test('markers from other users are ignored',()=>{
  const stranger={login:'someone-else'};
  const v=policy(issue,[mark('acorn-attempt-budget',stranger),mark('acorn-attempt-budget',stranger),mark('acorn-attempts-exhausted',stranger)],'amthqng');
  assert.equal(v.attempts,0);assert.equal(v.allow,true);assert.equal(v.exhaustedNotified,false);
});
test('exhaustion is reported once per requirements revision',()=>{
  assert.equal(policy(issue,[mark('acorn-attempts-exhausted')],'amthqng').exhaustedNotified,true);
});

const fs=require('node:fs');
test('QA agent gates the merge to uat and returns failures to development',()=>{
  const wf=fs.readFileSync(require('node:path').join(__dirname,'..','.github/workflows/product-pipeline.yml'),'utf8');
  const qa=wf.indexOf('orchestration/qa-review.ts'),merge=wf.indexOf('gh pr merge "$PR_NUMBER"');
  assert.ok(qa>0&&merge>qa,'QA agent must run before the merge');
  assert.match(wf,/Verify reviewed candidate and merge to UAT\n\s+if: .*steps\.qa\.outputs\.verdict == 'PASS'/);
  assert.match(wf,/PROJECT_STATUS="In Development"[^\n]*add-issue-to-project/);
  assert.match(wf,/<!-- acorn-review-rejected -->/);
});
