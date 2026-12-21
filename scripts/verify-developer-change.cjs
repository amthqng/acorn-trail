'use strict';
// Treat generated code as untrusted. Only allow game changes and NEW issue tests.
const fs=require('node:fs');
const path=require('node:path');
const cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
// Never let repository config the agent could have touched run commands here.
const SAFE_GIT=['-c','core.hooksPath=/dev/null','-c','core.fsmonitor=false','-c','diff.external=','--no-pager'];
function git(args){return cp.execFileSync('git',[...SAFE_GIT,...args],{cwd:root,encoding:'utf8',maxBuffer:8*1024*1024})}
function files(z){return z.split('\0').filter(Boolean)}
function isAllowed(file,issue,isNew){
  return file==='index.html'||(isNew&&new RegExp('^tests/feature-'+issue+'-[a-z0-9-]+(?:\\.browser)?\\.test\\.cjs$').test(file));
}
// A static tripwire, not a sandbox: the offline browser smoke test also fails
// on any request the page actually makes. Each pattern targets ADDED lines only.
const NETWORK_PATTERNS=[
  /\bhttps?:/i, /\bwss?:\/\//i, /["'`(=\s]\/\/[a-z0-9-]+\.[a-z]/i, // absolute and protocol-relative URLs
  /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|WebTransport|RTCPeerConnection)\b/,
  /\bsendBeacon\b/, /\bimport\s*\(/, /\bimportScripts\b/, /\bnew\s+(?:Shared)?Worker\b/,
  /\bnew\s+(?:Image|Audio)\s*\(/, /\.(?:src|href|action|data|srcset|formAction)\s*=(?!=)/,
  /\blocation\s*=(?!=)/, /\blocation\.(?:href\s*=(?!=)|assign\b|replace\b)/, /\bwindow\.open\s*\(/,
  /\bsetAttribute\s*\(\s*["'`](?:src|href|action|srcset|data|formaction|ping)["'`]/i,
  /<(?:script|iframe|frame|embed|object|link|form|base)\b[^>]*\b(?:src|href|action|data)\s*=\s*(?!["']?(?:data:|#))/i,
  /<meta\b[^>]*http-equiv\s*=\s*["']?refresh/i,
  /<(?:img|audio|video|source|track|input)\b[^>]*\bsrcset?\s*=\s*(?!["']?(?:data:|#))/i,
  /\bping\s*=/i, /@import\b/, /(?<![\w-])url\(\s*(?!["']?(?:data:|#))/
];
const OBFUSCATION_PATTERNS=[
  /\b(?:window|globalThis|self|top|parent|navigator|document)\s*\[/, // computed globals such as window["fe"+"tch"]
  /\beval\s*\(/, /\bFunction\s*\(/, /\bconstructor\s*\(/, /\batob\s*\(/, /\bfromCharCode\b/,
  /\\x[0-9a-f]{2}/i, /\\u(?:00[0-7][0-9a-f]|\{[0-7]?[0-9a-f]\})/i, /\bString\.raw\b/, // ASCII escapes; typographic \u2019 is fine
  /["'`]\s*\+\s*["'`]\s*(?:p|tp|ttp|s?:)/i // split protocol strings such as 'ht'+'tp:'
];
const IGNORED_OK=[/^node_modules\//,/^orchestration\/node_modules\//,/^inputs\//,/^artifacts\//];
function checkChangeSet({tracked,untracked,ignored,diff,issue}){
  const errors=[];
  if(!/^[1-9][0-9]*$/.test(issue))errors.push('Invalid issue number');
  const changed=new Set([...tracked,...untracked]);
  if(!tracked.includes('index.html'))errors.push('No changes to index.html');
  for(const file of tracked)if(!isAllowed(file,issue,false))errors.push('Forbidden change to tracked file '+file);
  for(const file of untracked)if(!isAllowed(file,issue,true))errors.push('Forbidden untracked file '+file);
  if(changed.size>8)errors.push('Too many changed files ('+changed.size+')');
  if(diff.length>140000)errors.push('Game diff exceeds review limit (140000 characters)');
  const added=diff.split('\n').filter(x=>x.startsWith('+')&&!x.startsWith('+++')).map(x=>x.slice(1)).join('\n');
  // Allow the standard SVG namespace URL that is already part of inline artwork.
  const sanitized=added.replace(/https?:\/\/www\.w3\.org\/2000\/svg/g,'');
  if(NETWORK_PATTERNS.some(re=>re.test(sanitized)))
    errors.push('Added network dependency or network API');
  if(OBFUSCATION_PATTERNS.some(re=>re.test(sanitized)))
    errors.push('Added dynamic code or encoded strings that hide what the game loads');
  if(!changed.size)errors.push('Developer made no changes');
  for(const file of ignored||[])if(!IGNORED_OK.some(re=>re.test(file)))errors.push('Forbidden ignored file '+file);
  return errors;
}
function main(){
  const issue=process.env.ISSUE_NUMBER??'';
  const tracked=files(git(['diff','--name-only','-z','--']));
  const untracked=files(git(['ls-files','--others','--exclude-standard','-z','--']));
  const ignored=files(git(['ls-files','--others','--ignored','--exclude-standard','--directory','-z','--']));
  const diff=git(['diff','--unified=3','--','index.html']);
  const errors=checkChangeSet({tracked,untracked,ignored,diff,issue});
  const dir=path.join(root,'artifacts','implementation');
  fs.mkdirSync(dir,{recursive:true});
  const notes=path.join(dir,'notes.md');
  if(errors.length){
    fs.writeFileSync(path.join(dir,'status.txt'),'BLOCKED\n');
    fs.appendFileSync(notes,'\n\n## Deterministic change safety gate: BLOCKED\n'+errors.map(x=>'- '+x).join('\n')+'\n');
    console.error(errors.join('\n'));
    process.exitCode=1;
    return;
  }
  fs.writeFileSync(path.join(dir,'status.txt'),'IMPLEMENTED\n');
  fs.appendFileSync(notes,'\n\n## Deterministic change safety gate: PASS\nGame source changed. New tests: '+untracked.length+'. Runtime/acceptance checks still required.\n');
  console.log('Verified implementation scope for #'+issue+': '+[...tracked,...untracked].join(', '));
}
if(require.main===module)main();
module.exports={checkChangeSet,isAllowed};
