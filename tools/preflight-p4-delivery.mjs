// Read-only by default. No network, archive construction or production calls.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,readdir,writeFile,mkdir,realpath,lstat} from 'node:fs/promises';
import {resolve,dirname,relative,sep} from 'node:path';
import {build} from 'esbuild';
import {deriveP4Profile,p4IncompleteScope,assertCompleteP4,p4Hash,p4ContainedPath,p4RelativePath,verifyP4DeliveryEvidence,P4_VERIFICATION_CHECKS} from './p4-delivery-inputs.mjs';
import {p4DatabaseMigrationChain,p4DatabaseUpgradeBases,p4UpgradeFile} from './p4-database-package-plan.mjs';

const args=process.argv.slice(2),options=new Map();
for(let i=0;i<args.length;i++){
 const key=args[i];assert(['--check','--require-complete','--output','--evidence'].includes(key)&&!options.has(key),'Invalid or duplicate preflight argument '+key);
 const value=key==='--output'||key==='--evidence'?args[++i]:true;
 assert(value&&!(typeof value==='string'&&value.startsWith('--')),'Missing value for '+key);options.set(key,value);
}
const root=await realpath(process.cwd());
const metadata=await build({stdin:{contents:"export * from './packages/game-data/src/index.ts';export * from './packages/online/src/version.ts';",resolveDir:root},bundle:true,write:false,format:'esm',platform:'node'});
const d=await import('data:text/javascript;base64,'+Buffer.from(metadata.outputFiles[0].contents).toString('base64'));
const version=d.APPLICATION_VERSION,ruleVersion=d.CURRENT_RULE_VERSION,engineRevision=d.REQUIRED_ENGINE_REVISION;
assert.equal(JSON.parse(await readFile('package.json','utf8')).version,version);
const migrations=await Promise.all((await readdir('database/migrations')).filter(file=>/^\d{3}_.*\.sql$/.test(file)).sort().map(async file=>({file,body:await readFile('database/migrations/'+file,'utf8')})));
const target=migrations.find(m=>Number(m.file.slice(0,3))===engineRevision);assert(target,'Missing current migration');
const escaped=ruleVersion.replaceAll('.','\\.');
const match=target.body.match(new RegExp("values\\('ruleset:"+escaped+"','((?:[^']|'')*)'::jsonb\\)",'i'));
assert(match,'Current migration has no captured catalog');
const catalog=JSON.parse(match[1].replaceAll("''","'"));
const profile=deriveP4Profile({version,ruleVersion,engineRevision,catalog});
const chain=p4DatabaseMigrationChain(profile,migrations),missing=p4IncompleteScope(profile),catalogComplete=Object.values(missing).every(v=>v.length===0);
assert.deepEqual(catalog.runtimeData.characterIds,d.runtimeForVersion(ruleVersion).characterIds,'TS/SQL runtime roster drift');
assert.deepEqual(catalog.runtimeData.allCards,d.runtimeForVersion(ruleVersion).allCards,'TS/SQL physical card ledger drift');
if(engineRevision>=36)assert.deepEqual(profile.enabledGodIds,[...d.enabledGodIdsForVersion(ruleVersion)].sort(),'TS/SQL enabled god list drift');
const migrationChainSha256=p4Hash(chain.map(m=>p4Hash(m.body)+'  '+m.file+'\n').join(''));
const targetMigrationSha256=p4Hash(target.body);
let verified,verificationError;
if(options.has('--evidence')){
 try{
  assert(catalogComplete,'Release evidence is only usable for the final, complete catalog');
  const file=p4ContainedPath(root,options.get('--evidence')),artifactRoot=await realpath(resolve(root,'artifacts/p4'));
  assert(artifactRoot.startsWith(root+sep)&&file.startsWith(resolve(root,'artifacts/p4')+sep),'Use an isolated acceptance manifest under artifacts/p4');
  const evidenceDir=await realpath(dirname(file));
  assert(evidenceDir.startsWith(artifactRoot+sep),'Place evidence in a dedicated P4 acceptance directory');
  const read=async(name)=>{
   const dest=p4ContainedPath(evidenceDir,name),info=await lstat(dest);assert(info.isFile()&&!info.isSymbolicLink(),'Artifact must be a regular file');
   const physical=await realpath(dest);assert(physical.startsWith(evidenceDir+sep),'Artifact escaped acceptance directory');
   return readFile(physical);
  };
  const git=(...argv)=>execFileSync('git',argv,{cwd:root,env:{...process.env,GIT_OPTIONAL_LOCKS:'0'},encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  assert.equal(await realpath(git('rev-parse','--show-toplevel')),root,'Git candidate must be the preflight root');
  const identity={version,ruleVersion,engineRevision,sourceCommit:git('rev-parse','HEAD'),sourceTree:git('rev-parse','HEAD^{tree}'),migrationChainSha256,targetMigrationSha256,trackedClean:git('status','--porcelain','-uno')===''};
  verified=await verifyP4DeliveryEvidence(profile,identity,JSON.parse((await read(relative(dirname(file),file))).toString('utf8')),read);
 }catch(error){verificationError=error.message;}
}
const report={at:new Date().toISOString(),profile,requiredScope:{ordinaryCharacters:53,godDefinitions:16,courseDefinitions:8,basicDefinitions:76,basicInstances:191},missing,catalogComplete,completeP4:catalogComplete&&Boolean(verified),verification:verified??{missing:Object.keys(P4_VERIFICATION_CHECKS),error:verificationError??'No independently collected verification evidence supplied'},migrationFiles:chain.filter(m=>Number(m.file.slice(0,3))>=5).map(m=>m.file),upgradeFiles:['install.sql','install-one-statement.sql',...p4DatabaseUpgradeBases(profile).map(n=>p4UpgradeFile(profile,n))],migrationChainSha256,targetMigrationSha256,buildExecuted:false,uploaded:false,productionAccess:false};
if(options.has('--output')){
 const original=p4RelativePath(options.get('--output')),output=p4ContainedPath(root,original),allowed=resolve(root,'artifacts/p4/progress');
 assert(output.startsWith(allowed+sep),'Preflight output must stay in P4 progress artifacts');
 await mkdir(dirname(output),{recursive:true});
 assert((await realpath(dirname(output))+sep).startsWith(await realpath(allowed)+sep),'Preflight output escaped progress');
 await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
}
console.log(JSON.stringify(report,null,2));
if(options.has('--require-complete')){
 if(verificationError)throw Error(verificationError);
 assertCompleteP4(profile,verified);
}
