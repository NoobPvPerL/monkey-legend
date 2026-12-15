// Run after npm run build:friends. These are disposable child processes, not a live site.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,readFile,writeFile,mkdir,rm,readdir} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {io} from 'socket.io-client';

async function boot(data){
 const reservation=createServer().listen(0,'127.0.0.1');
 await once(reservation,'listening');
 const port=reservation.address().port;
 reservation.close();await once(reservation,'close');
 const env={...process.env,ML_FRIENDS_DATA:data,ML_LOOPBACK:'1',PORT:String(port)};
 delete env.ML_WEB_ORIGIN;
 const proc=spawn(process.execPath,['server-dist/friends.mjs'],{env,stdio:['ignore','pipe','pipe']});
 let logs='';
 for(const stream of [proc.stdout,proc.stderr])stream.on('data',buf=>{logs+=buf;});
 const exit=once(proc,'exit');
 const base='http://127.0.0.1:'+port;
 async function stop(){
  if(proc.exitCode===null)proc.kill('SIGTERM');
  const [code]=await exit;
  assert.equal(code,0,logs);
 }
 async function ready(){
  let initializing=false;
  for(let i=0;i<600;i++){
   assert.equal(proc.exitCode,null,logs);
   const r=await fetch(base+'/ready',{signal:AbortSignal.timeout(4000)}).catch(()=>null);
   if(r?.status===503)initializing=true;
   if(r?.status===200){
    assert.equal((await r.json()).ok,true);
    const h=await (await fetch(base+'/health')).json();
    assert.equal(h.requiredEngineRevision,40);
    assert.equal(h.ruleVersion,'web-v0.1.29');
    assert.equal(h.friendsSmallFfa,true);
    return initializing;
   }
   await delay(200);
  }
  assert.fail('readiness timeout '+logs);
 }
 function connect(origin=base,transport='websocket'){
  return io(base,{transports:[transport],extraHeaders:{Origin:origin},reconnection:false,forceNew:true,timeout:5000});
 }
 return {proc,exit,stop,ready,connect,logs:()=>logs,base};
}
async function refused(data,pattern){
 const server=await boot(data);
 const timeout=setTimeout(()=>server.proc.kill(),8000);
 try{
  const [code]=await server.exit;
  assert.equal(code,1,server.logs());assert.match(server.logs(),pattern);
 }finally{clearTimeout(timeout);}
}
test('embedded P4: startup gate, one owner, source isolation, restart with an existing room', {timeout:180000},async t=>{
 const tmp=await mkdtemp(join(tmpdir(),'p4-friends-test-'));
 const data=join(tmp,'game');
 const identity='测试甲';
 const s=await boot(data);
 const rooms=[];
 try{
  assert.equal(await s.ready(),true);
  t.diagnostic(s.logs().trim());
  const lock=await readFile(data+'.lock');
  await refused(data,/无法锁定/);
  assert.deepEqual(await readFile(data+'.lock'),lock);
  for(const transport of ['websocket','polling']){
   const foreign=s.connect('https://other.app.workbuddy.host',transport);
   try{await once(foreign,'connect_error');}finally{foreign.disconnect();}
  }
  assert.equal((await fetch(s.base+'/database/verify-p4-g4.sql')).status,404);
  for(const count of [undefined,2,3]){
   const socket=s.connect();
   const who={name:identity+(count??'四'),token:randomBytes(32).toString('hex')};
   const expected=count??4;
   try{
    const reply=await socket.timeout(8000).emitWithAck('attach',{...who,op:'create',requestId:'create-'+expected,...(count?{playerCount:count}:{})});
    assert.equal(reply.ok,true,JSON.stringify(reply));
    const {roomId,seat,playerCount,members}=reply.snapshot;
    assert.ok(roomId);
    assert.equal(seat,0);assert.equal(playerCount??4,expected);assert.equal(members.length,expected);
    rooms.push({roomId,who,expected});
   }finally{socket.disconnect();}
  }
 }finally{await s.stop();}
 assert.deepEqual((await readdir(tmp)).sort(),['game']);
 const second=await boot(data);
 try{
  await second.ready();assert.match(second.logs(),/原目录重启/);
  for(const {roomId,who,expected} of rooms){
   const socket=second.connect(second.base,'polling');
   try{
    const r=await socket.timeout(8000).emitWithAck('attach',{...who,op:'resume',roomId});
    assert.equal(r.ok,true);assert.equal(r.snapshot.seat,0);assert.equal(r.snapshot.roomId,roomId);
    assert.equal(r.snapshot.playerCount??4,expected);assert.equal(r.snapshot.members.length,expected);
   }finally{socket.disconnect();}
  }
 }finally{await second.stop();}
 const oldMarker=await readFile(join(data,'ready'));
 // Reconstruct the authentic previous package's marker using the unchanged SQL hashes.
 const hashes=JSON.parse(await readFile('apps/server/src/friends-sql.json','utf8'));
 const legacy=Object.fromEntries(Object.entries(hashes).filter(([name])=>!/(042_friends_small_ffa|verify-friends-small-ffa)\.sql$/.test(name)));
 const priorDigest=createHash('sha256').update(JSON.stringify(legacy)).digest('hex');
 const priorFormat='monkey-legend-friends/pglite-0.5.10/040+041/'+priorDigest;
 assert.notEqual(oldMarker.toString(),priorFormat);
 await writeFile(join(data,'ready'),priorFormat);
 await refused(data,/版本标记/);
 assert.equal(await readFile(join(data,'ready'),'utf8'),priorFormat);
 await writeFile(join(data,'ready'),oldMarker);
 await writeFile(join(data,'pg','PG_VERSION'),'99\n');
 await refused(data,/版本标记/);
 assert.equal(await readFile(join(data,'pg','PG_VERSION'),'utf8'),'99\n');
 const foreign=join(tmp,'foreign');await mkdir(foreign);
 await writeFile(join(foreign,'file'),'keep');
 await refused(foreign,/版本标记/);
 assert.deepEqual(await readdir(foreign),['file']);
 assert.equal(await readFile(join(foreign,'file'),'utf8'),'keep');
 await rm(tmp,{recursive:true,force:true});
});
