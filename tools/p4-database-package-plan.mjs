import assert from 'node:assert/strict';
import {p4Hash,assertP4Profile} from './p4-delivery-inputs.mjs';
export function p4DatabaseUpgradeBases(profile){assertP4Profile(profile);return Object.freeze(Array.from({length:profile.engineRevision-18},(_,i)=>18+i));}
export function p4UpgradeFile(profile,base){assert(p4DatabaseUpgradeBases(profile).includes(base),'Unsupported complete upgrade baseline');return `UPGRADE-FROM-${String(base).padStart(3,'0')}-ONE-STATEMENT.sql`;}
const guard=target=>`DO $p4_version_guard$ DECLARE h jsonb; BEGIN IF to_regprocedure('public.ml_health()') IS NOT NULL THEN EXECUTE 'select public.ml_health()' INTO h;IF coalesce((h->>'engineRevision')::int,0)>${target} THEN RAISE EXCEPTION 'Refuse database downgrade';END IF;END IF;END $p4_version_guard$;\n`;
function oneStatement(body,prefix=''){
 const digest=p4Hash(body).slice(0,16),inner='$ml_body_'+digest+'$',outer='$ml_outer_'+digest+'$';assert(!body.includes(inner)&&!body.includes(outer),'SQL delimiter collision');return `DO ${outer} BEGIN ${prefix}EXECUTE ${inner}${body}${inner}; END ${outer};\n`;
}
export function p4DatabaseMigrationChain(profile,migrations){
 assertP4Profile(profile);assert(Array.isArray(migrations),'Expected migration inputs');const target=profile.engineRevision;
 const selected=migrations.filter(m=>/^\d{3}_.+\.sql$/.test(m.file)).sort((a,b)=>a.file.localeCompare(b.file,'en'));
 assert.equal(selected.length,target+1,'Expected exactly the target migration chain');assert.equal(new Set(selected.map(m=>m.file)).size,selected.length,'Duplicate migration name');
 for(const [i,m] of selected.entries()){assert.equal(Number(m.file.slice(0,3)),i,'Missing/duplicate migration revision');assert(typeof m.body==='string'&&m.body.trim(),'Empty migration body');}
 return selected;
}
/** Pure assembly only. Real archive production additionally requires verified release evidence. */
export function p4DatabasePackagePlan(profile,migrations,{upgrade=false}={}){
 const selected=p4DatabaseMigrationChain(profile,migrations),target=profile.engineRevision;
 const applicable=selected.filter(m=>!upgrade||Number(m.file.slice(0,3))>=5),body=guard(target)+(upgrade?"DO $p4_schema_guard$ BEGIN IF coalesce(public.ml_health()->>'schemaVersion','') NOT IN ('1','2') THEN RAISE EXCEPTION 'Expected installed schema1 or schema2';END IF;END $p4_schema_guard$;\n":'')+applicable.map(m=>'\n-- '+m.file+'\n'+m.body+'\n').join('');
 const files={'install.sql':'-- P4 '+profile.version+'; owner-only SQL.\nBEGIN;\n'+body+'\nCOMMIT;\n','install-one-statement.sql':oneStatement(body)};
 if(upgrade)for(const base of p4DatabaseUpgradeBases(profile)){
  const text=guard(target)+selected.filter(m=>Number(m.file.slice(0,3))>base).map(m=>'\n-- '+m.file+'\n'+m.body+'\n').join(''),prefix=`IF coalesce((public.ml_health()->>'engineRevision')::int,0)<${base} THEN RAISE EXCEPTION 'Expected complete revision ${base} or later';END IF;`;
  files[p4UpgradeFile(profile,base)]=oneStatement(text,prefix);
 }
 return {profile,migrations:applicable,files};
}
