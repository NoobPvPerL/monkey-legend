// Opt-in on a fresh local engine only; never accepts hosted credentials or a connection string.
// P4_SOCKET=control|optimized P4_VERSION=25|29 P4_ROOMS=1|2 P4_SAMPLES=100
// npx vitest run tests/p4/performance-041-profile.test.ts --maxWorkers=1
// P4_PG_BIN + existing localPostgres helper (optional pg driver) select native loopback PostgreSQL.
// Otherwise this uses a single-process PGlite instance. No private snapshots or credentials in reports.
import {once} from 'node:events';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFile,mkdir,writeFile,readdir} from 'node:fs/promises';
import {setTimeout as pause} from 'node:timers/promises';
import {expect,it} from 'vitest';
import {io,type Socket} from 'socket.io-client';
import {database} from '../p2/database';
import {localPostgres} from '../p2/latency-local-postgres';
import {createGateway} from '../../apps/server/src/gateway';
import {createGame,dispatch,legalSteps,validateState} from '../../packages/game-core/src/index';
import type {GameState,Command} from '../../packages/game-core/src/types';
import {stage4Actions} from '../../packages/game-core/src/stage4-view';
import type {Intent,RoomReply,RoomSnapshot,Rpc} from '../../packages/online/src/protocol';
import {CURRENT_RULE_VERSION,REQUIRED_ENGINE_REVISION} from '../../packages/online/src/version';

const mode=process.env.P4_SOCKET;
const version=Number(process.env.P4_VERSION??25);
const samples=Number(process.env.P4_SAMPLES??100),rooms=Number(process.env.P4_ROOMS??1);
// Both versions must still be in play at round 5. Pin the same seeds across A/B.
const seeds=[43,45,48,49,53,58],watcher=true,targetMs=1000,firstSeed=seeds[0];
type RpcTiming={beforeRpcMs:number;dbRoundTripMs:number;afterRpcMs:number;inflightAtStart:number};
type Segment='early'|'late';
type Row={room:number;seed:number;segment:Segment;round:number;revision:number;actor:number;intent:string;inputSha256:string;
  bytes:number;ackMs:number;success:boolean;rejected?:boolean;error?:string;peerMs?:number[];watchMs?:number;timing?:RpcTiming};
function stats(values:number[]){
 const sorted=values.slice().sort((a,b)=>a-b);
 if(!sorted.length)return {count:0};
 const pct=(p:number)=>sorted[Math.ceil(p*sorted.length)-1];
 return {count:sorted.length,min:sorted[0],mean:sorted.reduce((a,b)=>a+b,0)/sorted.length,
  p50:pct(.5),p95:pct(.95),p99:pct(.99),max:sorted.at(-1),over500:sorted.filter(ms=>ms>500).length,over1000:sorted.filter(ms=>ms>1000).length};
}
function summary(rows:Row[]){
 const good=rows.filter(r=>r.success);
 return {attempts:rows.length,success:good.length,failures:rows.length-good.length,rejections:rows.filter(r=>r.rejected).length,
  timeouts:rows.filter(r=>r.error&&/timed? ?out/i.test(r.error)).length,
  ackMs:stats(good.map(r=>r.ackMs)),failedAckMs:stats(rows.filter(r=>!r.success).map(r=>r.ackMs)),
  lastOtherPlayerMs:stats(good.flatMap(r=>r.peerMs?[Math.max(...r.peerMs)]:[])),
  spectatorMs:stats(good.flatMap(r=>r.watchMs===undefined?[]:[r.watchMs]))};
}
// Use the same legal-action driver for both segments. The TS oracle only selects
// a valid input. SQL still settles each measured command through the gateway.
function next(s:GameState){
 const actor=s.choice?.actor??s.active,player=s.players[actor],c=s.choice;
 const candidates:Intent[]=[];
 if(c){
  const base={type:'choose',choice:c.id} as const;
  if(c.kind.includes('discard')||c.kind==='xiao-overflow')candidates.push({...base,cards:player.hand.slice(0,c.count)});
  if(c.kind==='dadiwen-ap')candidates.push({...base,accept:true});
  if(c.kind==='board-guess')candidates.push({...base,guess:3});
  if(c.kind==='board-path'||c.kind==='gear-push')candidates.push({...base,option:Object.keys(c.options??{})[0]});
  if(c.cells?.length)candidates.push({...base,cell:c.cells[0]});
  if(c.cards?.length)candidates.push({...base,card:c.cards[0]});
  if(c.targets?.length)candidates.push({...base,target:c.targets[0]});
  candidates.push({...base,accept:false},{...base,card:null},{...base,accept:true},base);
 }else if(s.phase==='moving'){
  const cells=legalSteps(s);
  if(cells.length&&s.movement!.path.length<2)candidates.push({type:'step',path:[cells[s.revision%cells.length]]});
  candidates.push({type:'stop'});
 }else{
  const a=stage4Actions(s,actor);
  for(const card of player.hand){
   const info=a.cards[card];
   if(!info?.playable||!info.allowed||info.blocked||info.needsQuote)continue;
   const targets=info.targeted?info.targets.slice(0,1):[];
   const action:Intent={type:'play',card,targets,northGroup:'others'};
   if(info.region)action.region=a.regions[0];
   if(info.costKind==='variable')action.x=1;
   if(info.equipment?.required)action.replacement=info.equipment.cards[0];
   if(card.startsWith('basic-024#'))action.take='hand';
   if(card.startsWith('basic-073#')&&a.copyMounts.length)action.copy=a.copyMounts[0].card;
   if(info.elbow)action.direction=Object.keys(info.pushes[targets[0]]??{})[0] as 'up'|'down'|'left'|'right';
   candidates.push(action);
  }
  if(!player.moved&&player.ap)candidates.push({type:'move'});
  candidates.push({type:'end'});
 }
 for(const intent of candidates){
  const cmd={id:'predict-'+s.revision,revision:s.revision,actor,...intent} as Command;
  const trial=dispatch(s,cmd,s.time+1);
  if(trial.ok)return {intent,actor,trial:trial.state};
 }
 throw Error('No legal test input at '+s.revision+' / '+(c?.kind??s.phase));
}
function fixture(seed:number,segment:Segment){
 let s=createGame({ruleVersion:version===25?'web-v0.1.25':'web-v0.1.29',mode:'ffa',seed,seats:[0,1,2,3],first:0,
  characters:version===25?['character-008','character-015','character-039','character-021']:['god-004','god-008','god-011','god-016'],courses:['course-007','course-008','course-005',null]},Date.now()-1000);
 if(segment==='late'){
  for(let n=0;n<500&&!s.result&&s.round<5;n++)s=next(s).trial;
  if(s.result||s.round<5)throw Error('Fixture did not reach round 5: '+seed);
 }
 validateState(s);
 return s;
}

if(!mode)it('P4 profile inputs: deterministic early and late legal fixtures',()=>{
 for(const segment of ['early','late'] as const){const state=fixture(firstSeed,segment);expect(next(state).trial.revision).toBeGreaterThan(state.revision);}
});
else it('P4: four-player authoritative ACK and peer-delivery latency',async()=>{
 expect(['control','optimized']).toContain(mode);
 expect([25,29]).toContain(version);

 expect(CURRENT_RULE_VERSION).toBe('web-v0.1.29');
 expect(REQUIRED_ENGINE_REVISION).toBe(40);
 expect(Number.isSafeInteger(samples)&&samples>0&&samples<=1000).toBe(true);
 expect(Number.isSafeInteger(rooms)&&rooms>0&&rooms<=4).toBe(true);
 const sql=mode==='optimized'?await readFile('database/performance/v40/041_p4_performance.sql','utf8'):null;
 const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
 const inputs={harnessSha256:sha(await readFile('tests/p4/performance-041-profile.test.ts','utf8')),applySha256:sql?sha(sql):null,gatewaySha256:sha(await readFile('apps/server/src/gateway.ts','utf8'))};
 const db=process.env.P4_PG_BIN?await localPostgres(process.env.P4_PG_BIN):await database(undefined,31),all:Row[]=[],sockets=new Set<Socket>();
 // Driver timing includes pool wait, lock contention, server execution and
 // decoding. Do not call it pure SQL time or subtract it from the acceptance SLA.
 let inFlight=0;
 const marks=new Map<string,{begin:number;end:number;concurrent:number}>();
 const rpc:Rpc=async(name,args)=>{
  const request=args.p_request as {op?:string;requestId?:string}|undefined;
  const record=name==='ml_room'&&request?.op==='game'&&request.requestId;
  const noPayload=name==='ml_health'||name==='ml_maintenance';
  const sql=name==='ml_health'?'select public.ml_health() v':name==='ml_maintenance'?'select public.ml_maintenance(20) v':`select public.${name}($1::jsonb) v`;
  const params=noPayload?[]:[JSON.stringify(args.p_request)];
  const concurrent=inFlight++,begin=performance.now();
  try{return (await db.query<{v:unknown}>(sql,params)).rows[0].v;}
  finally{
   inFlight--;
   if(record)marks.set(record,{begin,end:performance.now(),concurrent});
  }
 };
 const server=createGateway({origin:'http://localhost',rpc});
 const readyMs:number[]=[],runId=Date.now(),dir='artifacts/performance-p4';
 await mkdir(dir,{recursive:true});
 const output=dir+'/socket-'+mode+'-v'+version+'-'+rooms+'r-'+runId+'.json';
 const failures:string[]=[];
 const report=()=>({mode,backend:'backend' in db?db.backend:'PGlite (single WASM instance, in gateway process)',network:'localhost WebSocket',engineRevision:40,
  ruleVersion:'web-v0.1.'+version,samplesPerSegmentPerRoom:samples,rooms,watcher,firstSeed,targetMs,inputs,readyMs,overall:summary(all),
  byIntent:Object.fromEntries(Array.from(new Set(all.map(r=>r.intent))).sort().map(k=>[k,summary(all.filter(r=>r.intent===k))])),
  early:summary(all.filter(r=>r.segment==='early')),late:summary(all.filter(r=>r.segment==='late')),failures,
  acceptance:mode==='optimized'&&samples>=100&&all.length===2*samples*rooms&&all.every(r=>r.success&&r.ackMs<=targetMs&&r.peerMs?.length===3&&(!watcher||r.watchMs!==undefined))&&!failures.length});
 try{
  for(const file of ['apply','verify','rollback'])await db.exec(await readFile('database/performance/v31/'+file+'.sql','utf8'));
  const upgrades=(await readdir('database/migrations')).filter(f=>/^0(?:3[2-9]|40)_.+\.sql$/.test(f)).sort();
  expect(upgrades).toHaveLength(9);
  for(const file of upgrades)await db.exec(await readFile('database/migrations/'+file,'utf8'));
  if(sql){
   await db.exec(sql);
   await db.exec(await readFile('database/performance/v40/verify.sql','utf8'));
  }
  server.http.listen(0,'127.0.0.1');await once(server.http,'listening');
  const url='http://127.0.0.1:'+(server.http.address() as {port:number}).port;
  for(let n=0;n<3;n++){
   const start=performance.now(),response=await fetch(url+'/ready');
   expect(response.status).toBe(200);expect((await response.json()).ok).toBe(true);readyMs.push(performance.now()-start);
  }
  async function play(room:number,segment:Segment){
   let count=0;
   for(let cycle=0;count<samples&&cycle<12;cycle++){
    const clients:Socket[]=[],views:RoomSnapshot[]=[],received=new Map<string,number>();
    const seed=seeds[(cycle+room)%seeds.length];
    try{
     for(let i=0;i<(watcher?5:4);i++){
      const client=io(url,{transports:['websocket'],reconnection:false});
      clients.push(client);sockets.add(client);
      client.on('snapshot',(snapshot:RoomSnapshot)=>{
       views[i]=snapshot;
       if(snapshot.game){
        const key=i+':'+snapshot.game.revision;
        if(!received.has(key))received.set(key,performance.now());
       }
      });
      const reply:RoomReply=await client.timeout(60000).emitWithAck('attach',{name:'bench'+room+'seat'+i,token:randomBytes(32).toString('hex'),
       requestId:randomUUID(),...(i?{op:i===4?'watch':'join',code:views[0].code}:{op:'create'})});
      if(!reply.ok||!reply.snapshot)throw Error('attach: '+reply.error);
     }
     const matchId=randomUUID(),roomId=views[0].roomId;
     if(version===29){
      const wait=performance.now()+10000;
      while(!views[0].members.every(Boolean)){
       if(performance.now()>wait)throw Error('lobby not synchronized');
       await pause(5);
      }
      const host=views[0];
      const enabled:RoomReply=await clients[0].timeout(60000).emitWithAck('command',{op:'configure-gods',enabled:true,roomRevision:host.roomRevision,requestId:randomUUID()});
      if(!enabled.ok)throw Error('god setup: '+enabled.error);
     }
     let state=fixture(seed,segment);
     await db.query("update ml_private.rooms set game=$1::jsonb,status='playing',match_id=$2,revision=revision+1 where id=$3",[JSON.stringify(state),matchId,roomId]);
     const sync=async(rev:number)=>{
      const deadline=performance.now()+60000;
      while(!clients.every((_,i)=>views[i]?.matchId===matchId&&views[i].game?.revision===rev)){
       if(performance.now()>deadline)throw Error('peer sync failed at '+rev+': '+views.map(v=>v.game?.revision));
       await pause(5);
      }
      if(!views.every((v,i)=>v.seat===(i===4?null:i)))throw Error('seat mismatch');
     };
     await sync(state.revision);
     while(count<samples&&!state.result&&(segment==='early'?state.round<5:state.round>=5)){
      const {actor,intent}=next(state);
      const request={op:'game',matchId,revision:state.revision,intent,requestId:randomUUID()};
      const row:Row={room,segment,seed,actor,inputSha256:sha(JSON.stringify(intent)),revision:state.revision,round:state.round,bytes:Buffer.byteLength(JSON.stringify(state)),
       intent:intent.type==='choose'?'choose:'+state.choice?.kind:intent.type==='play'?'play:'+intent.card.split('#')[0]:intent.type,ackMs:0,success:false};
      all.push(row);
      const start=performance.now();
      let reply:RoomReply&{appliedRevision?:number;matchId?:string};
      try{reply=await clients[actor].timeout(60000).emitWithAck('command',request);}
      catch(e){row.error=String(e);throw e;}
      finally{row.ackMs=performance.now()-start;}
      {
       const mark=marks.get(request.requestId);
       if(mark)row.timing={beforeRpcMs:mark.begin-start,dbRoundTripMs:mark.end-mark.begin,afterRpcMs:start+row.ackMs-mark.end,inflightAtStart:mark.concurrent};
       marks.delete(request.requestId);
      }
      const snap=reply.snapshot;
      if(!reply.ok||reply.duplicate||!snap||snap.roomId!==roomId||snap.seat!==actor||snap.matchId!==matchId||!snap.game||snap.game.revision<=state.revision||reply.matchId!==matchId||reply.appliedRevision!==snap.game.revision){
       row.rejected=!reply.ok;row.error=reply.error??'ACK did not advance this seat and match';throw Error(row.intent+': '+row.error);
      }
      row.success=true;
      await sync(snap.game.revision);
      const delays=clients.map((_,i)=>received.get(i+':'+snap.game!.revision)!-start);
      if(!delays.every(ms=>Number.isFinite(ms)&&ms>=0))throw Error('invalid snapshot correlation');
      row.peerMs=delays.slice(0,4).filter((_,i)=>i!==actor);
      if(watcher)row.watchMs=delays[4];
      state=(await db.query<{game:GameState}>('select game from ml_private.rooms where id=$1',[roomId])).rows[0].game;
      if(state.revision!==snap.game.revision)throw Error('authoritative revision mismatch');
      validateState(state);
      for(let i=0;i<5;i++){
       const game=views[i].game!;
       if(game.version!==state.version||['deck','queue','random','cardStack'].some(k=>k in game))throw Error('version or projection visibility drift');
       for(let j=0;j<4;j++){
        if(i===4||j===i){
         if(JSON.stringify(game.players[j].hand)!==JSON.stringify(state.players[j].hand))throw Error('visible hand mismatch');
        }else if('hand' in game.players[j])throw Error('private hand exposed');
       }
       if(i===4&&game.p4?.action!=null)throw Error('private course action exposed to observer');
      }
      count++;
      if(count%10===0||count===1||row.ackMs>targetMs)process.stdout.write(JSON.stringify({room,segment,count,ackMs:row.ackMs,round:row.round,intent:row.intent})+'\n');
     }
    }finally{for(const client of clients){client.disconnect();sockets.delete(client);}}
   }
   if(count!==samples)throw Error('incomplete sample set: '+segment+' '+count);
  }
  for(const segment of ['early','late'] as const){
   const results=await Promise.allSettled(Array.from({length:rooms},(_,i)=>play(i,segment)));
   for(const result of results)if(result.status==='rejected')failures.push(segment+': '+String(result.reason));
  }
 }catch(e){failures.push(String(e));}
 finally{
  for(const socket of sockets)socket.disconnect();
  await server.close();await db.close();
  const {byIntent,...headline}=report();process.stdout.write(JSON.stringify({...headline,output})+'\n');await writeFile(output,JSON.stringify({...report(),rows:all},null,2)+'\n');
 }
 expect(failures).toEqual([]);
 expect(all).toHaveLength(samples*rooms*2);
 if(mode==='optimized'&&samples>=100)expect(report().acceptance,'Read '+output+'; all valid commands must be <=1000 ms').toBe(true);
},3600000);
