import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {setImmediate as settle} from 'node:timers/promises';
import {io, type Socket} from 'socket.io-client';
import {expect, it, vi} from 'vitest';
import {createGateway} from '../../apps/server/src/gateway';
import type {RoomReply, Rpc, Snapshot} from '../../packages/online/src/protocol';

function gate() {
 let open!:()=>void;
 const wait=new Promise<void>(resolve=>{open=resolve;});
 return {open,wait};
}

// Only periodic ticks and the monotonic clock are virtual. Attach, notifications and ACKs
// cross real loopback sockets; the stub holds a single database read in flight.
async function fixture(run:(ctx:{
 connect:(name:string)=>Promise<Socket>;views:string[];chat:string[];fault:{next?:'error'|'reject'|'epoch'};hold:ReturnType<typeof gate>;
 started:ReturnType<typeof gate>;commit:ReturnType<typeof gate>;
 })=>Promise<void>) {
 vi.useFakeTimers({toFake:['setInterval','clearInterval','performance']});
 const roomId=randomUUID(),sockets:Socket[]=[],views:string[]=[],chat:string[]=[];
 const fault:{next?:'error'|'reject'|'epoch'}={};
 const hold=gate(),started=gate(),commit=gate();
 let revision=0;
 const rpc:Rpc=async(method,args)=>{
  const {op,name}=args.p_request as {op:string;name:string};
  if(method==='ml_chat'){chat.push(name);return {ok:true,messages:[],lastSeq:0};}
  if(op==='ready'){started.open();await commit.wait;revision++;}
  const snapshot:Snapshot={protocol:1,roomId,code:'1234',status:'lobby',mode:'ffa',host:null,
   members:[],roomRevision:revision,matchId:null,seat:name==='first'?0:1,memberId:name,
   epoch:1,serverTime:Date.now(),game:null};
  if(op==='view'){views.push(name);await hold.wait;}
  if(op==='resume')return {ok:true,snapshot};
  const next=fault.next;delete fault.next;
  if(next==='error')throw Error('test transport failure');
  if(next==='reject')return {ok:false,error:'stale revision'};
  if(next==='epoch')snapshot.epoch++;
  return {ok:true,snapshot};
 };
 const server=createGateway({rpc,origin:'http://localhost',pollMs:2000,maintenanceMs:60000});
 try{
  server.http.listen(0,'127.0.0.1');await once(server.http,'listening');
  const url='http://127.0.0.1:'+(server.http.address() as {port:number}).port;
  const connect=async(name:string)=>{
   const s=io(url,{transports:['websocket'],reconnection:false,forceNew:true});
   sockets.push(s);
   const result:RoomReply=await s.timeout(5000).emitWithAck('attach',{op:'resume',roomId,name,token:'a'.repeat(64)});
   expect(result.ok).toBe(true);await settle();return s;
  };
  await run({connect,views,chat,fault,hold,started,commit});
 }finally{
  hold.open();commit.open();
  for(const s of sockets)s.disconnect();
  await server.close();vi.useRealTimers();
 }
}

it('coalesces missed periodic ticks without catch-up pressure after a slow read',async()=>{
 await fixture(async({connect,views,hold})=>{
  await connect('first');
  vi.advanceTimersByTime(6000);
  expect(views).toEqual(['first']);
  hold.open();await settle();
  expect(views).toEqual(['first']);
  vi.advanceTimersByTime(2000);
  expect(views).toEqual(['first','first']);
 });
});

it('retains peer invalidations during reads and does not hold commands behind stale reads',async()=>{
 await fixture(async({connect,views,hold,started,commit})=>{
  const a=await connect('first');
  const received:Snapshot[]=[];
  a.on('snapshot',s=>received.push(s));
  vi.advanceTimersByTime(2000);
  const b=await connect('second'); // invalidates first while its old read is outstanding
  const ready={op:'ready',requestId:randomUUID(),roomRevision:0,ready:true};
  let acknowledged=false;
  const outcome=a.timeout(5000).emitWithAck('command',ready).then((r:RoomReply)=>{acknowledged=true;return r;});
  await started.wait;await settle();
  expect(acknowledged).toBe(false);
  commit.open();
  expect((await outcome).snapshot?.roomRevision).toBe(1);
  await settle();
  expect(views).toEqual(['first','second']);
  const fresh=new Promise<Snapshot>(resolve=>a.once('snapshot',resolve));
  hold.open();
  expect((await fresh).memberId).toBe('first');
  expect(views).toEqual(['first','second','first']);
  expect(received.map(v=>v.roomRevision)).toEqual([1,1]);
  expect(b.connected).toBe(true);
 });
});

const pushedEvent=(socket:Socket,event:string)=>new Promise<void>(resolve=>socket.once(event,()=>resolve()));
const ready=(s:Socket)=>s.timeout(5000).emitWithAck('command',{
 op:'ready',requestId:randomUUID(),roomRevision:0,ready:true,
}) as Promise<RoomReply>;

it('avoids both redundant timer views after a fresh command and peer read, not chat or peer pushes',async()=>{
 await fixture(async({connect,views,chat,hold,commit})=>{
  hold.open();commit.open();
  const a=await connect('first'),initial=pushedEvent(a,'snapshot');
  const b=await connect('second');await initial;
  vi.advanceTimersByTime(1001);
  const pushed=pushedEvent(b,'snapshot');
  expect((await ready(a)).ok).toBe(true);await pushed;
  expect(views).toEqual(['first','second']);
  vi.advanceTimersByTime(999);
  expect(views).toEqual(['first','second']);
  expect(chat).toEqual(['first','second']);
  const next=pushedEvent(b,'snapshot');
  expect((await ready(a)).ok).toBe(true);await next;
  expect(views).toEqual(['first','second','second']);
  vi.advanceTimersByTime(2000);
  expect(views.slice(3)).toEqual(['first','second']);
 });
});

it('measures the strict one-second boundary from command dispatch, not completion',async()=>{
 await fixture(async({connect,views,started,commit})=>{
  const a=await connect('first');
  vi.advanceTimersByTime(1000);
  const result=ready(a);await started.wait;
  vi.advanceTimersByTime(999);
  commit.open();expect((await result).ok).toBe(true);
  vi.advanceTimersByTime(1);
  expect(views).toEqual(['first']);
 });
});

it.each(['error','reject','epoch'] as const)('does not reuse earlier freshness after %s',async failure=>{
 await fixture(async({connect,views,commit,fault})=>{
  const a=await connect('first');
  commit.open();vi.advanceTimersByTime(1800);
  expect((await ready(a)).ok).toBe(true);
  fault.next=failure;await ready(a);
  vi.advanceTimersByTime(200);
  expect(views).toEqual(['first']);
 });
});

it('flushes an invalidation pending behind a newly committed command',async()=>{
 await fixture(async({connect,views,started,commit,hold})=>{
  hold.open();
  const a=await connect('first');
  vi.advanceTimersByTime(1800);
  const result=ready(a);await started.wait;
  const b=await connect('second');await settle();
  expect(views).toEqual([]);
  const pushed=pushedEvent(b,'snapshot');
  commit.open();expect((await result).ok).toBe(true);
  await pushed;
  expect(views).toEqual(['first','second']);
  vi.advanceTimersByTime(200);
  expect(views).toEqual(['first','second']);
 });
});

it('keeps the periodic fallback after a failed peer read despite recent success',async()=>{
 await fixture(async({connect,views,fault,commit,hold})=>{
  hold.open();commit.open();
  const a=await connect('first');
  vi.advanceTimersByTime(1800);
  expect((await ready(a)).ok).toBe(true);await settle();
  fault.next='error';
  const failed=pushedEvent(a,'availability');
  await connect('second');await failed;
  expect(views).toEqual(['first']);
  vi.advanceTimersByTime(200);
  expect(views).toEqual(['first','first']);
 });
});
