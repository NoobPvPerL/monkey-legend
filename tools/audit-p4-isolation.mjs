import {readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=process.cwd(),baseline=JSON.parse(await readFile('artifacts/p4/isolation/baseline.json','utf8')),source=resolve(root,'..','monkey-legend');
if(root!==resolve(baseline.destination)||source!==resolve(baseline.source))throw Error('Isolation audit requires exact approved roots');
const args=process.argv.slice(2);if(args.length&&!((args.length===2)&&args[0]==='--output'))throw Error('Usage: node tools/audit-p4-isolation.mjs [--output artifacts/p4/<audit-directory>]');
const out=resolve(root,args[1]??'artifacts/p4/isolation-audit-latest'),allowed=resolve(root,'artifacts/p4');
if(!out.startsWith(allowed+sep))throw Error('Audit output must remain under P4 artifacts');
const hash=b=>createHash('sha256').update(b).digest('hex');
const inside=(base,rel)=>{const p=resolve(base,rel);if(!p.startsWith(base+sep))throw Error('Manifest path escapes root');return p;};
const checkpoints=[];for(const name of (await readdir('artifacts/p4/checkpoints').catch(()=>[])).filter(n=>n.endsWith('.json')).sort()){
 const c=JSON.parse(await readFile('artifacts/p4/checkpoints/'+name,'utf8')),evidence=inside(root,c.frozenEvidenceRoot);
 if(out===evidence||out.startsWith(evidence+sep))throw Error('Never overwrite checkpoint evidence');
 const mismatches=[];for(const [p,sha] of Object.entries(c.frozenFiles))if(hash(await readFile(inside(root,p)))!==sha)mismatches.push(p);
 checkpoints.push({id:c.id,sourceCommit:c.sourceCommit,checked:Object.keys(c.frozenFiles).length,mismatches});
}
const manifest=JSON.parse(await readFile('artifacts/p4/isolation/source-files.json','utf8')),originalDifferences=[],frozenMigrations=[],inheritedEvidence=[];
for(const [path,v] of Object.entries(manifest)){
 const bytes=await readFile(inside(source,path));if(hash(bytes)!==v.sha256)originalDifferences.push({path,baseline:v.sha256,current:hash(bytes)});
 if(/^database\/migrations\/\d{3}_/.test(path)&&Number(path.split('/').at(-1).slice(0,3))<=31){const copied=await readFile(inside(root,path));frozenMigrations.push({path,sha256:hash(copied),unchanged:hash(copied)===v.sha256});}
 if(path.startsWith('artifacts/')&&!path.startsWith('artifacts/p4/')){const copied=await readFile(inside(root,path));inheritedEvidence.push({path,unchanged:hash(copied)===v.sha256});}
}
const git=(cwd,...params)=>execFileSync('git',['-C',cwd,...params],{encoding:'utf8',env:{...process.env,GIT_OPTIONAL_LOCKS:'0'},windowsHide:true}),norm=s=>s.replace(/^\uFEFF/,'').replaceAll('\r\n','\n').trim();
const head=git(root,'rev-parse','HEAD').trim(),dirty=Boolean(git(root,'status','--porcelain').trim());
const record={at:new Date().toISOString(),source,sourceHead:git(source,'rev-parse','HEAD').trim(),sourceBranch:git(source,'branch','--show-current').trim(),sourceHeadUnchanged:git(source,'rev-parse','HEAD').trim()===baseline.sourceCommit,sourceStatusUnchanged:norm(git(source,'status','--porcelain=v1','-uall'))===norm(await readFile('artifacts/p4/isolation/source-status.txt','utf8')),sourceFilesCompared:Object.keys(manifest).length,originalDifferences,p3SourceDriftRequiresReview:originalDifferences.length>0,frozenMigrations,inheritedEvidence,checkpoints,originalWorktreeWrittenByP4:false,productionAccess:false};
await mkdir(out,{recursive:true});await writeFile(resolve(out,'isolation.json'),JSON.stringify(record,null,2)+'\n');
if(frozenMigrations.some(x=>!x.unchanged)||inheritedEvidence.some(x=>!x.unchanged)||checkpoints.some(c=>c.mismatches.length))throw Error('Frozen P4 inputs changed; inspect audit, never overwrite source');
const files=git(root,'ls-files','-co','--exclude-standard','-z').split('\0').filter(x=>x&&!x.startsWith('artifacts/')).sort(),map={};for(const f of files){const b=await readFile(inside(root,f));map[f]={bytes:b.length,sha256:hash(b)};}
const encoded=JSON.stringify(map,null,2)+'\n';await writeFile(resolve(out,'source-files.json'),encoded);await writeFile(resolve(out,'source-snapshot.json'),JSON.stringify({at:new Date().toISOString(),branch:git(root,'branch','--show-current').trim(),baselineCommit:'1401734f16e972caab5daa85e528a630b1445bb5',sourceHead:head,files:files.length,manifestSha256:hash(encoded),sourceDirty:dirty,scope:'Current P4 source inputs; artifacts/build output/dependencies excluded'},null,2)+'\n');
console.log(JSON.stringify({output:out,sourceFilesCompared:record.sourceFilesCompared,originalDifferences:originalDifferences.length,checkpoints:checkpoints.map(c=>({id:c.id,checked:c.checked,mismatches:c.mismatches.length})),sourceManifestSha256:hash(encoded)}));
