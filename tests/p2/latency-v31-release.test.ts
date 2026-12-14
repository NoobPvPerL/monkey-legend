import {expect,it} from 'vitest';
import {spawnSync} from 'node:child_process';
import {cp,mkdir,mkdtemp,readFile,rename,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

it('release overlay verification is read-only and rejects partial, stale and mismatched source inputs',async()=>{
 const parent=resolve('.release-cache/performance-inputs');
 await mkdir(parent,{recursive:true});
 const cwd=await mkdtemp(join(parent,'v31-'));
 for(const name of ['package.json','packages/online/src/version.ts','tools/p3-delivery-profile.json','tools/generate-performance-v31.mjs','database/migrations','database/performance/v31'])
  await cp(resolve(name),join(cwd,name),{recursive:true});
 const run=(...args:string[])=>spawnSync(process.execPath,['tools/generate-performance-v31.mjs','--check',...args],{cwd,encoding:'utf8'});
 const check=run();expect(check.status,check.stderr).toBe(0);
 expect(run('--dev-partial').stderr).toContain('Partial SQL is not release-verifiable');
 const base=join(cwd,'database/performance/v31');
 for(const part of ['cache','targets','projector','room']){
  const file=join(base,'fragments',part+'.sql');
  await rename(file,file+'.hold');
  expect(run().status,part).not.toBe(0);
  await rename(file+'.hold',file);
 }
 const apply=join(base,'apply.sql'), original=await readFile(apply,'utf8');
 await writeFile(apply,original+'-- unexpected edit\n');
 expect(run().stderr).toContain('differs from generator');
 expect(await readFile(apply,'utf8')).toBe(original+'-- unexpected edit\n');
 await writeFile(apply,original);
 const profile=join(cwd,'tools/p3-delivery-profile.json'), before=await readFile(profile,'utf8');
 await writeFile(profile,JSON.stringify({...JSON.parse(before),engineRevision:32}));
 expect(run().stderr).toContain('review before releasing another engine');
 await writeFile(profile,before);
 const old=join(cwd,'database/migrations/031_p3_dadiwen.sql');
 await writeFile(old,(await readFile(old,'utf8'))+'-- revision drift\n');
 expect(run().stderr).toContain('Frozen 000–031 sources changed');
},30000);
