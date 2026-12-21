// Read-only handoff snapshot. No environment file or file contents from Git diffs.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
function git(...args){
  try{return execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}
  catch{return '(unavailable or no commits yet)';}
}
console.log('Node',process.version);
console.log(git('status','--short','--branch'));
console.log(git('log','-3','--oneline'));
console.log('Unstaged',git('diff','--stat')||'none');
console.log('Staged',git('diff','--cached','--stat')||'none');
console.log(readFileSync('PROJECT.md','utf8').split('## Start a session')[0]);
