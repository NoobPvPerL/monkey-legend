import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve,isAbsolute,win32,sep} from 'node:path';
export const P4_FULL_COURSE_IDS=Object.freeze(Array.from({length:8},(_,i)=>`course-${String(i+1).padStart(3,'0')}`));
export const P4_FULL_GOD_IDS=Object.freeze(Array.from({length:16},(_,i)=>`god-${String(i+1).padStart(3,'0')}`));
export const P4_FULL_CAPABILITIES=Object.freeze(['courseAcquisition','courseUse','godAcquisition','godAwakening','godFall']);
export const P4_FINAL_TARGET=Object.freeze({version:'0.4.8-p4.9',ruleVersion:'web-v0.1.29',engineRevision:40});
export const p4Hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const integer=(n,min=0)=>Number.isSafeInteger(n)&&n>=min;
export function p4RelativePath(file){
 assert(typeof file==='string'&&file.length&&!/[\\:\x00-\x1f]/.test(file)&&!isAbsolute(file)&&!win32.isAbsolute(file),'Invalid relative package path');
 assert(file.split('/').every(p=>p&&p!=='.'&&p!=='..'&&!/[. ]$/.test(p)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)),'Package traversal or invalid Windows name');return file;
}
export function p4ContainedPath(root,file){const path=resolve(root,p4RelativePath(file));assert(path.startsWith(resolve(root)+sep),'Package path escaped root');return path;}
export function p4SourcePath(file){p4RelativePath(file);assert(!file.split('/').some(p=>['.git','.codex','.agents','.cache','.release-cache','node_modules'].includes(p.toLowerCase()))&&!/^(?:releases|dist|server-dist)\//i.test(file)&&!/(?:^|\/)\.env(?:\.|$)|\.(?:pem|key|pfx|p12)$|(?:^|\/)workbuddy-public\.json$/i.test(file),'Private or generated deployment input');return file;}
export function p4SnapshotDigest(files){
 assert(files&&typeof files==='object'&&!Array.isArray(files)&&Object.keys(files).length,'Empty file manifest');const names=new Set();
 for(const [file,sha] of Object.entries(files)){p4RelativePath(file);const key=file.normalize('NFC').toLowerCase();assert(!names.has(key),'Colliding package path');names.add(key);assert.match(sha,/^[a-f0-9]{64}$/,'Invalid file digest');}
 return p4Hash(Object.keys(files).sort().map(file=>`${files[file]}  ${file}\n`).join(''));
}
function enabled(ids,kind,expected){assert(Array.isArray(ids)&&ids.length<=expected.length&&new Set(ids).size===ids.length&&ids.every(id=>expected.includes(id)),`Invalid ${kind} IDs`);}
const object=(v,label)=>{assert(v&&typeof v==='object'&&!Array.isArray(v),label);return v;};
const exactIds=(ids,want,label)=>assert.deepEqual([...ids].sort(),[...want].sort(),label);
const verifiedBundles=new WeakSet();
export function assertP4Profile(p){
 assert(p&&typeof p==='object'&&!Array.isArray(p),'Invalid P4 profile');assert.match(p.version,/^0\.4\.\d+-p4\.\d+$/);assert.match(p.ruleVersion,/^web-v0\.1\.2[1-9]$/);const rule=Number(p.ruleVersion.split('.').at(-1));assert(integer(rule,21)&&rule<=29&&p.engineRevision===rule+11,'Not a registered P4 revision');assert.equal(p.schemaVersion,2);
 assert.equal(p.characterDefinitions,53);assert.equal(p.cardDefinitions,76);assert.equal(p.cardInstances,191);enabled(p.enabledCourseIds,'course',P4_FULL_COURSE_IDS);enabled(p.enabledGodIds,'god',P4_FULL_GOD_IDS);assert.equal(p.courseDefinitions,p.enabledCourseIds.length);assert.equal(p.godDefinitions,p.enabledGodIds.length);if(p.engineRevision<=36)assert.equal(p.godDefinitions,0,'Pre-activation release cannot enable gods');if(p.engineRevision<40)assert(p.godDefinitions<16,'Full god roster requires final revision 040');assert(p.capabilities&&typeof p.capabilities==='object'&&!Array.isArray(p.capabilities),'Missing capability metadata');for(const [k,v] of Object.entries(p.capabilities))assert(typeof v==='boolean','Non-boolean capability '+k);
}
export function deriveP4Profile({version,ruleVersion,engineRevision,catalog}){
 assert.equal(catalog.manifest.version,ruleVersion,'Catalog version mismatch');
 const r=object(catalog.runtimeData,'Missing runtime catalog'),p4=object(catalog.p4,'Missing P4 catalog');
 const normal=r.characterIds.filter(id=>/^character-\d{3}$/.test(id)),playableGods=r.characterIds.filter(id=>/^god-\d{3}$/.test(id));
 assert.equal(normal.length+playableGods.length,r.characterIds.length,'Unexpected runtime character ID');
 assert.equal(new Set(r.characterIds).size,r.characterIds.length,'Duplicate runtime character ID');
 exactIds(Object.keys(object(r.characters,'Missing runtime characters')),r.characterIds,'Runtime character keys drift');
 assert.equal(new Set(r.allCards).size,r.allCards.length,'Duplicate physical card ID');
 const courses=Object.keys(object(p4.courses,'Missing P4 courses')).sort();
 if(Object.hasOwn(p4,'enabledCourseIds')){enabled(p4.enabledCourseIds,'course',P4_FULL_COURSE_IDS);exactIds(p4.enabledCourseIds,courses,'Enabled course list does not match available definitions');}
 const refs=object(p4.gods??{},'Invalid god catalog');
 const listed=engineRevision>=36?p4.enabledGodIds:!Object.hasOwn(p4,'enabledGodIds')?[]:p4.enabledGodIds;
 enabled(listed,'enabled god',P4_FULL_GOD_IDS);
 if(engineRevision>=36){
  exactIds(Object.keys(refs),P4_FULL_GOD_IDS,'Incomplete god reference catalog');
  for(const [id,ref] of Object.entries(refs)){assert.equal(object(ref,'Invalid god reference').id,id,'Mismatched god reference ID');assert.equal(typeof ref.enabled,'boolean','Missing explicit per-god enabled flag');}
 }else assert.equal(Object.keys(refs).length,0,'Unexpected god references in A–D');
 exactIds(Object.keys(refs).filter(id=>refs[id].enabled),listed,'Enabled god list does not match reference flags');
 exactIds(playableGods,listed,'Enabled god list does not match the runtime roster');
 const p={version,ruleVersion,schemaVersion:2,engineRevision,characterDefinitions:normal.length,cardDefinitions:Object.keys(r.cards).length,cardInstances:r.allCards.length,courseDefinitions:courses.length,godDefinitions:listed.length,enabledCourseIds:courses,enabledGodIds:[...listed].sort(),capabilities:{...(engineRevision===32&&!Object.hasOwn(p4,'capabilities')?{}:object(p4.capabilities,'Missing capability metadata'))},sourceSnapshotAlgorithm:'sha256-path-codepoint-v1'};
 assertP4Profile(p);return p;
}
export function p4IncompleteScope(p){assertP4Profile(p);return {courses:P4_FULL_COURSE_IDS.filter(id=>!p.enabledCourseIds.includes(id)),gods:P4_FULL_GOD_IDS.filter(id=>!p.enabledGodIds.includes(id)),capabilities:P4_FULL_CAPABILITIES.filter(k=>p.capabilities[k]!==true),target:Object.keys(P4_FINAL_TARGET).filter(k=>p[k]!==P4_FINAL_TARGET[k])};}
function fullScope(p){const missing=p4IncompleteScope(p);assert(Object.values(missing).every(v=>v.length===0),'Full P4 is incomplete: '+JSON.stringify(missing));}
export function assertCompleteP4(p,verification){
 fullScope(p);assert(verification&&verifiedBundles.has(verification),'Full P4 verification evidence is missing or unverified');
 for(const key of Object.keys(P4_FINAL_TARGET))assert.equal(verification.candidate[key],p[key],'Verification target mismatch '+key);
}
/** Reports must come from the trusted local acceptance run; checksums detect stale/mixed evidence, not forged attestations. */
export const P4_VERIFICATION_CHECKS=Object.freeze(Object.fromEntries(Object.entries({
 build:['typecheck','client','gateway'],
 regression:['full-suite'],
 games:['ffa','team','physical-191','all-16-gods'],
 rpc:['rooms','watch','auth-privacy','reconnect-replay'],
 migration:['install','upgrade-039','reapply','rollback','saved-versions'],
 browser:['desktop','portrait','narrow','landscape']
}).map(([k,v])=>[k,Object.freeze(v)])));
const sha=(v,label)=>assert(typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),label);
const commit=(v,label)=>assert(typeof v==='string'&&/^[a-f0-9]{40}$/.test(v),label);
const json=bytes=>JSON.parse(bytes.toString('utf8'));
function verifyRun(kind,raw,checks,candidate){
 if(kind==='build'){
  const log=raw.toString('utf8');assert(/tsc\b/.test(log)&&/vite v\S+/.test(log)&&/built in\b/.test(log)&&/server-dist\b|build-server\.mjs\b/.test(log),'Build output lacks typecheck/client/gateway markers');return;
 }
 if(kind==='browser'){
  const browser=json(raw);assert(Array.isArray(browser.errors)&&browser.errors.length===0&&Array.isArray(browser.flows)&&browser.migration===candidate.targetMigrationSha256,'Browser run has failures, lacks flows, or used a different migration');
  const bySize=new Map([['1200x900','desktop'],['390x844','portrait'],['320x740','narrow'],['844x390','landscape']]);
  for(const need of checks)assert(browser.flows.some(flow=>bySize.get(flow.tag?.split('-')[0])===need&&flow.accepted===true&&Array.isArray(flow.errors)&&flow.errors.length===0&&Array.isArray(flow.screens)&&flow.screens.length>0&&flow.rpc?.some(r=>r.name==='ml_room'&&r.ok)&&flow.rpc?.some(r=>r.name==='ml_watch'&&r.ok)),'Browser run missing passing viewport and actual room/watch RPC '+need);
  return;
 }
 const run=json(raw);
 assert(run.success===true&&run.numFailedTests===0&&run.numFailedTestSuites===0&&integer(run.numPassedTests,kind==='regression'?100:1)&&Array.isArray(run.testResults),'Vitest run missing, failed, or incomplete');
 const labels=run.testResults.flatMap(suite=>(suite.assertionResults??[]).filter(test=>test.status==='passed').map(test=>[suite.name,test.fullName]));
 assert.equal(labels.length,run.numPassedTests,'Vitest passed count is inconsistent with evidence');
 return labels;
}
export async function verifyP4DeliveryEvidence(profile,candidate,manifest,readArtifact){
 fullScope(profile);object(candidate,'Missing independently read candidate identity');object(manifest,'Missing verification manifest');
 assert.equal(manifest.schema,'p4-verification/v1');assert.equal(manifest.scope,'isolated-local');
 commit(candidate.sourceCommit,'Invalid candidate source commit');commit(candidate.sourceTree,'Invalid candidate source tree');sha(candidate.migrationChainSha256,'Invalid candidate migration chain hash');sha(candidate.targetMigrationSha256,'Invalid target migration hash');
 assert.equal(candidate.trackedClean,true,'Verification requires an unchanged committed candidate');
 for(const key of Object.keys(P4_FINAL_TARGET))assert.equal(candidate[key],profile[key],'Candidate target mismatch '+key);
 assert.deepEqual(manifest.candidate,candidate,'Evidence belongs to a different candidate');
 const milestones=object(manifest.milestones,'Missing verification milestones');exactIds(Object.keys(milestones),Object.keys(P4_VERIFICATION_CHECKS),'Verification milestone set mismatch');
 const seen=new Set(),seenHashes=new Set(),digests={};
 const read=async(ref)=>{
  object(ref,'Missing artifact reference');const file=p4RelativePath(ref.path);sha(ref.sha256,'Invalid artifact digest');
  assert(!seen.has(file)&&!seenHashes.has(ref.sha256),'Reused verification artifact '+file);seen.add(file);seenHashes.add(ref.sha256);
  const bytes=await readArtifact(file);
  assert(Buffer.isBuffer(bytes)&&bytes.length&&p4Hash(bytes)===ref.sha256,'Missing or altered verification artifact '+file);
  return bytes;
 };
 for(const [kind,checks] of Object.entries(P4_VERIFICATION_CHECKS)){
  const ref=milestones[kind],report=json(await read(ref));assert.equal(report.schema,'p4-milestone/v1');assert.equal(report.kind,kind);
  assert.equal(report.scope,'isolated-local');assert.deepEqual(report.candidate,candidate,'Milestone candidate mismatch '+kind);assert.equal(report.exitCode,0,'Acceptance process failed '+kind);
  const witnesses=object(report.checks,'Missing milestone checks '+kind);
  exactIds(Object.keys(witnesses),checks,'Milestone check set mismatch '+kind);
  const labels=verifyRun(kind,await read(report.run),checks,candidate),used=new Set();
  for(const [check,witness] of Object.entries(witnesses)){
   if(labels){
    const pair=[witness?.suite,witness?.test],key=JSON.stringify(pair);
    assert(pair.every(x=>typeof x==='string'&&x.length)&&labels.some(x=>x[0]===pair[0]&&x[1]===pair[1])&&!used.has(key),'Missing distinct passed test witness '+check);
    used.add(key);
   }else assert.equal(witness,'passed','Milestone did not pass '+check);
  }
  digests[kind]=ref.sha256;
 }
 const evidence=Object.freeze({candidate:Object.freeze({...candidate}),milestones:Object.freeze(digests)});verifiedBundles.add(evidence);return evidence;
}
export function assertP4Manifests(source,sql,{complete=true,verification}={}){
 assertP4Profile(source);assertP4Profile(sql);if(complete){assertCompleteP4(source,verification);assertCompleteP4(sql,verification);}
 for(const key of ['version','ruleVersion','schemaVersion','engineRevision','characterDefinitions','cardDefinitions','cardInstances','courseDefinitions','godDefinitions','enabledCourseIds','enabledGodIds','capabilities','sourceSnapshotAlgorithm'])assert.deepEqual(source[key],sql[key],'Mixed source/SQL '+key);
 assert.equal(source.sourceSnapshotAlgorithm,'sha256-path-codepoint-v1');assert.match(source.sourceCommit,/^[a-f0-9]{40}$/);assert.equal(source.sourceCommit,sql.sourceCommit);assert.equal(typeof source.sourceDirty,'boolean');assert.equal(source.sourceDirty,sql.sourceDirty);assert.match(source.sourceSnapshotSha256,/^[a-f0-9]{64}$/);assert.equal(source.sourceSnapshotSha256,sql.sourceSnapshotSha256);assert.equal(p4SnapshotDigest(source.files),source.sourceSnapshotSha256,'Source snapshot digest');p4SnapshotDigest(sql.files);
 for(const [f,sha] of Object.entries(sql.files))if(f.startsWith('migrations/'))assert.equal(source.files['database/'+f],sha,'Source/SQL migration drift '+f);
 if(complete){
  assert.equal(source.sourceDirty,false,'Complete manifests require a clean snapshot');
  assert.equal(source.sourceCommit,verification.candidate.sourceCommit,'Verification source commit mismatch');
  assert.equal(source.sourceTree,verification.candidate.sourceTree,'Verification source tree mismatch');assert.equal(sql.sourceTree,source.sourceTree,'Mixed source/SQL tree');
  const chain=Object.entries(sql.files).filter(([f])=>f.startsWith('migrations/')).map(([f,digest])=>[f.slice('migrations/'.length),digest]).sort(([a],[b])=>a.localeCompare(b,'en'));
  assert.equal(chain.length,source.engineRevision+1,'Missing verified migration files');
  for(const [i,[name]] of chain.entries())assert(new RegExp('^'+String(i).padStart(3,'0')+'_.+\\.sql$').test(name),'Invalid verified migration order');
  assert.equal(p4Hash(chain.map(([name,digest])=>digest+'  '+name+'\n').join('')),verification.candidate.migrationChainSha256,'Verification migration chain mismatch');assert.equal(chain.at(-1)[1],verification.candidate.targetMigrationSha256,'Verification target migration mismatch');
 }

}
