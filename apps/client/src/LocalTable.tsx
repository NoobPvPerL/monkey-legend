import {AudioToggle,useTableSound} from './AudioControls';
import {useEffect,useRef,useState} from 'react';
import workerSource from 'virtual:hotseat';
import {PLAYER_COUNTS,type Intent,type PlayerCount} from '../../../packages/online/src/protocol';
import type {DraftPickIntent} from '../../../packages/online/src/draft-protocol';
import DraftBoard from './DraftBoard';
import OnlineBoard from './OnlineBoard';
import MatchEffects from './MatchEffects';
import Dialog from './Dialog';
import {prepareDraftCommand,prepareGameCommand} from './interaction-guards';
import {useNavigationGuard} from './use-navigation-guard';
import {playerError} from './player-error-copy';
import {LocalArt} from './local-art';
import type {Gate,LocalReply,LocalRequest} from './local-protocol';
import './local-desk.css';

type Art=Record<string,string>;
type DeskProps={onExit?:()=>void;art?:Art};
const unsupported='无法启动离线桌。请用新版 Chrome 或 Edge 打开。';

// In the site version, load only same-origin printed references and keep them in memory.
// The standalone HTML passes all faces directly, so file:// never makes a network request.
function useArt(embedded?:Art){
 const [art,setArt]=useState<Art|undefined>(embedded);
 const [progress,setProgress]=useState('');
 useEffect(()=>{
  if(embedded)return;
  const controller=new AbortController(),signal=controller.signal,urls:Art={};
  async function load(){
   const manifest=await fetch('/references/index.json',{signal});
   if(!manifest.ok)throw Error();
   const items=Object.entries(await manifest.json() as Art),total=items.length;
   if(total!==153)throw Error();
   let loaded=0;
   async function next(){
    while(items.length&&!signal.aborted){
     const [id,path]=items.pop()!;
     if(!/^\/references\/[\w-]+\.(jpg|png)$/.test(path))throw Error();
     const file=await fetch(path,{signal,redirect:'error'});
     if(!file.ok)throw Error();
     const blob=await file.blob();
     if(signal.aborted)return;
     urls[id]=URL.createObjectURL(blob);
     setProgress('载入牌面 · '+(++loaded)+'/'+total);
    }
   }
   await Promise.all(Array.from({length:5},next));
   if(!signal.aborted){setArt(urls);setProgress('');}
  }
  void load().catch(()=>{if(!signal.aborted){controller.abort();setProgress('部分原始牌面未载入，仍可看文字牌效。');setArt(urls);}});
  return ()=>{controller.abort();Object.values(urls).forEach(url=>URL.revokeObjectURL(url));};
 },[embedded]);
 return {art,progress};
}

function PassScreen({gate,busy,onReveal}:{gate:Gate;busy:boolean;onReveal:()=>void}){
 const [armed,setArmed]=useState(false),[now,setNow]=useState(Date.now);
 useEffect(()=>{
  // A second tap on the previous player's confirmation must not reveal the next hand.
  const arm=setTimeout(()=>setArmed(true),480),tick=setInterval(()=>setNow(Date.now()),250);
  return ()=>{clearTimeout(arm);clearInterval(tick);};
 },[]);
 const seconds=gate.deadline===null?null:Math.max(0,Math.ceil((gate.deadline-now)/1000));
 return <section className="local-gate" aria-label="同屏交接">
  <span className={'entry-pawn seat-'+gate.seat} aria-hidden="true"/>
  <p>请把屏幕交给 S{gate.seat+1}</p>
  <h2>{gate.name}</h2>
  <button className="primary" disabled={!armed||busy||seconds===0} onClick={onReveal}>我是 {gate.name}，继续</button>
  <small>{gate.stage}{seconds!==null&&' · '+seconds+' 秒'}</small>
 </section>;
}

export default function LocalTable({onExit,art:embedded}:DeskProps){
 const {art,progress}=useArt(embedded);
 const [count,setCount]=useState<PlayerCount>(4),[team,setTeam]=useState(false),[gods,setGods]=useState(false);
 const [names,setNames]=useState(['','','','']);
 const [screen,setScreen]=useState<LocalReply>({type:'loading',phase:'准备离线规则'});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[animations,setAnimations]=useState(true);
 const [panel,setPanel]=useState<'pass'|'reset'|'exit'|null>(null),[attempt,setAttempt]=useState(0);
 const worker=useRef<Worker|null>(null),waiting=useRef(false),received=useRef(0);
 const room=screen.type==='show'?screen.snapshot:null,gate=screen.type==='gate'?screen:null;
 const setup=!room&&!gate;
 useTableSound(room,Boolean(room),Boolean(gate));
 const navigation=useNavigationGuard(Boolean(gate||room&&!room.game?.result));
 const revealedGame=useRef<string|null>(null);
 const [deal,setDeal]=useState<string|null>(null);
 useEffect(()=>{
  let engine:Worker|undefined,url:string|undefined;
  setScreen({type:'loading',phase:'准备离线规则'});
  const fail=()=>{
   waiting.current=false;setBusy(false);setPanel(null);setError('');
   setScreen({type:'failed',message:unsupported});engine?.terminate();
  };
  try{
   if(!globalThis.Worker||!globalThis.WebAssembly||!globalThis.DecompressionStream||!globalThis.crypto?.randomUUID)throw Error();
   url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}));
   engine=new Worker(url);worker.current=engine;
   engine.onerror=fail;engine.onmessageerror=fail;
   engine.onmessage=({data}:MessageEvent<LocalReply>)=>{
    if(worker.current!==engine)return;
    waiting.current=false;received.current=performance.now();
    setBusy(false);setScreen(data);setError(data.type==='show'?data.error:'');
    if(data.type!=='show'||data.snapshot.game?.result)setPanel(null);
    if(data.type==='show'&&data.snapshot.game&&!data.snapshot.game.result&&
       !['god-birth','h-birth'].includes(data.snapshot.game.choice?.kind??'')&&revealedGame.current!==data.snapshot.matchId){
     revealedGame.current=data.snapshot.matchId;setDeal(data.snapshot.matchId);
    }else if(data.type==='gate')setDeal(null);
   };
  }catch{fail();}
  return ()=>{worker.current=null;engine?.terminate();if(url)URL.revokeObjectURL(url);};
 },[attempt]);
 function send(message:LocalRequest){
  if(waiting.current||!worker.current)return;
  waiting.current=true;setBusy(true);setError('');setPanel(null);
  worker.current.postMessage(message);
 }
 useEffect(()=>{
  if((screen.type!=='show'&&screen.type!=='gate')||!screen.deadline||busy)return;
  const timer=setTimeout(()=>send({type:'tick'}),Math.max(50,screen.deadline-Date.now()+20));
  return ()=>clearTimeout(timer);
 },[screen,busy]);
 useEffect(()=>{window.scrollTo(0,0);},[gate?.ticket,room?.seat,room?.status]);
 const start=()=>{
  const players=names.slice(0,count).map((name,i)=>name.trim()||'玩家 '+(i+1));
  if(new Set(players.map(n=>n.toLowerCase())).size!==count){setError('玩家名不能重复。');return;}
  send({type:'start',settings:{count,names:players,team:count===4&&team,gods:count===4&&gods}});
 };
 function submit(intent:DraftPickIntent|Intent){
  if(!room||waiting.current)return;
  const now=room.serverTime+performance.now()-received.current;
  const prepared=intent.type==='draft-pick'?prepareDraftCommand(room,room,intent,crypto.randomUUID(),now):prepareGameCommand(room,room,intent,crypto.randomUUID(),now);
  const cmd=prepared.command;
  if(cmd&&(cmd.op==='game'||cmd.op==='draft-pick'))send({type:'submit',command:cmd});
  else setError(prepared.error??'请重新选择。');
 }
 function reset(){
  if(waiting.current)return;
  setPanel(null);setError('');setScreen({type:'ready'});setDeal(null);
 }
 const loading=screen.type==='loading'?screen.phase:art?'':progress||'准备牌面';
 return <div data-player-count={count} className={'table-app online-app local-desk'+(room?.game?'':' entry-room')}>
  <header className="topbar">
   <div className="wordmark">应猴传说</div>
   <span className="local-badge">同屏试玩</span>
   {room&&<span className="online-identity">{room.members[room.seat]?.name} · S{room.seat+1}</span>}
   <span className="top-spacer"/>
   <AudioToggle/>
   {room?.status==='playing'&&<button className="ml-utility" disabled={busy} onClick={()=>setPanel('pass')}>换手</button>}
   {!setup&&<button className="ml-utility" disabled={busy} onClick={()=>room?.game?.result?reset():setPanel('reset')}>重开</button>}
   {onExit&&<button className="ml-utility" data-sfx="back" onClick={()=>setup||room?.game?.result?onExit():setPanel('exit')}>返回入口</button>}
  </header>
  {setup&&<section className="room-lobby local-setup" aria-label="同屏开局">
   <h2>同屏开局</h2>
   <fieldset className="entry-player-count" disabled={busy}><legend>玩家人数</legend><div>
    {PLAYER_COUNTS.map(n=><label key={n}><input type="radio" name="local-count" checked={n===count} onChange={()=>setCount(n)}/>{n} 人</label>)}
   </div></fieldset>
   <div className="lobby-members">{names.slice(0,count).map((name,i)=><label key={i} className="player">
    <span className={'entry-pawn seat-'+i} aria-hidden="true"/>
    <input aria-label={'玩家 '+(i+1)} maxLength={24} autoComplete="off" disabled={busy} placeholder={'玩家 '+(i+1)} value={name} onChange={e=>setNames(names.map((v,j)=>j===i?e.target.value:v))}/>
   </label>)}</div>
   <div className="lobby-actions">
    {count===4?<><label>游戏模式 <select disabled={busy} value={team?'team':'ffa'} onChange={e=>setTeam(e.target.value==='team')}><option value="ffa">各自为战</option><option value="team">双人同盟 · 随机2对2</option></select></label>
     <button disabled={busy} role="switch" aria-label="神牌混选" aria-checked={gods} onClick={()=>setGods(!gods)}>神牌混选 · {gods?'开':'关'}</button></>:<strong>各自为战</strong>}
    {screen.type==='failed'?<button className="primary" onClick={()=>setAttempt(a=>a+1)}>重新载入</button>:<button className="primary" disabled={!!loading||busy} onClick={start}>{loading|| (busy?'开局中…':'开始对局')}</button>}
   </div>
   {screen.type==='failed'?<p role="alert">{screen.message}</p>:art&&progress?<p role="status">{progress}</p>:null}
  </section>}
  {error&&<div className="error" role="alert">{playerError(error)}<button type="button" data-sfx="back" aria-label="关闭提示" onClick={()=>setError('')}>×</button></div>}
  {gate&&<PassScreen key={gate.ticket} gate={gate} busy={busy} onReveal={()=>send({type:'reveal',ticket:gate.ticket})}/>}
  {room?.status==='drafting'&&room.draft&&<DraftBoard draft={room.draft} seat={room.seat} members={room.members} serverTime={room.serverTime} busy={busy} send={submit}/>}
  {room?.game&&art&&<LocalArt.Provider value={art}>
   <MatchEffects room={room} dealMatchId={deal} enabled={animations}/>
   <OnlineBoard key={room.seat} snapshot={room} send={submit} busy={busy} onRematch={reset} animations={animations} onToggleAnimations={()=>setAnimations(a=>!a)}/>
  </LocalArt.Provider>}
  {panel==='pass'&&room?.game&&<Dialog title="把屏幕交给谁？" onClose={()=>setPanel(null)}>
   <div className="local-pass">{room.members.map((m,i)=>m&&<button key={i} disabled={busy} className={i===(room.game?.choice?.actor??room.game?.active)?'primary':'ml-secondary'} onClick={()=>send({type:'pass',seat:i})}>S{i+1} · {m.name}</button>)}</div>
  </Dialog>}
  {(navigation.confirming||panel==='reset'||panel==='exit')&&<Dialog title="结束当前对局？" onClose={()=>{navigation.cancel();setPanel(null);}}>
   <p>离开后，这局不能恢复。</p>
   <button className="primary" onClick={()=>{navigation.cancel();setPanel(null);}}>继续玩</button>
   <button className="ml-leave" disabled={busy} onClick={()=>navigation.confirming?navigation.leave():panel==='exit'?onExit?.():reset()}>结束对局</button>
  </Dialog>}
 </div>;
}
