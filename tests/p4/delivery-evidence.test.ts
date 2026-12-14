import {expect,it} from 'vitest';
import {readFile,readdir} from 'node:fs/promises';
import {assertCompleteP4,assertP4Manifests,deriveP4Profile,p4Hash,p4IncompleteScope,p4SnapshotDigest,P4_FINAL_TARGET,P4_FULL_CAPABILITIES,P4_FULL_GOD_IDS,P4_VERIFICATION_CHECKS,verifyP4DeliveryEvidence} from '../../tools/p4-delivery-inputs.mjs';
import type {P4CandidateIdentity,P4VerifiedEvidence} from '../../tools/p4-delivery-inputs.mjs';

async function catalog(n:number){
 const dir='database/migrations',file=(await readdir(dir)).find(f=>f.startsWith(String(n).padStart(3,'0')+'_'))!;
 const ruleVersion='web-v0.1.'+(n-11),body=await readFile(dir+'/'+file,'utf8');
 const match=body.match(new RegExp("values\\('ruleset:"+ruleVersion.replaceAll('.','\\.')+"','((?:[^']|'')*)'::jsonb\\)"))!;
 return {version:'0.4.'+(n-32)+'-p4.'+(n-31),ruleVersion,engineRevision:n,catalog:JSON.parse(match[1].replaceAll("''","'"))};
}
const actual=await catalog(38),p38=deriveP4Profile(actual);
const full=()=>({...p38,...P4_FINAL_TARGET,godDefinitions:16,enabledGodIds:[...P4_FULL_GOD_IDS],capabilities:Object.fromEntries(P4_FULL_CAPABILITIES.map(k=>[k,true]))});
it('counts actual 036/037/038 enabled rosters (0/4/8), separately from their sixteen reference faces',async()=>{
 for(const n of [36,37,38]){
  const input=await catalog(n),p=deriveP4Profile(input);
  expect(Object.keys(input.catalog.p4.gods)).toHaveLength(16);
  expect([p.godDefinitions,p.cardInstances,p.characterDefinitions,p.courseDefinitions]).toEqual([(n-36)*4,191,53,8]);
  expect(p4IncompleteScope(p).gods).toHaveLength(16-(n-36)*4);
  expect(()=>assertCompleteP4(p)).toThrow('Full P4 is incomplete');
 }
});
it('fails closed if the explicit list, flags, face IDs or runtime roster are absent or disagree',()=>{
 for(const tamper of [
  (c:any)=>delete c.p4.enabledGodIds,
  (c:any)=>c.p4.enabledGodIds=[],
  (c:any)=>c.p4.enabledGodIds.push(c.p4.enabledGodIds[0]),
  (c:any)=>c.p4.enabledGodIds[0]='god-999',
  (c:any)=>c.p4.enabledGodIds=[...P4_FULL_GOD_IDS],
  (c:any)=>delete c.p4.gods['god-004'],
  (c:any)=>delete c.p4.gods['god-003'].enabled,
  (c:any)=>c.p4.gods['god-003'].enabled=false,
  (c:any)=>c.p4.gods['god-003'].id='god-004',
  (c:any)=>c.runtimeData.characterIds=c.runtimeData.characterIds.filter((v:string)=>v!=='god-003'),
  (c:any)=>delete c.runtimeData.characters['god-003'],
  (c:any)=>c.runtimeData.allCards[0]=c.runtimeData.allCards[1],
 ]){
  const c=structuredClone(actual);tamper(c.catalog);expect(()=>deriveP4Profile(c)).toThrow();
 }
 const d=structuredClone(actual);
 d.catalog.p4.enabledGodIds=[...P4_FULL_GOD_IDS];
 for(const id of P4_FULL_GOD_IDS){d.catalog.p4.gods[id].enabled=true;if(!d.catalog.runtimeData.characterIds.includes(id)){d.catalog.runtimeData.characterIds.push(id);d.catalog.runtimeData.characters[id]={id};}}
 expect(()=>deriveP4Profile(d)).toThrow('final revision 040');
});
function fixture(){
 const files=Object.fromEntries(Array.from({length:41},(_,i)=>['migrations/'+String(i).padStart(3,'0')+'_unit.sql',p4Hash('S'+i)]));
 const candidate:P4CandidateIdentity={...P4_FINAL_TARGET,sourceCommit:'a'.repeat(40),sourceTree:'b'.repeat(40),trackedClean:true,
  migrationChainSha256:p4Hash(Object.entries(files).map(([f,h])=>h+'  '+f.slice('migrations/'.length)+'\n').join('')),targetMigrationSha256:files['migrations/040_unit.sql']};
 const bytes=new Map<string,Buffer>();
 const ref=(path:string,value:unknown)=>{const b=Buffer.from(typeof value==='string'?value:JSON.stringify(value));bytes.set(path,b);return {path,sha256:p4Hash(b)};};
 const reports:Record<string,any>={};
 for(const [kind,checks] of Object.entries(P4_VERIFICATION_CHECKS)){
  const report:any={schema:'p4-milestone/v1',kind,scope:'isolated-local',candidate,exitCode:0,checks:{}};
  if(kind==='build'){
   report.run=ref('build.log','> tsc --noEmit && vite build && node tools/build-server.mjs\nvite v7.0.0 building\n✓ built in 1s\nserver-dist/index.mjs\n');
   report.checks=Object.fromEntries(checks.map(c=>[c,'passed']));
  }else if(kind==='browser'){
   report.run=ref('browser-run.json',{migration:candidate.targetMigrationSha256,errors:[],flows:['1200x900-ffa','390x844-team','320x740-ffa','844x390-team'].map(tag=>({tag,accepted:true,errors:[],screens:['one.png'],rpc:[{name:'ml_room',ok:true},{name:'ml_watch',ok:true}]}))});
   report.checks=Object.fromEntries(checks.map(c=>[c,'passed']));
  }else{
   const suite=kind+'.test.ts',size=kind==='regression'?100:checks.length;
   report.run=ref(kind+'-vitest.json',{success:true,numFailedTests:0,numFailedTestSuites:0,numPassedTests:size,
    testResults:[{name:suite,assertionResults:Array.from({length:size},(_,i)=>({status:'passed',fullName:kind+' synthetic witness '+i}))}]});
   report.checks=Object.fromEntries(checks.map((c,i)=>[c,{suite,test:kind+' synthetic witness '+i}]));
  }
  reports[kind]=report;
 }
 const manifest=()=>({schema:'p4-verification/v1',scope:'isolated-local',candidate,
  milestones:Object.fromEntries(Object.entries(reports).map(([kind,r])=>[kind,ref(kind+'.json',r)]))});
 return {files,candidate,manifest,bytes,reports,ref,read:async (f:string)=>bytes.get(f)!};
}
it('does not accept final-looking metadata, an invented verification object, or reports with no real bytes',async()=>{
 const p=full(),f=fixture(),m=f.manifest();
 expect(p4IncompleteScope(p)).toEqual({target:[],courses:[],gods:[],capabilities:[]});
 expect(()=>assertCompleteP4(p)).toThrow('verification evidence');
 expect(()=>assertCompleteP4(p,{candidate:f.candidate,milestones:{}} as P4VerifiedEvidence)).toThrow('verification evidence');
 await expect(verifyP4DeliveryEvidence(p,f.candidate,m,async()=>undefined as unknown as Buffer)).rejects.toThrow('Missing or altered');
 await expect(verifyP4DeliveryEvidence(p38,f.candidate,m,f.read)).rejects.toThrow('incomplete');
});
it('rejects stale, altered, failed, and incomplete verification',async()=>{
 for(const mode of ['stale','dirty','hash','empty','missing','failed','short','browser','mixed','traversal']){
  const f=fixture();
  if(mode==='failed')f.reports.rpc.exitCode=1;
  if(mode==='short')f.reports.regression.run=f.ref('regression-vitest.json',{success:true,numFailedTests:0,numFailedTestSuites:0,numPassedTests:1,testResults:[{name:'regression.test.ts',assertionResults:[{status:'passed',fullName:'regression synthetic witness 0'}]}]});
  if(mode==='browser'){const b=JSON.parse(f.bytes.get('browser-run.json')!.toString());b.flows.pop();f.reports.browser.run=f.ref('browser-run.json',b);}
  if(mode==='mixed')f.reports.rpc.candidate={...f.candidate,sourceCommit:'3'.repeat(40)};
  if(mode==='traversal')f.reports.rpc.run.path='../unsafe.json';
  const manifest=f.manifest(),candidate={...f.candidate};
  if(mode==='stale')candidate.targetMigrationSha256='e'.repeat(64);
  if(mode==='dirty')candidate.trackedClean=false;
  if(mode==='hash')f.bytes.set('build.log',Buffer.from('tampered'));
  if(mode==='empty')f.bytes.delete('migration-vitest.json');
  if(mode==='missing')delete manifest.milestones.browser;
  await expect(verifyP4DeliveryEvidence(full(),candidate,manifest,f.read),mode).rejects.toThrow();
 }
});
it('validates wiring on strictly synthetic unit evidence and binds complete paired manifests; never a release artifact',async()=>{
 const p=full(),f=fixture(),evidence=await verifyP4DeliveryEvidence(p,f.candidate,f.manifest(),f.read);
 expect(()=>assertCompleteP4(p,evidence)).not.toThrow();
 const files=Object.fromEntries(Object.entries(f.files).map(([name,hash])=>['database/'+name,hash]));
 const a={...p,sourceSnapshotSha256:p4SnapshotDigest(files),sourceCommit:f.candidate.sourceCommit,sourceTree:f.candidate.sourceTree,sourceDirty:false,files};
 const b={...a,files:f.files};
 expect(()=>assertP4Manifests(a,b)).toThrow('verification evidence');
 expect(()=>assertP4Manifests(a,b,{verification:evidence})).not.toThrow();
 for(const edit of [{sourceTree:'c'.repeat(40)},{sourceCommit:'d'.repeat(40)},{files:{'migrations/040_unit.sql':f.candidate.targetMigrationSha256}}])
  expect(()=>assertP4Manifests(a,{...b,...edit},{verification:evidence})).toThrow();
});
