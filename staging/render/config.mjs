export function options(){
 const local=process.env.STAGE_LOCAL_SMOKE==='1',mode=process.env.STAGE_MODE;
 const u=new URL(process.env.STAGE_ORIGIN??''),access=process.env.STAGE_ACCESS??'',id=process.env.STAGE_ID??'';
 if(!['clean','patched'].includes(mode)||!/^[a-f0-9]{48}$/.test(access)||!/^[a-f0-9]{32}$/.test(id))throw Error('Invalid stage configuration');
 if(u.href!==u.origin+'/'||u.username||u.password||!(local?u.protocol==='http:'&&u.hostname==='127.0.0.1':u.protocol==='https:'&&/^[a-z0-9-]+\.onrender\.com$/.test(u.hostname)&&!u.port))throw Error('Invalid stage origin');
 return {local,mode,origin:u.origin,access,id};
}
export function databaseOptions(url,user,local){
 const p=new URL(url??'');
 if(!['postgres:','postgresql:'].includes(p.protocol)||decodeURIComponent(p.username)!==user||!p.password||!/^\/mlstage_p310(?:_[a-z0-9]+)?$/.test(p.pathname)||p.search||p.hash||!(local?p.hostname==='127.0.0.1':/^dpg-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.render\.com$/.test(p.hostname)))throw Error('Refusing non-staging database');
 return {connectionString:url,ssl:local?false:{rejectUnauthorized:true},connectionTimeoutMillis:7000,statement_timeout:15000};
}
export async function confirmStage(pool,{id,mode}){
 const {rows:[r]}=await pool.query("select current_database() db,id,mode,exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='ml_private' and c.relname='lat31_original') patched from ml_stage_meta.identity");
 if(!r||r.id!==id||r.mode!==mode||r.patched!==(mode==='patched'))throw Error('Refusing mismatched staging DB or overlay');
 return r.db;
}
