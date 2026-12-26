import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const suites=fs.readdirSync('tests').filter(p=>/^test_.*\.mjs$/.test(p)).sort();
const tasks=[['check','npm',['run','check']],['python','npm',['test']],...suites.map(s=>[s,process.execPath,['tests/'+s]])];
const suiteResults={};
for(const [name,cmd,args] of tasks){
 console.log('\n=== '+name+' ===');
 const r=spawnSync(cmd,args,{stdio:'inherit',env:process.env});
 suiteResults[name]=r.status===0?'pass':'fail';
}
suiteResults.all=Object.values(suiteResults).every(x=>x==='pass')?'pass':'fail';
const evidence={scope:'isolated automated fixtures only; not production or customer validation',generatedAt:new Date().toISOString(),suiteResults};
const target=path.resolve('data/release-evidence.json');const tmp=target+'.'+crypto.randomUUID()+'.tmp';
fs.writeFileSync(tmp,JSON.stringify(evidence,null,2)+'\n');fs.renameSync(tmp,target);
if(suiteResults.all!=='pass'){console.error('Automated release gate failed');process.exitCode=1}else console.log('All release fixtures passed; external commercial release gates remain unverified.');
