import {PGlite} from '@electric-sql/pglite';
import type {Reply,Snapshot} from '../../../packages/online/src/protocol';
import {databaseReady} from '../../../packages/online/src/version';
import type {Gate,LocalReply,LocalRequest,TableSettings} from './local-protocol';

declare const ML_BIN:string[],ML_SQL:string[];
const emit=(reply:LocalReply)=>self.postMessage(reply);
const report=(phase:string)=>emit({type:'loading',phase});
function unpack(text:string){
 const binary=atob(text),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
}
async function bootstrap(){
 report('准备离线规则');
 const [pgliteWasmModule,initdbWasmModule,fsBundle]=await Promise.all([
  unpack(ML_BIN[0]).arrayBuffer().then(bytes=>WebAssembly.compile(bytes)),
  unpack(ML_BIN[1]).arrayBuffer().then(bytes=>WebAssembly.compile(bytes)),
  unpack(ML_BIN[2]).blob(),
 ]);
 const db=await PGlite.create({pgliteWasmModule,initdbWasmModule,fsBundle,postgresqlconf:'shared_buffers = 12MB\nmax_connections = 10\n'});
 // Match friends-db.ts, using the same hash-checked, unmodified files and transaction boundaries.
 await db.transaction(async tx=>{
  await tx.exec('create role anon nologin; create role authenticated nologin; revoke create on schema public from public;');
  for(let i=0;i<=40;i++){
   if(i%5===0)report('准备离线规则 · '+i+'/42');
   await tx.exec(await unpack(ML_SQL[i]).text());
  }
 });
 report('核对课程和神牌');
 for(let i=41;i<=44;i++)await db.exec(await unpack(ML_SQL[i]).text());
 const checks=await db.exec(await unpack(ML_SQL[45]).text());
 if(checks.length!==3||checks.some(r=>r.rows.length!==1||
   Object.entries(r.rows[0] as Record<string,unknown>).some(([k,v])=>k==='health'?!databaseReady(v):v!==true)))throw Error('规则不完整');
 return db;
}
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
function table(db:PGlite){
 let seats:{name:string;token:string;epoch:number}[]=[];
 let current:Snapshot|undefined,gate:Gate|undefined,ticket=0;
 const rpc=async(seat:number,op:string,extra:object={})=>{
  const packet={...seats[seat],op,requestId:randomId(),roomId:current?.roomId,...extra};
  const reply=await db.transaction(async tx=>{
   await tx.exec('set local role anon;set local search_path=pg_catalog;');
   return (await tx.query<{v:Reply}>('select public.ml_room($1::jsonb) v',[JSON.stringify(packet)])).rows[0].v;
  });
  if(!reply.snapshot||reply.snapshot.seat!==seat)throw Error('座位不可用');
  current=reply.snapshot;
  return reply.ok?'':reply.error??'操作没有生效';
 };
 async function start({count,team,gods,names}:TableSettings){
  current=undefined;gate=undefined;
  seats=Array.from({length:count},(_,i)=>({name:names[i],token:randomId(),epoch:1}));
  const lobby=async(seat:number,op:string,extra:object={})=>{
   const error=await rpc(seat,op,{roomRevision:current?.roomRevision,...extra});
   if(error)throw Error(error);
  };
  await lobby(0,'create',{playerCount:count});
  for(let i=1;i<count;i++)await lobby(i,'join',{code:current!.code});
  if(team)await lobby(0,'mode',{mode:'team'});
  if(gods)await lobby(0,'configure-gods',{enabled:true});
  for(let i=0;i<count;i++)await lobby(i,'ready',{ready:true});
  await lobby(0,'start');
 }
 const actor=(s:Snapshot)=>s.status==='drafting'?s.draft!.offer!.actor:s.game!.choice?.actor??s.game!.active;
 function deadline(s:Snapshot){
  const game=s.game;
  if(s.status==='drafting')return s.draft!.offer!.deadline;
  if(!game||game.result)return null;
  return game.choice?.deadline??(game.clock.since===null?null:game.clock.since+game.clock.remaining);
 }
 function cover(seat:number){
  const s=current!,name=seats[seat].name;
  gate={type:'gate',ticket:++ticket,seat,name,deadline:deadline(s),
   stage:s.game?.result?'结算':seat!==actor(s)?'看牌':s.status==='drafting'?s.draft?.status==='courses'?'课程':'角色':s.game?.choice?'选择':'行动'};
  emit(gate);
 }
 function show(error=''){
  const s=current!;
  gate=undefined;
  if(s.game?.players.some(p=>p.seat!==s.seat&&Object.hasOwn(p,'hand')))throw Error('手牌投影异常');
  emit({type:'show',snapshot:s,deadline:deadline(s),error});
 }
 return async(message:LocalRequest)=>{
  if(message.type==='start'){await start(message.settings);cover(actor(current!));return;}
  if(!current)throw Error('未开局');
  const previous=actor(current);
  if(message.type==='reveal'){
   if(!gate||gate.ticket!==message.ticket){if(gate)emit(gate);return;}
   await rpc(gate.seat,'view');
   if(previous!==actor(current)&&!current.game?.result){cover(actor(current));return;}
   show();return;
  }
  if(message.type==='pass'){
   if(!gate&&current.status==='playing'&&seats[message.seat])cover(message.seat);
   return;
  }
  if(message.type==='tick'){
   await rpc(current.seat,'view');
   if(current.game?.result){
    // A timeout during handover may finish a match. Never reopen the preceding player's hand.
    if(gate)cover(gate.seat);else show();
    return;
   }
   if(gate||previous!==actor(current)){cover(actor(current));return;}
   show();return;
  }
  if(gate){emit(gate);return;}
  const error=await rpc(current.seat,message.command.op,message.command);
  if(!current.game?.result&&actor(current)!==current.seat){cover(actor(current));return;}
  show(error);
 };
}
async function boot(){
 const run=table(await bootstrap());
 let serial=Promise.resolve();
 self.onmessage=(event:MessageEvent<LocalRequest>)=>{
  serial=serial.then(()=>run(event.data)).catch(()=>emit({type:'failed',message:'本局无法继续，请重新开局。'}));
 };
 emit({type:'ready'});
}
void boot().catch(()=>emit({type:'failed',message:'离线规则加载失败，请用新版浏览器重新打开。'}));
