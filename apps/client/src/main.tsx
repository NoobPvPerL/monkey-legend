import {AudioRoot,AudioToggle,useTableSound} from './AudioControls';
import {playerError} from './player-error-copy';
import {GodLobby} from './P4Gods';
import {useNavigationGuard} from './use-navigation-guard';
import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {io} from 'socket.io-client';
import type {Socket} from 'socket.io-client';
import {PLAYER_COUNTS,type Attachment,type Credential,type Intent,type OnlineCommand,type PlayerCount,type RoomReply,type RoomSnapshot} from '../../../packages/online/src/protocol';
import {lobbyCanStart,lobbyStartReason,roomPlayerCount} from './room-size';
import OnlineBoard from './OnlineBoard';
import DraftBoard from './DraftBoard';
import type {DraftPickIntent} from '../../../packages/online/src/draft-protocol';
import SpectatorBoard from './SpectatorBoard';
import RoomChat from './RoomChat';
import MatchEffects from './MatchEffects';
import Dialog from './Dialog';
import {commandError,prepareGameCommand,prepareDraftCommand} from './interaction-guards';
import './style.css';
import './online.css';
import './tabletop/entry.css';
import './p4-gods.css';
import './tabletop/controls.css';
import CampusBoard from './tabletop/entryArt';
import {CURRENT_RULE_VERSION} from '../../../packages/online/src/version';
import {runtimeForVersion} from '../../../packages/game-data/src/index';
const currentCatalog=runtimeForVersion(CURRENT_RULE_VERSION);
const LocalTable=lazy(()=>import('./LocalTable'));
const key='monkey-legend-p2-credentials',intakeKey='monkey-legend-p2-intake';
interface Saved extends Credential {code:string}
function saved():Saved[]{try{return JSON.parse(localStorage.getItem(key)??'[]');}catch{return [];}}
function store(c:Saved){localStorage.setItem(key,JSON.stringify([...saved().filter(x=>x.roomId!==c.roomId||x.name.toLowerCase()!==c.name.toLowerCase()),c]));}
function forget(c:Credential){localStorage.setItem(key,JSON.stringify(saved().filter(x=>x.roomId!==c.roomId||x.name.toLowerCase()!==c.name.toLowerCase())));}
const freshToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
function LobbySeats({room}:{room:RoomSnapshot}){
 return <div className="lobby-members">{room.members.map((m,i)=>{
  const ready=m?.ready&&m.online;
  return <article className={`player${m?'':' vacant'}${ready?' ready':''}`} key={i}>
   <span className={`entry-pawn seat-${i}`} role="img" aria-label={`S${i+1}`}/>
   <div>
    <h3>{m?.name??'等待加入'}{m&&room.seat===i&&<small> · 你</small>}</h3>
    {m&&<p>{m.id===room.host&&<b>房主 · </b>}{!m.online?'离线 · 留座 2 分钟':ready?'✓ 已准备':'未准备'}</p>}
   </div>
  </article>;
 })}</div>;
}

function App(){
 const [name,setName]=useState(''),[confirmed,setConfirmed]=useState(false),[code,setCode]=useState(''),[local,setLocal]=useState(false),[attachment,setAttachment]=useState<Attachment|null>(null),[room,setRoom]=useState<RoomSnapshot|null>(null),[error,setError]=useState(''),[connected,setConnected]=useState(false),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[revoked,setRevoked]=useState(false),[records,setRecords]=useState<Saved[]>(saved);
 useTableSound(local?null:room,!local&&connected&&!revoked);
 const [createPlayerCount,setCreatePlayerCount]=useState<PlayerCount>(4);
 const [supportsSmallFfa,setSupportsSmallFfa]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  fetch('/health',{signal:controller.signal,cache:'no-store'})
   .then(response=>response.ok?response.json():null)
   .then(health=>{if(!controller.signal.aborted&&health?.friendsSmallFfa===true)setSupportsSmallFfa(true);})
   .catch(()=>{}); // Older servers and static previews keep their original four-player entry.
  return ()=>controller.abort();
 },[]);
 const [showLobby,setShowLobby]=useState(false),[showSpectators,setShowSpectators]=useState(false),[animations,setAnimations]=useState(true),[dealMatchId,setDealMatchId]=useState<string|null>(null);
 useEffect(()=>setShowLobby(false),[room?.roomId,room?.matchId]);
 const socket=useRef<Socket|null>(null),credential=useRef<Credential|null>(null),pending=useRef<OnlineCommand|null>(null),sending=useRef(false),snapshot=useRef<RoomSnapshot|null>(null),pendingKey=useRef('');
 const navigation=useNavigationGuard(Boolean(room&&(room.status==='playing'||room.status==='drafting')));
 const acceptedAt=useRef(performance.now());
 const accept=(s:RoomSnapshot)=>{const old=snapshot.current;if(old?.roomId===s.roomId&&(s.epoch<old.epoch||s.roomRevision<old.roomRevision||s.serverTime<old.serverTime))return;if(old?.roomId===s.roomId&&s.matchId&&old.matchId!==s.matchId)setDealMatchId(s.matchId);snapshot.current=s;acceptedAt.current=performance.now();setRoom(s);};
 const clearPending=()=>{pending.current=null;if(pendingKey.current)sessionStorage.removeItem(pendingKey.current);setBusy(false);setUncertain(false);};
 const leaveScreen=()=>{socket.current?.disconnect();socket.current=null;credential.current=null;snapshot.current=null;pending.current=null;pendingKey.current='';sending.current=false;setAttachment(null);setRoom(null);setConnected(false);setRevoked(false);setBusy(false);setUncertain(false);setRecords(saved());};
 const flush=()=>{
  const command=pending.current,transport=socket.current;if(!command||!transport?.connected||sending.current)return;
  sending.current=true;setBusy(true);setUncertain(false);
  transport.timeout(25000).emit('command',command,(failure:Error|null,reply:RoomReply)=>{
   if(transport!==socket.current||pending.current?.requestId!==command.requestId)return;
   sending.current=false;
   if(failure||!reply||/尚未确认/.test(reply.error??'')){setUncertain(true);setError('上一步还没确认，请点「重试原操作」。');return;}
   clearPending();if(reply.snapshot)accept(reply.snapshot);
   if(reply.left&&reply.ok){if(credential.current)forget(credential.current);leaveScreen();setError('已离开房间');return;}
   setError(commandError(command,reply));
  });
 };
 useEffect(()=>{
  if(!attachment)return;
  const transport=io({autoConnect:false,transports:['polling','websocket'],upgrade:true,reconnection:true,reconnectionDelay:1000,reconnectionDelayMax:5000});socket.current=transport;
  let dead=false,attaching=false;
  const attach=()=>{
   if(dead||attaching)return;attaching=true;
   const input:Attachment=credential.current?{op:credential.current.kind==='spectator'?'watch-resume':'resume',name:credential.current.name,token:credential.current.token,roomId:credential.current.roomId}:attachment;
   transport.timeout(45000).emit('attach',input,(failure:Error|null,reply:RoomReply)=>{
    attaching=false;if(dead)return;
    if(failure||!reply||/尚未确认/.test(reply.error??'')){setError('进房超时，正在重试…');transport.disconnect().connect();return;}
    if(!reply.ok||!reply.snapshot){setError(reply.error??'入房失败');transport.disconnect();setConnected(false);return;}
    try{
     const s=reply.snapshot,c={name:attachment.name,token:attachment.token,roomId:s.roomId,kind:s.role==='spectator'?'spectator' as const:'player' as const};
     credential.current=c;store({...c,code:s.code});sessionStorage.removeItem(intakeKey);
     pendingKey.current=`monkey-legend-p2-pending:${s.roomId}:${s.memberId}`;
     const raw=sessionStorage.getItem(pendingKey.current);pending.current=raw?JSON.parse(raw):null;
     accept(s);setConnected(true);setError('');setBusy(Boolean(pending.current));if(pending.current)flush();
    }catch{setError('请允许本站保存数据，再重新连接。');transport.disconnect();}
   });
  };
  transport.on('connect',()=>{attaching=false;attach();});
  transport.on('disconnect',()=>{setConnected(false);sending.current=false;attaching=false;});
  const timerNote=()=>snapshot.current?.status==='playing'||snapshot.current?.status==='drafting'?'倒计时继续。':'';
  transport.on('connect_error',()=>setError('正在重连。'+timerNote()));
  transport.on('snapshot',(s:RoomSnapshot)=>{if(!dead)accept(s);});
  transport.on('availability',()=>setError('服务器暂时不可用。'+timerNote()));
  transport.on('revoked',({error:message}:{error:string})=>{setRevoked(true);setConnected(false);setError(message);transport.disconnect();});
  transport.connect();return()=>{dead=true;transport.removeAllListeners();transport.disconnect();if(socket.current===transport)socket.current=null;};
 },[attachment]);
 const send=(command:OnlineCommand)=>{if(pending.current||!connected||revoked)return;try{sessionStorage.setItem(pendingKey.current,JSON.stringify(command));pending.current=command;setBusy(true);flush();}catch{setError('这一步没能发出去。请允许本站保存数据后重试。');}};
 const lobby=(op:'ready'|'mode'|'start'|'leave'|'configure-gods',extra:Record<string,unknown>={})=>{if(!room)return;send({op,requestId:crypto.randomUUID(),roomRevision:room.roomRevision,...extra} as OnlineCommand);};
 const game=(intent:Intent)=>{const latest=snapshot.current;if(!room||!latest)return;const prepared=prepareGameCommand(room,latest,intent,crypto.randomUUID(),latest.serverTime+performance.now()-acceptedAt.current);if(prepared.command)send(prepared.command);else setError(prepared.error??'对局有变化，请看一下再试。');};
 const draft=(intent:DraftPickIntent)=>{const latest=snapshot.current;if(!room||!latest)return;const prepared=prepareDraftCommand(room,latest,intent,crypto.randomUUID(),latest.serverTime+performance.now()-acceptedAt.current);if(prepared.command)send(prepared.command);else setError(prepared.error??'请先看看现在轮到谁选了。');};
 const enter=(op:'create'|'join'|'watch')=>{
  if(op!=='create'&&!/^\d{4}$/.test(code)){setError('房间码是 4 位数字，请检查一下。');return;}
  try{const identity={name:name.trim(),token:freshToken(),requestId:crypto.randomUUID()};const input:Attachment=op==='create'?{op,...identity,...(supportsSmallFfa&&createPlayerCount<4?{playerCount:createPlayerCount}:{})}:{op,...identity,code};sessionStorage.setItem(intakeKey,JSON.stringify(input));credential.current=null;setRoom(null);setAttachment(input);setError('');}catch{setError('浏览器没能记住房间信息。请允许本站保存数据后重试。');}
 };
 const resume=(c:Saved)=>{credential.current=null;setAttachment({op:c.kind==='spectator'?'watch-resume':'resume',name:name.trim(),token:c.token,roomId:c.roomId});setError('');};
 const errorPanel=error&&<div className="error" role="alert">{playerError(error)}<button type="button" aria-label="关闭提示" onClick={()=>setError('')}>×</button></div>;
 if(local)return <Suspense fallback={<p>载入离线试玩…</p>}><LocalTable onExit={()=>setLocal(false)}/></Suspense>;
 if(!room)return <main className={`online-entry entry-welcome ${confirmed?'entry-gateway':''}`}>
  <div className="entry-spread">
   <CampusBoard/>
   <section className="entry-paper" aria-labelledby="entry-title">
    <svg className="entry-grain" aria-hidden="true"><rect width="100%" height="100%" filter="url(#entry-grain)"/></svg>
    <p className="entry-kicker"><svg viewBox="0 0 24 26" aria-hidden="true"><path d="M12 1 22 4v10q0 6-10 11Q2 20 2 14V4z" fill="#245642"/><path d="M12 5.2l2 4.3 4.7.5-3.5 3.3.9 4.6-4.1-2.2-4.1 2.2.9-4.6L5.3 10l4.7-.5Z" fill="#ffda81"/></svg>高唐之战<small>{confirmed?'好友联机':'玩家登记'}</small></p>
    <h1 id="entry-title">应猴传说</h1>
    {!confirmed?<form onSubmit={e=>{e.preventDefault();const n=name.trim();if(!n||n.length>24||/[\x00-\x1f\x7f]/.test(n)){setError('玩家名要有 1 到 24 个可见字符。');return;}setName(n);setConfirmed(true);setError('');}}>
     <label className="online-label">本次玩家名
      <input autoFocus maxLength={24} value={name} onChange={e=>{setName(e.target.value);if(error)setError('');}}
       onKeyDown={e=>{if(e.key==='Enter'&&(e.nativeEvent.isComposing||e.nativeEvent.keyCode===229))e.preventDefault();}}
       autoComplete="nickname" placeholder={records.length?'输入玩家名，续局请用原名':'请输入玩家名'} aria-invalid={Boolean(error)}/>
     </label>
     {errorPanel}
     <button className="primary" type="submit">确认玩家名 →</button>
    </form>:<>
     <div className="entry-identity"><span>玩家：{name}</span><button className="entry-link" disabled={Boolean(attachment)} onClick={()=>{setConfirmed(false);setError('');}}>修改</button></div>
     {supportsSmallFfa&&<fieldset className="entry-player-count" disabled={Boolean(attachment)}>
      <legend>建房人数</legend>
      <div>{PLAYER_COUNTS.map(count=><label key={count}>
       <input type="radio" name="create-player-count" value={count} checked={createPlayerCount===count} onChange={()=>setCreatePlayerCount(count)}/>
       {count} 人
      </label>)}</div>
      {createPlayerCount<4&&<p role="status">仅各自为战。双人同盟和神牌混选需 4 人。</p>}
     </fieldset>}
     <button className="primary" disabled={Boolean(attachment)} onClick={()=>enter('create')}>创建房间</button>
     <form className="entry-join-form" onSubmit={e=>{e.preventDefault();if(!attachment)enter('join');}}>
      <label className="online-label">4位房间码
       <input disabled={Boolean(attachment)} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={code} placeholder="输入好友的房间码" onChange={e=>setCode(e.target.value.replace(/[^0-9]/g,''))}/>
      </label>
      <div className="entry-join">
       <button disabled={Boolean(attachment)||code.length!==4} type="submit">加入房间 →</button>
       <button type="button" disabled={Boolean(attachment)||code.length!==4} onClick={()=>enter('watch')}>观战 · 可看全部手牌</button>
      </div>
     </form>
     {errorPanel}
     <div className="entry-resume">
      {records.filter(c=>c.name.toLowerCase()===name.toLowerCase()).map(c=><button className="restore-room" disabled={Boolean(attachment)} key={c.roomId} onClick={()=>resume(c)}>恢复{c.kind==='spectator'?'观战':'房间'} {c.code}</button>)}
      {(()=>{try{const p=JSON.parse(sessionStorage.getItem(intakeKey)??'null') as Attachment|null;return p&&p.name.toLowerCase()===name.toLowerCase()&&!attachment?<button onClick={()=>setAttachment(p)}>重试上次进房</button>:null;}catch{return null;}})()}
      {attachment&&<>{!error&&<p role="status">正在进房…</p>}{/已满|对局进行中/.test(error)&&<button onClick={()=>{leaveScreen();enter('watch');}}>改为观战 · 可看全部手牌</button>}<button onClick={()=>{setError('');setAttachment({...attachment});}}>重新进房</button><button data-sfx="back" onClick={leaveScreen}>返回入口</button></>}
     </div>
    </>}
    <footer className="ml-entry-tools">
     <AudioToggle/>
     <button className="entry-link ml-secondary" disabled={Boolean(attachment)} onClick={()=>setLocal(true)}>离线试玩</button>
     <details className="ml-about">
      <summary>关于游戏</summary>
      <p>规则 {CURRENT_RULE_VERSION}<br/>{currentCatalog.characterIds.length} 名角色 · {Object.keys(currentCatalog.cards).length} 种牌，共 {currentCatalog.allCards.length} 张</p>
     </details>
    </footer>
   </section>
  </div>
 </main>;
 const watching=room.role==='spectator';
 const host=!watching&&room.host===room.memberId,pre=room.status==='lobby'||room.status==='finished',disabled=busy||!connected||revoked;
 const playerCount=roomPlayerCount(room),fourPlayers=playerCount===4;
 const gods=<GodLobby room={room} disabled={disabled} configure={enabled=>lobby('configure-gods',{enabled})}/>;
 const readyCount=room.members.filter(m=>m?.ready&&m.online).length;
 const startReason=pre&&host&&!disabled?lobbyStartReason(room):null;
 const readiness=<span role="status" className="entry-ready">{readyCount} / {playerCount} 已准备</span>;
 const lobbyVisible=pre&&(!room.game||(!watching&&showLobby));
 return <div data-player-count={playerCount} className={`table-app online-app${lobbyVisible||room.status==='drafting'?' entry-room':''}`}>{navigation.confirming&&<Dialog title="离开当前对局？" onClose={navigation.cancel}><p>离开后仍会计时。用这个浏览器和原玩家名可续局。</p><button className="primary" onClick={navigation.cancel}>留在对局</button><button onClick={navigation.leave}>离开此页面</button></Dialog>}<header className="topbar"><div className="wordmark">应猴传说</div><span className="local-badge">房间 {room.code}</span><span className="online-identity" title={name}>{name} · {room.role==='spectator'?'观众':`S${room.seat+1}`}</span><span className="top-spacer"/><AudioToggle/><RoomChat transport={socket.current} room={room} connected={connected&&!revoked}/><button className="spectator-count ml-utility" aria-haspopup="dialog" onClick={()=>setShowSpectators(true)}>观众 {room.spectators?.length??0}</button><span className={`connection-status ml-status ${connected&&!revoked?'connected':''}`} role="status">{revoked?'连接失效':connected?'已连接':'重连中'}</span><button className="ml-utility" data-sfx="back" onClick={leaveScreen}>返回入口</button></header>
  <div className="online-notices">{errorPanel}{uncertain&&<button disabled={!connected||sending.current||revoked} onClick={flush}>重试原操作</button>}</div>
  {room.game&&<MatchEffects room={room} dealMatchId={dealMatchId} enabled={animations}/>}
  {room.status==='drafting'&&room.draft&&<DraftBoard draft={room.draft} seat={watching?null:room.seat} members={room.members} serverTime={room.serverTime} busy={disabled} send={draft}/>}
  {room.role==='spectator'?room.game?<SpectatorBoard snapshot={room} animations={animations} onToggleAnimations={()=>setAnimations(!animations)} busy={disabled} onLeave={()=>send({op:'watch-leave',requestId:crypto.randomUUID()})}/>:room.status==='drafting'?null:<section className="room-lobby entry-watch"><h2>观战席 · <strong className="room-code">{room.code}</strong>{readiness}</h2>
   <LobbySeats room={room}/>
   {gods}
   <div className="lobby-actions"><span>{room.mode==='team'?'双人同盟 · 随机2对2':'各自为战'}</span><button className="ml-leave" disabled={disabled} onClick={()=>send({op:'watch-leave',requestId:crypto.randomUUID()})}>离开观战</button></div></section>:room.game&&!(pre&&showLobby)&&<OnlineBoard snapshot={room} send={game} busy={disabled} onRematch={()=>setShowLobby(true)} animations={animations} onToggleAnimations={()=>setAnimations(!animations)}/>}
  {showSpectators&&<Dialog title="观战席" onClose={()=>setShowSpectators(false)}><p>观众可查看所有人的手牌。</p>{room.spectators?.length?room.spectators.map(viewer=><p key={viewer.id}>{viewer.name} · {viewer.online?'在线':'离线暂留'}</p>):<p>暂无观众</p>}</Dialog>}
  {room.role!=='spectator'&&pre&&(!room.game||showLobby)&&<section className="room-lobby"><h2>{room.status==='finished'?'再来一局':'好友房'} <strong className="room-code">{room.code}</strong>{readiness}</h2>
   <LobbySeats room={room}/>
   {gods}
   <div className="lobby-actions">
    {fourPlayers?<label>游戏模式 <select value={room.mode} disabled={!host||disabled} onChange={e=>lobby('mode',{mode:e.target.value})}>
     <option value="ffa">各自为战</option><option value="team">双人同盟 · 随机2对2</option>
    </select></label>:<span className="ml-lobby-mode">各自为战</span>}
    {startReason&&<small id="start-reason" role="status" className="ml-start-reason">{startReason}</small>}
    <button className="primary" data-sfx={room.members[room.seat]?.ready?'back':'ready'} disabled={disabled} onClick={()=>lobby('ready',{ready:!room.members[room.seat]?.ready})}>{room.members[room.seat]?.ready?'取消准备':'准备'}</button>
    {host&&<button className="primary" aria-describedby={startReason?'start-reason':undefined} disabled={disabled||!lobbyCanStart(room)} onClick={()=>lobby('start')}>开始对局</button>}
    {room.game&&<button className="ml-secondary" onClick={()=>setShowLobby(false)}>查看上局结算</button>}
    <button className="ml-leave" disabled={disabled} onClick={()=>lobby('leave')}>离开房间</button>
   </div>
  </section>}
 </div>;
}
createRoot(document.getElementById('root')!).render(<AudioRoot><App/></AudioRoot>);
