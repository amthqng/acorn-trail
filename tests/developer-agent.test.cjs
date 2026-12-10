'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildBrief}=require('../scripts/build-developer-brief.cjs');
const {checkChangeSet,isAllowed}=require('../scripts/verify-developer-change.cjs');

const issue={number:83,state:'open',title:'Fall theme',body:'Make autumn the main visual theme of the game.'};
const comments=[
 {user:{login:'github-actions[bot]'},body:'<!-- acorn-tech-lead-gate -->\n## Tech Lead intake: READY\n### Acceptance criteria\nWarm colors across screens, trees and autumn leaves.'},
 {user:{login:'amthqng'},body:'**UAT REJECTED** — one navigation dot color is insufficient. Update palette, scenery and the map.'},
 {user:{login:'amthqng'},body:'<!-- acorn-review-rejected --> inactive CSS must be enabled at runtime.'}
];

test('brief preserves complete approved acceptance, UAT rejection and reviewer follow-up',()=>{
 const brief=buildBrief({issue,comments,repository:'amthqng/acorn-trail'});
 assert.match(brief,/Tech Lead intake: READY/);
 assert.match(brief,/Warm colors across screens/);
 assert.match(brief,/UAT REJECTED/);
 assert.match(brief,/one navigation dot/);
 assert.match(brief,/inactive CSS must be enabled/);
 assert.match(brief,/work in normal gameplay/);
 assert.match(brief,/Do not merge, deploy/);
});
test('brief cannot authorize a closed issue or a missing Tech Lead approval',()=>{
 assert.throws(()=>buildBrief({issue:{...issue,state:'closed'},comments,repository:'amthqng/acorn-trail'}),/not an open feature issue/);
 assert.throws(()=>buildBrief({issue,comments:comments.slice(1),repository:'amthqng/acorn-trail'}),/Missing approved/);
});
const good={tracked:['index.html'],untracked:['tests/feature-83-maple.test.cjs'],diff:'--- a/index.html\n+++ b/index.html\n+  .fall-scene{background:#dd9955}\n',issue:'83'};
test('gate accepts game and new issue-specific tests, but never a documentation-only implementation',()=>{
 assert.deepEqual(checkChangeSet(good),[]);
 assert.ok(checkChangeSet({...good,tracked:[]}).some(e=>/No changes to index.html/.test(e)));
 assert.equal(isAllowed('tests/feature-83-autumn.test.cjs','83',true),true);
 assert.equal(isAllowed('tests/feature-83-autumn.test.cjs','83',false),false);
 assert.equal(isAllowed('tests/feature-83-accessibility.browser.test.cjs','83',true),true);
 assert.equal(isAllowed('tests/feature-83-accessibility.browser.test.cjs','84',true),false);
 assert.equal(isAllowed('tests/feature-83-accessibility.browser.test.cjs','83',false),false);
 assert.equal(isAllowed('tests/feature-83-accessibility.evil.test.cjs','83',true),false);
});
test('gate rejects modified existing tests, unrelated files, and network code',()=>{
 assert.ok(checkChangeSet({...good,tracked:['index.html','tests/game.test.cjs']}).some(e=>/Forbidden change/.test(e)));
 assert.ok(checkChangeSet({...good,untracked:['.github/workflows/release.yml']}).some(e=>/Forbidden untracked/.test(e)));
 assert.ok(checkChangeSet({...good,diff:'+++ b/index.html\n+<script src="https://cdn.example.com/run.js"></script>'}).some(e=>/network dependency/.test(e)));
 assert.ok(checkChangeSet({...good,diff:'+++ b/index.html\n+fetch("/upload")'}).some(e=>/network dependency/.test(e)));
});
test('gate permits the standard SVG namespace without introducing external resources',()=>{
 assert.deepEqual(checkChangeSet({...good,diff:'+++ b/index.html\n+<svg xmlns="http://www.w3.org/2000/svg"></svg>'}),[]);
});

test('gate accepts useful new issue browser tests without expanding edit authority',()=>{
 const browser='tests/feature-83-accessibility.browser.test.cjs';
 assert.deepEqual(checkChangeSet({...good,untracked:[browser]}),[]);
 assert.ok(checkChangeSet({...good,tracked:['index.html',browser],untracked:[]}).some(x=>/Forbidden change to tracked file/.test(x)));
});

test('gate catches common ways to hide a network call',()=>{
 const hidden=['navigator.sendBeacon("/x",d)','const u="ht"+"tps:"+"//evil"','import("./a.js")','new Image().src=u',
  'img.setAttribute("src",u)','<img src="//evil.example/a.png">','background:url(/a.png)','<iframe src="a.html">',
  'location.href=u','eval(x)','"\\x68ttp"','const f=window["fe"+"tch"]','console.log.constructor("return process")()'];
 for(const line of hidden)assert.ok(checkChangeSet({...good,diff:'+++ b/index.html\n+'+line}).length,'should block: '+line);
});
test('gate allows inline data URLs, local SVG references and typographic escapes',()=>{
 for(const line of ['<link rel="icon" href="data:image/png;base64,AAAA">','fill:url(#map-node)','src:url(data:font/woff2;base64,AA)',
  "q:'What helped Poppy\\u2019s seed grow?'",'if(location.protocol===\'file:\')'])
  assert.deepEqual(checkChangeSet({...good,diff:'+++ b/index.html\n+'+line}),[],line);
});
test('gate rejects unexpected gitignored files but allows dependency and work folders',()=>{
 assert.deepEqual(checkChangeSet({...good,ignored:['node_modules/','orchestration/node_modules/','inputs/','artifacts/']}),[]);
 assert.ok(checkChangeSet({...good,ignored:['.npmrc']}).some(e=>/Forbidden ignored file/.test(e)));
});
test('workflows restore trusted state after the agent and isolate untrusted test code',()=>{
 const fs=require('node:fs');
 const wf=fs.readFileSync('.github/workflows/implement-approved.yml','utf8');
 const order=['scripts/workspace-integrity.sh snapshot','openai/codex-action','scripts/workspace-integrity.sh restore','scripts/verify-developer-change.cjs','Reinstall trusted test dependencies','scripts/run-untrusted-tests.sh tests/game.test.cjs'].map(x=>wf.indexOf(x));
 assert.ok(order.every(i=>i>=0)&&order.every((x,i)=>!i||x>order[i-1]),'steps must run in this order: '+order);
 assert.doesNotMatch(wf,/^\s+node --test tests\/game\.test\.cjs/m);
 assert.doesNotMatch(fs.readFileSync('.github/workflows/product-pipeline.yml','utf8'),/^\s+node --test tests\/game\.test\.cjs/m);
 const runner=fs.readFileSync('scripts/run-untrusted-tests.sh','utf8');
 for(const flag of ['--network none',':ro','--tmpfs /w/.git','--cap-drop ALL'])assert.ok(runner.includes(flag),flag);
});
