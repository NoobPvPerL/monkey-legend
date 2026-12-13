import {it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {randomUUID,randomBytes} from 'node:crypto';
import {io,type Socket} from 'socket.io-client';
import {database} from './database';
import {createGateway} from '../../apps/server/src/gateway';
import {createGame,type GameState} from '../../packages/game-core/src/index';
import type {Reply,Snapshot} from '../../packages/online/src/protocol';

it('P3.9 four-seat latency, projections, idle view, fencing and rollback',async()=>{
 const db=await database(undefined,30);
 const patch=(name:string)=>readFile('database/performance/'+name+'.sql','utf8').then(sql=>db.exec(sql));
 const sockets:Socket[]=[],views:Snapshot[]=[];
 // This regression intentionally uses the revision-30 P3.9 database fixture.
 const server=createGateway({origin:'http://localhost',pollMs:2000,
  databaseRequirement:{ruleVersion:'web-v0.1.19',engineRevision:30,stage4:true},rpc:async(method,args)=>{
  if(method==='ml_health')return (await db.query<{v:unknown}>('select public.ml_health() v')).rows[0].v;
  if(method==='ml_maintenance')return {};
  return (await db.query<{v:unknown}>(`select public.${method}($1::jsonb) v`,[JSON.stringify(args.p_request)])).rows[0].v;
 }});
 try{
  const setup={mode:'ffa',seed:42,seats:[0,1,2,3],first:0,ruleVersion:'web-v0.1.19',characters:['character-001','character-015','character-039','character-021']} as const;
  const game=()=>createGame({...setup,seats:[0,1,2,3],characters:[...setup.characters]},Date.now());
  const sample=game();
  const projections=async()=> (await db.query('select ml_private.public_view($1::jsonb,i) v from generate_series(0,3) i',[JSON.stringify(sample)])).rows;
  const original=await projections();
  await patch('apply');
  expect(await projections()).toEqual(original);
  server.http.listen(0,'127.0.0.1');await once(server.http,'listening');
  const url='http://127.0.0.1:'+(server.http.address() as {port:number}).port;
  const readyMs:number[]=[];
  for(let i=0;i<3;i++){
   const t=performance.now();
   expect((await fetch(url+'/ready')).status).toBe(200);
   readyMs.push(Math.ceil(performance.now()-t));
  }
  const players=Array.from({length:4},(_,i)=>({name:'seat'+i,token:randomBytes(32).toString('hex')}));
  for(const [i,p] of players.entries()){
   const socket=io(url,{transports:['websocket'],reconnection:false});
   sockets.push(socket);socket.on('snapshot',s=>views[i]=s);
   const r:Reply=await socket.timeout(5000).emitWithAck('attach',{...p,requestId:randomUUID(),...(i?{op:'join',code:views[0].code}:{op:'create'})});
   expect(r.ok,r.error).toBe(true);
  }
  const matchId=randomUUID(),roomId=views[0].roomId;
  let state=game();
  await db.query("update ml_private.rooms set game=$1::jsonb,status='playing',match_id=$2,revision=revision+1 where id=$3",[JSON.stringify(state),matchId,roomId]);
  const waitForSeats=async(rev:number)=>{
   for(let n=0;n<250&&!views.every(v=>v.game?.revision===rev);n++)await new Promise(resolve=>setTimeout(resolve,20));
   expect(views.map(v=>v.game?.revision)).toEqual(Array(4).fill(rev));
   expect(views.map(v=>v.seat)).toEqual([0,1,2,3]);
  };
  await waitForSeats(state.revision);
  const probe=async(epoch:number)=>(await db.query<{v:Reply&{reuseGame?:boolean}}>('select public.ml_room($1::jsonb) v',[JSON.stringify({...players[0],roomId,epoch,op:'view',roomRevision:views[0].roomRevision,matchId,revision:state.revision})])).rows[0].v;
  expect((await probe(views[0].epoch)).reuseGame).toBe(true);
  expect((await probe(views[0].epoch-1)).error).toContain('接管');
  const times:number[]=[];
  while(state.round<5&&times.length<60){
   const c=state.choice,seat=c?.actor??state.active;
   const intent=c?{type:'choose',choice:c.id,...(c.kind.includes('discard')?{cards:state.players[seat].hand.slice(0,c.count)}:c.kind==='h-attract'?{cell:c.cells![0]}:c.kind==='board-tax'||c.kind==='response'?{card:c.cards?.[0]??null}:{accept:false})}:{type:'end'};
   const start=performance.now();
   const r:Reply=await sockets[seat].timeout(5000).emitWithAck('command',{op:'game',matchId,revision:state.revision,intent,requestId:randomUUID()});
   times.push(Math.ceil(performance.now()-start));
   expect(r.ok,c?.kind+' '+r.error).toBe(true);
   state=(await db.query<{game:GameState}>('select game from ml_private.rooms where id=$1',[roomId])).rows[0].game;
   await waitForSeats(state.revision);
  }
  expect(state.round).toBe(5);
  const start=performance.now();
  await db.query('select ml_private.public_view($1::jsonb,i%4) from generate_series(0,4) i',[JSON.stringify(state)]);
  const mean=(performance.now()-start)/5;
  const report={times,mean,readyMs,bytes:Buffer.byteLength(JSON.stringify(state))};
  if(process.env.CHECK_LATENCY)process.stdout.write(JSON.stringify(report)+'\n');
  const late=async()=> (await db.query('select ml_private.public_view($1::jsonb,i) v from generate_series(0,3) i',[JSON.stringify(state)])).rows;
  const optimized=await late();
  await patch('rollback');
  expect(await late()).toEqual(optimized);
  expect(await projections()).toEqual(original);
  if(process.env.CHECK_LATENCY){expect(Math.max(...times)).toBeLessThanOrEqual(500);expect(mean).toBeLessThan(100);}
 }finally{for(const s of sockets)s.disconnect();await server.close();await db.close();}
},90000);
