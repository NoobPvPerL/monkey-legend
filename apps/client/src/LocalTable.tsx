import {playerError} from './player-error-copy';
import React,{useEffect,useRef,useState} from 'react';

import {hasP4G1Rules,CARDS,CHARACTERS,CELLS,definitionId,safeCells} from '../../../packages/game-data/src/index';
import {budget,createGame,dispatch,legalTargets,legalSteps} from '../../../packages/game-core/src/index';
import {replay,tabletopCommand,tabletopSetup} from '../../../packages/game-core/src/replay';
import type {ReplayFile} from '../../../packages/game-core/src/replay';
import type {Command,GameState,Mode,Setup} from '../../../packages/game-core/src/types';
import './style.css';
import CampusBoard from './tabletop/entryArt';
import {cArt} from './tabletop/cBattleArt';
import './tabletop/c-battle-local.css';
const seatColors=["#216cab","#bc4334","#197756","#784d84"];
const campusHouses=new Set(["教学楼","食堂","办公室","尚德荟"]);
// The same-screen table runs web-v0.1.1. P4 changed both ranges and effects.
const localCards:Record<string,[string,string]>={
 'basic-001':['挡下攻击','受到攻击时打出。这张攻击牌对你的所有效果都取消，其他目标不受影响。'],
 'basic-002':['反击头锤','只在被头锤攻击时打出。挡下头锤，再从对方手里吸走最多 2 AP。对方原本就没 AP 时，改为对他造成 1 点伤害。'],
 'basic-003':['全图扣 1 AP','选地图上一个敌人，扣他 1 AP。如果他没有 AP，改为造成 1 点普通伤害。'],
 'basic-004':['全图扣 2 AP','选地图上一个敌人，扣他 2 AP。每少扣 1 AP，就对他造成 1 点普通伤害。'],
 'basic-005':['全图打 1～2 人','选地图上 1 到 2 个敌人，各扣 3 AP。谁的 AP 不够，每少扣 1 AP，就对他造成 1 点普通伤害。只选一人也算群体攻击。'],
 'basic-006':['同区吸血','选同一区域的一个敌人。掷出 4 到 6 点，造成 1 点伤害。他实际掉了多少血，你就回多少血。'],
 'basic-008':['同区或邻区','选同一区域或相邻区域的一个敌人，吸走他最多 2 AP。如果他原本就没有 AP，改为造成 1 点伤害。'],
 'basic-009':['同区或邻区','选同一区域或相邻区域的一个敌人。掷出 4 到 6 点，造成 1 点伤害。'],
 'basic-039':['回 1 点血','给自己回 1 点血。'],
 'basic-045':['回血加盾','给自己回 1 点血，再获得 1 点护盾。护盾最多 2 点。'],
 'basic-046':['回 2 点血','给自己回 2 点血。'],
 'basic-047':['回血摸牌','给自己回 1 点血，再摸 2 张牌。'],
};
const localRoles:Record<string,string>={
 'character-004':'敌人打单体攻击时，只要能选你，就必须选你。敌人攻击你，让你掉血但没淘汰你，就可以摸 1 张牌，每个敌人每轮限一次。你受伤后还活着，也可以花 1 AP，自己和还在场的队友各摸 1 张牌，每轮限一次。',
 'character-027':'你的回合开始和结束时，都可以多摸 1 张牌。手里正好剩 1 张牌时，群体攻击不能选你。吃食物不能回血，但仍能获得其他效果。',
 'character-031':'轮到你时，AP 不足 6 就补到 6。受伤后还活着，且至少有 2 AP，就可以掷骰，每轮限一次。掷出 4 到 6 点，可以花 2 AP 回 1 点血。没成功不扣 AP。',
 'character-037':'受伤后还活着，就可以免费传送到 3 格内没人站的陆地。横竖合起来数，不算斜线。每轮一次，放弃不占次数。',
};
const localCardText=(id:keyof typeof CARDS,version:string)=>version==='web-v0.1.1'?localCards[id]?.[1]??CARDS[id].text:CARDS[id].text;
const labels:Record<string,string>={
 'draw-start':'回合开始，可以多摸 1 张牌',
 'draw-end':'回合结束，可以多摸 1 张牌',
 'response':'点一张能用的牌挡下攻击，或选「不响应」',
 'lemon-reward':'你让 lemon 掉了血，可以摸 1 张牌',
 'lemon-support':'花 1 AP，让自己和在场的队友各摸 1 张牌',
 'runner-roll':'掷骰试试，掷出 4 到 6 点就能花 2 AP 回 1 点血',
 'runner-pay':'掷骰成功，可以花 2 AP 回 1 点血',
 'teleport':'点一块 3 格内没人站的陆地，免费传送过去',
 'discard':'手牌太多，请选出要弃掉的牌',
};
// Translate the original table's log only when rendering; replay data stays intact.
const logChoices:Record<string,string>={
 'draw-start':'回合开始多摸 1 张牌','draw-end':'回合结束多摸 1 张牌',
 response:'回应攻击','lemon-reward':'攻击 lemon 后摸牌','lemon-support':'lemon 支援',
 'runner-roll':'跑者掷骰回血','runner-pay':'跑者花 2 AP 回血',teleport:'土豆传送',discard:'弃掉多余的牌',
};
function localEvent(text:string,version:string){
 if(version!=='web-v0.1.1')return text;
 return text.replace(/(等待选择|选择超时)：([a-z-]+)$/,(original,status,kind)=>
   Object.hasOwn(logChoices,kind)?status+'：'+logChoices[kind]:original)
  .replace('60秒行动预算用完','60 秒到了，行动结束')
  .replace('抽牌堆空：将弃牌重洗（结算区保留）','牌堆空了，洗好弃牌后继续摸牌。正在用的牌不洗进去。')
  .replace(/ 淘汰（批次\d+）$/,' 已淘汰');
}
function localError(error:unknown){
 if(error instanceof SyntaxError)return '文件读不出来，请选本地试玩导出的 JSON 文件。';
 const message=error instanceof Error?error.message:String(error);
 if(message==='随机种子必须为uint32')return '开局编号要填 0 到 4294967295 之间的整数。';
 if(message==='复现文件格式无效或过大')return '文件格式不对或记录太长，请检查是否选对了复现文件。';
 if(message==='复现时钟必须单调')return '文件里的操作时间对不上，请重新导出。';
 const step=message.match(/^(第\d+步：)(.+)$/);
 return step?step[1]+playerError(step[2]):message;
}
const seatName=(s:GameState,i:number)=>`S${i+1} · ${CHARACTERS[s.players[i].character].name}`;
const seconds=(ms:number)=>Math.ceil(ms/1000);
export default function LocalTable(){
 const [game,setGame]=useState<GameState|null>(null),[mode,setMode]=useState<Mode>('ffa'),[seed,setSeed]=useState('20261015');
 const [viewer,setViewer]=useState<number|null>(null),[selected,setSelected]=useState<string|null>(null),[targets,setTargets]=useState<number[]>([]),[discard,setDiscard]=useState<string[]>([]),[error,setError]=useState('');
 const [now,setNow]=useState(0),[assets,setAssets]=useState<Record<string,string>>({}),[tab,setTab]=useState<'log'|'help'|'lab'|'map'|'cards'|'targets'>('log'),[reference,setReference]=useState<string|null>(null),[lab,setLab]=useState(false),[pending,setPending]=useState<'home'|'scenario'|null>(null);
 const recording=useRef<ReplayFile|null>(null),current=useRef<GameState|null>(null),epoch=useRef(performance.now()),commandSerial=useRef(0);const fileInput=useRef<HTMLInputElement>(null);
 current.current=game;
 useEffect(()=>{fetch('/references/index.json').then(r=>r.json()).then(setAssets).catch(()=>{});},[]);
 const time=()=>Math.max(0,performance.now()-epoch.current);
 const send=(input:Record<string,unknown>,at=time())=>{
  const s=current.current;if(!s)return;let id:string;do{id=`local-${++commandSerial.current}`;}while(s.seen.includes(id));const command={id,revision:s.revision,actor:s.choice?.actor??s.active,...input} as Command;
  const result=dispatch(s,command,at);
  if(!result.ok){setError(result.error??'这一步没成功，请再试一次。');return;}
  if(result.state===s)return;
  recording.current?.commands.push({command,at});current.current=result.state;setGame(result.state);setNow(at);setError('');setSelected(null);setTargets([]);setDiscard([]);
 };
 useEffect(()=>{const timer=window.setInterval(()=>{const s=current.current;if(!s||s.result)return;const t=time();setNow(t);const due=s.choice?t>=s.choice.deadline:budget(s,t)===0;if(due)send({type:'tick'},t);},150);return()=>clearInterval(timer);},[]);
 const begin=(scripted=false)=>{
  try{const setup:Setup=scripted?tabletopSetup(mode):{mode,seed:Number(seed),seats:[0,1,2,3]};epoch.current=performance.now();const s=createGame(setup,0);recording.current={format:'monkey-legend-replay-v1',setup,commands:[]};setGame(s);current.current=s;setViewer(null);setSelected(null);setTargets([]);setDiscard([]);setError('');setNow(0);setLab(scripted);}catch(e){setError(localError(e));}
 };
 const exportReplay=()=>{if(!recording.current)return;const blob=new Blob([JSON.stringify(recording.current,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='monkey-legend-replay.json';a.click();URL.revokeObjectURL(url);};
 const importReplay=async(file:File)=>{try{if(file.size>5_000_000)throw Error('复现文件太大了，请选一个不超过 5 MB 的文件。');const input=JSON.parse(await file.text()) as ReplayFile;if(hasP4G1Rules(input?.setup?.ruleVersion))throw Error('神牌局需要联机房间，不支持导入本地测试桌。');const s=replay(input);const at=input.commands.at(-1)?.at??0;epoch.current=performance.now()-at;recording.current=input;current.current=s;setGame(s);setNow(at);setViewer(null);setSelected(null);setTargets([]);setDiscard([]);setError('');setLab(false);}catch(e){setError(`载入失败：${localError(e)}`);}};
 const requested=game?(game.choice?.actor??game.active):0;
 useEffect(()=>{if(game&&viewer!==null&&viewer!==requested)setViewer(null);},[requested,game?.revision]);
 const panelRef=useRef<HTMLDialogElement>(null),[focusCell,setFocusCell]=useState<string|null>(null);
 const showPanel=(kind:typeof tab,cell:string|null=null)=>{setFocusCell(cell);setTab(kind);const panel=panelRef.current;if(panel&&!panel.open)panel.showModal();};
 useEffect(()=>{if(viewer!==requested){panelRef.current?.close();setReference(null);setPending(null);}},[viewer,requested]);
 const errorPanel=error?<div className="error" role="alert">{playerError(error)}<button onClick={()=>setError('')} aria-label="关闭提示">×</button></div>:null;
 if(!game)return <main className="online-entry entry-welcome entry-gateway local-setup">
  <div className="entry-spread">
   <CampusBoard local/>
   <section className="entry-paper" aria-labelledby="entry-title">
    <svg className="entry-grain" aria-hidden="true"><rect width="100%" height="100%" filter="url(#entry-grain)"/></svg>
    <p className="entry-kicker">应猴传说<small>四人同屏试玩 · P1</small></p>
    <h1 id="entry-title">高唐之战</h1>
    <p className="local-intro">四人共用一台设备。轮到下一位时，先交接屏幕，再查看手牌。</p>
    <div className="mode-picker" role="group" aria-label="对局模式">
     <button aria-pressed={mode==='ffa'} className={mode==='ffa'?'chosen':''} onClick={()=>setMode('ffa')}>各自为战<small>四人 · 个人胜负</small></button>
     <button aria-pressed={mode==='team'} className={mode==='team'?'chosen':''} onClick={()=>setMode('team')}>双人同盟<small>四人 · 随机2对2</small></button>
    </div>
    <label className="online-label seed-label">开局编号（同一模式下用相同编号，可重现开局）<input value={seed} onChange={e=>setSeed(e.target.value)} inputMode="numeric"/></label>
    <button className="primary start" onClick={()=>begin()}>开启本地对局 <span>↗</span></button>
    <button className="entry-link" onClick={()=>fileInput.current?.click()}>载入复现文件</button>
    <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void importReplay(file);}}/>
    {errorPanel}
    <footer>web-v0.1.1 · 四人轮流操作 · 换人时自动隐藏手牌</footer>
   </section>
  </div>
 </main>;
 const me=game.players[requested],choice=game.choice,canSee=viewer===requested&&!game.result;
 const def=selected?CARDS[definitionId(selected)]:null;const legal=selected?legalTargets(game,requested,selected):[];
 const selectCard=(card:string)=>{if(choice?.kind==='discard'){setDiscard(previous=>previous.includes(card)?previous.filter(c=>c!==card):[...previous,card]);return;}setSelected(previous=>previous===card?null:card);setTargets([]);setError('');};
 const toggleTarget=(actor:number)=>{if(!def||!legal.includes(actor))return;setTargets(prev=>prev.includes(actor)?prev.filter(i=>i!==actor):[...prev,actor].slice(-(def.group?2:1)));};
 const cardImage=(id:string)=>assets[id]?<img src={assets[id]} alt={`${id}原始牌面参考`} loading="lazy"/>:null;
 const steps=legalSteps(game);
 return <div className="c-table">
 <header className="c-header" inert={!game.result&&!canSee}><nav><h1>应猴传说</h1><span className="c-brand"><span className="wide">高唐之战　 /　 </span>本地试玩</span><button onClick={()=>showPanel('log')}>日志</button><button onClick={()=>showPanel('help')}>规则</button><button onClick={()=>setPending('home')}>重开</button></nav></header>
 <div className="c-shell" inert={!game.result&&!canSee}>
 <div className="row"><h2>{game.result?'对局结束':choice?'等待确认':game.phase==='moving'?'选择移动路线':'轮到你行动'}</h2><span>第 {game.round} / 12 轮</span>{!game.result&&<><small className={(choice?choice.deadline-now:budget(game,now))<10000?'c-urgent':undefined}>{seconds(choice?Math.max(0,choice.deadline-now):budget(game,now))} 秒</small><b>{me.shield>0&&<small>盾 {me.shield}　</small>}{me.ap} AP</b></>}</div>
 <div id="people" aria-label="四名玩家">{game.players.map(p=><article key={p.seat} className={'person'+(p.seat===requested?' c-current':'')+(p.hp<=0?' c-out':'')+(targets.includes(p.seat)?' c-target-person':'')} style={{'--seat-color':seatColors[p.seat]} as React.CSSProperties}>
 <img src={cArt['p'+p.seat]} alt="" draggable={false}/>
 <button className="c-player-name" onClick={()=>setReference(p.character)} aria-label={CHARACTERS[p.character].name+'，角色详情'}>{CHARACTERS[p.character].name}{p.seat===requested&&<em className="wide"> · 你</em>}{game.mode==='team'&&<small> · {p.team}队</small>}</button>
 <div className="c-player-stats"><span className="bars" aria-hidden="true">{Array.from({length:p.maxHp},(_,i)=><i key={i} style={{background:i<p.hp?'var(--seat-color)':undefined}}/>)}</span><span>{p.hp}/{p.maxHp}</span><span>{p.ap} AP</span>{p.shield>0&&<span>盾 {p.shield}</span>}</div>
 {canSee&&legal.includes(p.seat)&&<button className="c-seat-target" aria-pressed={targets.includes(p.seat)} onClick={()=>toggleTarget(p.seat)}>{targets.includes(p.seat)?'取消目标':'选为目标'}</button>}
 </article>)}</div>
 <div className="layout">
 <section aria-label="校园战场">
 <div className="line"><h3>校园战场</h3><span>安全区 {game.safe.length}/32{game.bomb&&` · 轰炸 ${game.bomb}`}</span><button onClick={()=>showPanel('map')}>地图详情</button></div>
 <div id="map" role="grid" aria-label="32格校园棋盘">{CELLS.map(cell=>{
  const occupants=game.players.filter(p=>p.hp>0&&p.cell===cell.id), isSafe=game.safe.includes(cell.id),bombed=game.bomb===cell.region;
  const canTeleport=choice?.kind==='teleport'&&choice.cells?.includes(cell.id),canStep=steps.includes(cell.id);
  const candidates=occupants.filter(p=>legal.includes(p.seat)), actorHere=occupants.some(p=>p.seat===requested);
  const boost=canSee&&actorHere&&((def?.type==='food'&&!choice)||choice?.kind==='runner-pay');
  const impacted=game.attack?.targets??[];
  const damage=canSee&&occupants.some(p=>targets.includes(p.seat)||impacted.includes(p.seat));
  const possible=canSee&&(canTeleport||canStep||candidates.length>0);
  const classes=['tile',cell.terrain==='water'?'sea':campusHouses.has(cell.region)?'house':'',!isSafe?'danger':'',bombed?'bombed':'',actorHere?'self':'',boost?'target benefit':damage?'target':possible?'possible':''].filter(Boolean).join(' ');
  return <button role="gridcell" key={cell.id} data-cell={cell.id} className={classes} aria-label={cell.region+' '+cell.id+(cell.terrain==='water'?' 水域':' 陆地')+(isSafe?'':' 毒区')+(bombed?' 轰炸区':'')+' '+occupants.map(p=>seatName(game,p.seat)).join('、')+(boost?' 增益目标':damage?' 受击目标':possible?' 可选':'')} onClick={()=>{
   if(!canSee)return;
   if(canTeleport)send({type:'choose',choice:choice!.id,cell:cell.id});
   else if(canStep)send({type:'step',path:[cell.id]});
   else if(candidates.length===1)toggleTarget(candidates[0].seat);
   else if(candidates.length>1)showPanel('targets',cell.id);
  }}><span className="c-fig">{occupants.length?occupants.map(p=><span className={'c-pawn'+(canSee&&(targets.includes(p.seat)||impacted.includes(p.seat))?' c-struck':'')+(boost&&p.seat===requested?' c-boost':'')} key={p.seat}><img src={cArt['p'+p.seat]} alt="" draggable={false}/></span>):<img src={cArt[cell.region]} alt="" draggable={false}/>}</span><b className={cell.region.length>=4?'long':undefined}>{cell.region}{!isSafe&&<span className="wide"> · 毒</span>}</b></button>;
 })}</div>
 <div id="event" role="status">{game.attack?seatName(game,game.attack.actor)+' 使用'+CARDS[definitionId(game.attack.card)].name+' → '+game.attack.targets.map(i=>seatName(game,i)).join('、'):localEvent(game.events.at(-1)?.text??'',game.version)}</div>
 {errorPanel}
 {canSee&&!choice&&<div className="actions c-actions"><button disabled={game.phase!=='action'||me.moved||me.ap<1} onClick={()=>send({type:'move'})}>基础移动 · 1AP</button>{game.phase==='moving'&&<><span>剩余 {game.movement?.remaining}步 · 路径 {game.movement?.path.join(" → ")}</span><button onClick={()=>send({type:'stop'})}>结束移动</button></>}<button onClick={()=>send({type:'end'})}>结束行动 →</button></div>}
 </section>
 <section aria-label="手牌操作">
 <div className="line"><h3>{game.result?'对局已结束':canSee?'我的手牌':'等待座位交接'}{canSee&&<span className="c-hand-count">　{me.hand.length}</span>}</h3><button disabled={!canSee||!me.hand.length} onClick={()=>showPanel('cards')}>牌效详情</button></div>
 {canSee?<><div className="hand">{me.hand.map(card=>{
  const d=CARDS[definitionId(card)],enabled=choice?.kind==='response'?choice.cards?.includes(card):choice?.kind==='discard'?true:!choice&&game.phase==='action'&&d.type!=='response';
  return <button key={card} className={'c-card'+(selected===card||discard.includes(card)?' chosen':'')} title={localCardText(d.id,game.version)} aria-pressed={selected===card||discard.includes(card)} disabled={!enabled} onClick={()=>choice?.kind==='response'?send({type:'choose',choice:choice.id,card}):selectCard(card)}><span>{d.type==='attack'?'攻击':d.type==='food'?'食物':'响应'}<b>{d.cost} AP</b></span><img src={cArt[d.type==='response'?'c3':d.type==='food'?'c2':d.name==='吸血'?'c1':'c0']} alt="" draggable={false}/><strong>{d.name}</strong><small>{(game.version==='web-v0.1.1'?localCards[d.id]?.[0]:undefined)??d.text.split(/[；。]/)[0]}</small></button>;
 })}{!me.hand.length&&<p className="c-empty">手里没牌了。看看能不能移动，或直接结束行动。</p>}</div>
 <div id="prompt" aria-live="polite">{choice?labels[choice.kind]:def?def.name+(def.type==='attack'?' · 选择目标，再确认出牌':' · 确认出牌，或再点牌取消'):game.phase==='moving'?'点相邻的格子继续走，或点「结束移动」':'选一张牌，或在棋盘下方移动、结束行动'}</div>
 <div className="cta c-confirm">{choice?<><span className="choice-instruction">{labels[choice.kind]}{choice.kind==='discard'?` · 已选${discard.length}/${choice.count}`:''}</span>{choice.kind==='discard'?<button className="btn primary" disabled={discard.length!==choice.count} onClick={()=>send({type:'choose',choice:choice.id,cards:discard})}>确认弃置</button>:choice.kind==='response'?<button className="btn" onClick={()=>send({type:'choose',choice:choice.id,card:null})}>不响应</button>:choice.kind==='teleport'?<button className="btn" onClick={()=>send({type:'choose',choice:choice.id,cell:null})}>放弃传送</button>:<><button className="btn" onClick={()=>send({type:'choose',choice:choice.id,accept:false})}>放弃</button><button className="btn primary" onClick={()=>send({type:'choose',choice:choice.id,accept:true})}>确认发动</button></>}</>:<>{def&&<><span className="c-selected-info">{def.name} · {def.cost}AP{def.type==='attack'?` · 已选${targets.length}/${def.group?'1—2':'1'}目标`:''}</span><button className="btn primary" disabled={me.ap<def.cost||(def.type==='attack'&&!targets.length)} onClick={()=>send({type:'play',card:selected,targets})}>确认出牌</button><button className="btn" onClick={()=>setReference(def.id)}>牌面参考</button></>}</>}</div></>:<div className="c-empty">{game.result?'请查看结算':'接手后才能看到手牌'}</div>}
 </section>
 </div></div>
 <dialog ref={panelRef} className="c-dialog" aria-labelledby="c-panel-title" onClose={()=>setFocusCell(null)}>
 <div className="line"><h3 id="c-panel-title">{{log:'对局日志',help:'规则速览',lab:'复现工具',map:'地图详情',cards:'牌效详情',targets:'选择同格棋子'}[tab]}</h3><button autoFocus onClick={()=>panelRef.current?.close()}>关闭 ×</button></div>
 {tab==='map'?<div className="c-pad"><p>8 × 4 校园棋盘。本轮安全区 {game.safe.length} 格，轰炸：{game.bomb??'无'}。</p><p>走进陆地花 1 步，走进水域花 2 步。标「毒」的格子在安全区外。蓝框表示轮到谁，虚线框表示可以选的格子，红框是攻击目标，绿框是受益目标。</p><p>下轮安全区 {game.round<12?safeCells(game.round+1).length:'—'} 格。</p><h4>玩家与阵营</h4>{game.players.map(p=><p key={p.seat}>{seatName(game,p.seat)} · {p.faction}{game.mode==='team'?` · 本局${p.team}队`:''} · {p.hp>0?`${p.cell} · 手牌 ${p.hand.length} 张`:'已淘汰'}</p>)}<p>抽牌堆 {game.deck.length} · 弃牌堆 {game.discard.length} · 结算区 {game.resolving.length}</p><details><summary>查看公开弃牌</summary>{game.discard.length?<ul>{game.discard.map(c=><li key={c}>{CARDS[definitionId(c)].name} · {c}</li>)}</ul>:<p>暂无弃牌</p>}</details></div>:tab==='cards'?<div className="c-pad">{canSee&&Array.from(new Set(me.hand.map(definitionId))).map(id=><article key={id}><b>{CARDS[id].name} · {CARDS[id].cost} AP</b><p>{localCardText(id,game.version)}</p><button className="c-mini" onClick={()=>{panelRef.current?.close();setReference(id);}}>原始牌面</button></article>)}</div>:tab==='targets'?<div className="c-pad">{canSee&&game.players.filter(p=>p.cell===focusCell&&legal.includes(p.seat)).map(p=><button className="c-mini" key={p.seat} onClick={()=>{toggleTarget(p.seat);panelRef.current?.close();}}>{targets.includes(p.seat)?'取消 ':'选中 '}{seatName(game,p.seat)}</button>)}</div>:<><div className="c-dialog-tabs">{(['log','help','lab'] as const).map(t=><button className="c-mini" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t==='log'?'日志':t==='help'?'规则':'复现'}</button>)}</div>{tab==='log'?<div className="event-log" aria-label="公开行动记录">{[...game.events].reverse().map(e=><div key={e.seq} className={`event event-${e.type}`}><span>{String(e.seq).padStart(3,'0')}</span><p>{localEvent(e.text,game.version)}</p></div>)}</div>:tab==='help'?<div className="help"><h3>轮到你时做什么</h3><p>AP 就是行动点，用来出牌和移动。移动、攻击和吃食物的顺序由你决定。每回合最多打 2 张攻击牌，基础移动只能用 1 次。</p><h3>怎么判断打不打得到</h3><p>攻击看地名。地名相同就是同一区域，两个区域有格子共边就算相邻，不用两颗棋子挨着。走进水域要花 2 步。土豆传送看格数，横竖合起来最多 3 格。</p><h3>毒区、轰炸和胜负</h3><p>每轮开始时，站在安全区外就会掉血。第 3 轮起，站在轰炸区还会再掉 1 点血。护盾挡不住这两种伤害。只剩一方就获胜。如果打满 12 轮还有多方存活，依次比存活人数、剩余血量占上限的比例、击杀数和实际伤害，第一名仍并列就算平局。</p><h3>时限</h3><p>每人每回合有 60 秒行动时间。每次选择最多 10 秒。回应攻击或决定是否发动受伤技能时，行动倒计时会暂停。没有能用的回应牌或技能就自动跳过。换人接手时，倒计时照常走。</p><h3>缩圈表</h3><p>1—3轮：32格<br/>4—5轮：24格 / 圈外掉 1 点血<br/>6—7轮：16格 / 圈外掉 1 点血<br/>8—9轮：8格 / 圈外掉 2 点血<br/>10—12轮：6格 / 圈外掉 2 点血</p><small>本地试玩用的是 web-v0.1.1，和联机版的规则不同。</small></div>:<div className="help"><h3>本地复现工具</h3><p>导出后，可以在这台设备上载入文件，回到导出时的进度。文件里有所有人的手牌、牌堆顺序和操作记录，对局结束前别发给其他玩家。</p><button onClick={exportReplay}>导出本局复现 JSON</button><button onClick={()=>{panelRef.current?.close();fileInput.current?.click();}}>载入复现 JSON</button><input ref={fileInput} type="file" accept=".json" hidden onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void importReplay(file);}}/><h3>示范对局</h3><p>选 T-FFA（各自为战）或 T-TEAM（双人同盟），再载入示范开局。每点一次「演示下一步」，就按预设走一步，不会自动代打。</p><select value={mode} onChange={e=>setMode(e.target.value as Mode)}><option value="ffa">T-FFA</option><option value="team">T-TEAM</option></select><button onClick={()=>{panelRef.current?.close();setPending('scenario');}}>载入示范开局</button><button disabled={!lab||Boolean(game.result)} onClick={()=>{const s=current.current;if(s)send(tabletopCommand(s) as unknown as Record<string,unknown>);}}>演示下一步</button><p className="subtle">本地试玩 web-v0.1.1<br/>四人共用一台设备，不能联机、暂停或投降。</p></div>}</>}
 </dialog>
  {game.result&&<div className="result-banner"><span className="eyebrow">对局结束 · {{draw:'平局',combo:'组合获胜','round-limit':'打满 12 轮',natural:'只剩一方'}[game.result.reason]}</span><h2>{game.result.winners.length?`${game.result.ranking[0].label} 获胜`:'本局平局'}</h2><div className="ranking">{game.result.ranking.map(r=><div key={r.label}><b>#{r.rank}</b><strong>{r.label}</strong><span>存活{r.alive} · 生命{r.hp}/{r.maxHp} · 击杀{r.kills} · 伤害{r.damage}</span></div>)}</div><button onClick={exportReplay}>导出完整复现</button><button onClick={()=>{setGame(null);current.current=null;setViewer(null);}}>返回开局</button></div>}
 {!game.result&&viewer!==requested&&<div className="handoff" role="dialog" aria-modal="true" aria-label="座位交接"><div><span className="eyebrow">PASS THE SCREEN</span><h2>请将屏幕交给<br/>{seatName(game,requested)}</h2><p>{choice?labels[choice.kind]:'轮到你行动了'}。其他玩家请避开手牌区域。</p><button autoFocus className="primary" onClick={()=>setViewer(requested)}>我已接手，查看手牌 →</button><small>交接时倒计时不会停。这个画面只遮住手牌，谁点「我已接手」都能看见。</small></div></div>}
 {pending&&<div className="modal-backdrop" style={{zIndex:40}}><section className="confirm-modal" role="dialog" aria-modal="true" aria-label="确认切换对局"><h2>{pending==='home'?'返回开局':'载入示范开局'}</h2><p>切换后，当前进度就没了。想保留这局，请先点「取消」，再到「复现」里导出记录。</p><button onClick={()=>setPending(null)}>取消</button><button className="primary" onClick={()=>{const action=pending;setPending(null);if(action==='scenario')begin(true);else{setGame(null);current.current=null;setViewer(null);}}}>确认切换</button></section></div>}
 {reference&&<div className="modal-backdrop" onClick={()=>setReference(null)}><section className="reference-modal" role="dialog" aria-modal="true" aria-label="牌面参考" onClick={e=>e.stopPropagation()}><button className="close" onClick={()=>setReference(null)}>关闭 ×</button>{cardImage(reference)}<div><span className="eyebrow">SOURCE REFERENCE</span><h3>{reference.startsWith('character')?CHARACTERS[reference as keyof typeof CHARACTERS].name:CARDS[reference as keyof typeof CARDS].name}</h3><p>{reference.startsWith('character')?(game.version==='web-v0.1.1'?localRoles[reference]:undefined)??CHARACTERS[reference as keyof typeof CHARACTERS].text:localCardText(reference as keyof typeof CARDS,game.version)}</p><small>图上是原始牌面。要看这局怎么玩，请读上方的说明。</small></div></section></div>}
 </div>;

}
