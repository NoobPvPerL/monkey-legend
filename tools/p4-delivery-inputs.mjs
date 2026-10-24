import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolve,isAbsolute,win32,sep} from 'node:path';
export const P4_FULL_COURSE_IDS=Object.freeze(Array.from({length:8},(_,i)=>`course-${String(i+1).padStart(3,'0')}`));
export const P4_FULL_GOD_IDS=Object.freeze(Array.from({length:16},(_,i)=>`god-${String(i+1).padStart(3,'0')}`));
export const P4_FULL_CAPABILITIES=Object.freeze(['courseAcquisition','courseUse','godAcquisition','godAwakening','godFall']);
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
export function assertP4Profile(p){
 assert(p&&typeof p==='object'&&!Array.isArray(p),'Invalid P4 profile');assert.match(p.version,/^0\.4\.\d+-p4\.\d+$/);assert.match(p.ruleVersion,/^web-v0\.1\.\d+$/);assert(Number(p.ruleVersion.split('.').at(-1))>=21&&integer(p.engineRevision,32),'Not a P4 successor');assert.equal(p.schemaVersion,2);
 assert.equal(p.characterDefinitions,53);assert.equal(p.cardDefinitions,76);assert.equal(p.cardInstances,191);enabled(p.enabledCourseIds,'course',P4_FULL_COURSE_IDS);enabled(p.enabledGodIds,'god',P4_FULL_GOD_IDS);assert.equal(p.courseDefinitions,p.enabledCourseIds.length);assert.equal(p.godDefinitions,p.enabledGodIds.length);assert(p.capabilities&&typeof p.capabilities==='object'&&!Array.isArray(p.capabilities),'Missing capability metadata');for(const [k,v] of Object.entries(p.capabilities))assert(typeof v==='boolean','Non-boolean capability '+k);
}
export function deriveP4Profile({version,ruleVersion,engineRevision,catalog}){
 assert.equal(catalog.manifest.version,ruleVersion,'Catalog version mismatch');const r=catalog.runtimeData,ordinary=r.characterIds.filter(id=>/^character-\d{3}$/.test(id));assert.equal(new Set(r.characterIds).size,r.characterIds.length);assert.equal(new Set(r.allCards).size,r.allCards.length);const p={version,ruleVersion,schemaVersion:2,engineRevision,characterDefinitions:ordinary.length,cardDefinitions:Object.keys(r.cards).length,cardInstances:r.allCards.length,courseDefinitions:Object.keys(catalog.p4?.courses??{}).length,godDefinitions:Object.keys(catalog.p4?.gods??{}).length,enabledCourseIds:Object.keys(catalog.p4?.courses??{}).sort(),enabledGodIds:Object.keys(catalog.p4?.gods??{}).sort(),capabilities:{...catalog.p4?.capabilities},sourceSnapshotAlgorithm:'sha256-path-codepoint-v1'};assertP4Profile(p);return p;
}
export function p4IncompleteScope(p){assertP4Profile(p);return {courses:P4_FULL_COURSE_IDS.filter(id=>!p.enabledCourseIds.includes(id)),gods:P4_FULL_GOD_IDS.filter(id=>!p.enabledGodIds.includes(id)),capabilities:P4_FULL_CAPABILITIES.filter(k=>p.capabilities[k]!==true)};}
export function assertCompleteP4(p){const missing=p4IncompleteScope(p);assert(Object.values(missing).every(v=>v.length===0),'Full P4 is incomplete: '+JSON.stringify(missing));}
export function assertP4Manifests(source,sql,{complete=true}={}){
 assertP4Profile(source);assertP4Profile(sql);if(complete){assertCompleteP4(source);assertCompleteP4(sql);}
 for(const key of ['version','ruleVersion','schemaVersion','engineRevision','characterDefinitions','cardDefinitions','cardInstances','courseDefinitions','godDefinitions','enabledCourseIds','enabledGodIds','capabilities','sourceSnapshotAlgorithm'])assert.deepEqual(source[key],sql[key],'Mixed source/SQL '+key);
 assert.equal(source.sourceSnapshotAlgorithm,'sha256-path-codepoint-v1');assert.match(source.sourceCommit,/^[a-f0-9]{40}$/);assert.equal(source.sourceCommit,sql.sourceCommit);assert.equal(typeof source.sourceDirty,'boolean');assert.equal(source.sourceDirty,sql.sourceDirty);assert.match(source.sourceSnapshotSha256,/^[a-f0-9]{64}$/);assert.equal(source.sourceSnapshotSha256,sql.sourceSnapshotSha256);assert.equal(p4SnapshotDigest(source.files),source.sourceSnapshotSha256,'Source snapshot digest');p4SnapshotDigest(sql.files);
 for(const [f,sha] of Object.entries(sql.files))if(f.startsWith('migrations/'))assert.equal(source.files['database/'+f],sha,'Source/SQL migration drift '+f);
}
