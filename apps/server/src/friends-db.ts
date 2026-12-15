import {PGlite} from '@electric-sql/pglite';
import {createHash} from 'node:crypto';
import {lstat,mkdir,open,readFile,readdir,realpath,rename,unlink,writeFile} from 'node:fs/promises';
import {hostname} from 'node:os';
import {basename,dirname,join,resolve,sep} from 'node:path';
import type {Rpc} from '../../../packages/online/src/protocol';
import {databaseReady,REQUIRED_ENGINE_REVISION} from '../../../packages/online/src/version';
import hashes from './friends-sql.json';

const sha=(b:Uint8Array|string)=>createHash('sha256').update(b).digest('hex');
const format='monkey-legend-friends/pglite-0.5.10/040+041+042-ffa-234/'+sha(JSON.stringify(hashes));
const migrations=Object.keys(hashes).filter(p=>p.startsWith('database/migrations/')).sort() as (keyof typeof hashes)[];
async function sql(path:keyof typeof hashes){
 const bytes=await readFile(path);
 if(sha(bytes)!==hashes[path])throw Error('SQL 校验失败：'+path);
 return bytes.toString('utf8');
}
async function verifyG4(db:PGlite){
 const proof=await db.exec(await sql('database/verify-p4-g4.sql'));
 if(proof.length!==3||proof.some(r=>r.rows.length!==1||
   Object.entries(r.rows[0] as Record<string,unknown>).some(([k,v])=>k==='health'?!databaseReady(v):v!==true)))
  throw Error('G4 校验失败');
}
async function install(db:PGlite){
 if(migrations.length!==41||migrations.some((p,i)=>!basename(p).startsWith(String(i).padStart(3,'0')+'_')))
  throw Error('迁移清单不完整');
 // 000–040 have no transaction wrapper; keep coupled migrations in one unit.
 await db.transaction(async tx=>{
  await tx.exec('create role anon nologin; create role authenticated nologin; revoke create on schema public from public;');
  for(const path of migrations)await tx.exec(await sql(path));
 });
 await verifyG4(db);
 // Both performance scripts own their transactions. Never split or nest them.
 await db.exec(await sql('database/performance/v40/041_p4_performance.sql'));
 await db.exec(await sql('database/performance/v40/042_friends_small_ffa.sql'));
}

function runtime(db:PGlite){
 let queued=0,closing=false,tail=Promise.resolve();
 const rpc:Rpc=async(name,args)=>{
  if(closing||queued>=64)throw Error('服务繁忙，请保留原请求重试');
  const deadline=performance.now()+15000;
  queued++;
  const next=tail.then(async()=>{
   if(performance.now()>deadline)throw Error('请求排队超时');
   let query:string,values:unknown[];
   switch(name){
    case 'ml_health':query='select public.ml_health() as value';values=[];break;
    case 'ml_maintenance':
     if(args.p_limit!==20)throw Error();
     query='select public.ml_maintenance($1::integer) as value';values=[20];break;
    case 'ml_room':case 'ml_chat':case 'ml_watch':
     if(!args.p_request||typeof args.p_request!=='object'||Array.isArray(args.p_request))throw Error();
     query=name==='ml_room'?'select public.ml_room($1::jsonb) as value':
      name==='ml_chat'?'select public.ml_chat($1::jsonb) as value':'select public.ml_watch($1::jsonb) as value';
     values=[JSON.stringify(args.p_request)];break;
    default:throw Error();
   }
   return db.transaction(async tx=>{
    await tx.exec((name==='ml_health'?'set transaction read only; ':'')+
     "set local role anon; set local search_path=pg_catalog; set local statement_timeout='15s';");
    const {rows}=await tx.query<{value:Record<string,unknown>}>(query,values);
    const value=rows[0]?.value;
    if(rows.length!==1||!value||typeof value!=='object'||Array.isArray(value))throw Error();
    if(name==='ml_health'&&(!databaseReady(value)||value.engineRevision!==REQUIRED_ENGINE_REVISION))throw Error();
    return value;
   });
  });
  tail=next.then(()=>{},()=>{});
  try{return await next;}catch{throw Error('数据库暂不可用，请保留原请求重试');}finally{queued--;}
 };
 return {rpc,drain:()=>{closing=true;return tail;}};
}

export async function openFriends(data:string,seedDigest:string){
 if(!data.trim())throw Error('ML_FRIENDS_DATA 无效');
 const dir=resolve(data);
 await mkdir(dirname(dir),{recursive:true,mode:0o700});
 const parent=await realpath(dirname(dir)),root=join(parent,basename(dir)),web=await realpath('dist');
 if(!basename(dir)||root===web||root.startsWith(web+sep))throw Error('数据目录不能放在网页文件夹内');
 // Single-process lease. Never guess whether a lock left after a crash is stale.
 const lock=root+'.lock';
 const lease=await open(lock,'wx',0o600).catch(()=>{throw Error('数据目录无法锁定，请检查写权限和其他实例；不要自动清理锁文件');});
 let db:PGlite|undefined;
 async function release(){
  if(db)await db.close();
  await lease.close();
  await unlink(lock);
 }
 let stage='检查数据目录';
 try{
  await lease.writeFile(JSON.stringify({pid:process.pid,host:hostname(),started:new Date().toISOString()}));
  await mkdir(root,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
  if(!(await lstat(root)).isDirectory())throw Error();
  const first=(await readdir(root)).length===0;
  const pg=join(root,'pg'),marker=join(root,'ready');
  if(first){
   stage='校验空库模板';
   const seed=await readFile('server-dist/friends-empty.tar.gz');
   if(sha(seed)!==seedDigest)throw Error();
   await mkdir(pg,{mode:0o700});
   stage='初始化 PGlite';
   db=new PGlite(pg,{loadDataDir:new Blob([seed])});
  }else{
   // PGlite normally bootstraps a missing cluster. Refuse that behavior on reuse.
   stage='检查已有数据和版本标记';
   if(!(await lstat(marker)).isFile()||await readFile(marker,'utf8')!==format||
      !(await lstat(pg)).isDirectory()||!(await lstat(join(pg,'PG_VERSION'))).isFile()||
      (await readFile(join(pg,'PG_VERSION'),'utf8')).trim()!=='18'||
      !(await lstat(join(pg,'global/pg_control'))).isFile()||!(await lstat(join(pg,'base'))).isDirectory())throw Error();
   stage='打开已有 PGlite';
   db=new PGlite(pg);
  }
  await db.waitReady;
  if(first){stage='安装 000–040、041 和好友房人数扩展';await install(db);}
  stage='核验 041、G4、好友房人数和运行权限';
  await db.exec(await sql('database/performance/v40/verify.sql'));
  await db.exec(await sql('database/performance/v40/verify-friends-small-ffa.sql'));
  await verifyG4(db);
  const {rows}=await db.query<{ok:boolean}>(`
   select count(*)=1 and bool_and(not (rolsuper or rolcanlogin or rolcreatedb or rolcreaterole or rolbypassrls or rolreplication)
      and not exists(select 1 from pg_auth_members where member=r.oid)
      and not exists(select 1 from pg_namespace n where left(n.nspname,3)='ml_' and has_schema_privilege(r.oid,n.oid,'usage,create'))
      and (select count(*)=5 and bool_and(p.prosecdef and p.oid in ('public.ml_health()'::regprocedure,
        'public.ml_room(jsonb)'::regprocedure,'public.ml_watch(jsonb)'::regprocedure,
        'public.ml_chat(jsonb)'::regprocedure,'public.ml_maintenance(integer)'::regprocedure))
       from pg_proc p where p.pronamespace='public'::regnamespace and has_function_privilege(r.oid,p.oid,'execute'))) as ok
   from pg_roles r where rolname='anon'`);
  if(!rows[0]?.ok)throw Error();
  const {rpc,drain}=runtime(db);
  await rpc('ml_health',{});
  if(first){
   // Sole activation point. Partial installs have no marker and cannot be served or silently replaced.
   await db.exec('checkpoint');
   await writeFile(marker+'.tmp',format,{flag:'wx',mode:0o600,flush:true});
   await rename(marker+'.tmp',marker);
  }
  let closed:Promise<void>|undefined;
  return {rpc,first,close:()=>closed??=drain().then(release)};
 }catch{
  await release().catch(()=>{}); // A failed close must leave the lease for manual review.
  throw Error(stage+'失败，已停止；不会重置原数据。');
 }
}
