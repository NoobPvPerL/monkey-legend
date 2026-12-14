// Optional performance-test backend. Set P310_PG_BIN to a local PostgreSQL bin
// directory and make the optional node-postgres (pg@8) driver available via
// NODE_PATH. No DATABASE_URL, pre-existing service, users or data are used.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {createRequire} from 'node:module';

type LocalPool={query<T>(sql:string,params?:unknown[]):Promise<{rows:T[]}>;end():Promise<void>};
const run=promisify(execFile);
export async function localPostgres(bin:string){
 const {Pool}=createRequire(import.meta.url)('pg') as {Pool:new(options:Record<string,unknown>)=>LocalPool};
 const temp=await mkdtemp(join(tmpdir(),'p310-local-'));
 const data=join(temp,'data'),password=randomBytes(32).toString('hex'),pw=join(temp,'pw');
 const command=(name:string)=>resolve(bin,process.platform==='win32'?name+'.exe':name);
 const stop=async()=>{
  if(pool)await pool.end();
  if(started)await run(command('pg_ctl'),['-D',data,'-m','smart','-w','stop']);
  await rm(temp,{recursive:true,force:true});
 };
 let pool:LocalPool|undefined,started=false;
 try{
  const server=createServer().listen(0,'127.0.0.1');await once(server,'listening');
  const port=(server.address() as {port:number}).port;
  server.close();await once(server,'close');
  await writeFile(pw,password+'\n',{mode:0o600});
  await run(command('initdb'),['-D',data,'--no-locale','--encoding=UTF8','--auth=scram-sha-256',
    '--username=bench','--pwfile='+pw,...(process.env.P310_PG_SHARE?['-L',resolve(process.env.P310_PG_SHARE)]:[])]);
  await run(command('pg_ctl'),['-D',data,'-l',join(temp,'postgres.log'),'-o',
   '-p '+port+' -c listen_addresses=127.0.0.1 -c unix_socket_directories=','-w','start']);
  started=true;
  const client=pool=new Pool({user:'bench',host:'127.0.0.1',database:'postgres',password,port,ssl:false,max:12,connectionTimeoutMillis:15000});
  await client.query('create role anon; create role authenticated;');
  for(const f of (await readdir('database/migrations')).filter(f=>f.endsWith('.sql')&&Number(f.slice(0,3))<=31).sort()){
   await client.query(await readFile('database/migrations/'+f,'utf8'));
  }
  const backend=(await client.query<{v:string}>('select version() v')).rows[0].v;
  return {backend,query:<T>(sql:string,args?:unknown[])=>client.query<T>(sql,args),exec:(sql:string)=>client.query(sql),close:stop};
 }catch(e){await stop();throw e;}
}
