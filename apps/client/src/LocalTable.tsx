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
const cardLabels:Record<string,string>={"躲避球":"同区或邻区","吸血":"同一区域","水果":"生命与护盾","防御姿态":"抵挡攻击"};
const labels:Record<string,string>={'draw-start':'开始额外摸牌','draw-end':'结束额外摸牌','response':'响应攻击','lemon-reward':'攻击者奖励：可摸1张','lemon-support':'lemon支援：支付1AP，自己与队友各摸1','runner-roll':'跑者恢复：发动一次判定','runner-pay':'判定成功：支付2AP回复1生命','teleport':'土豆传送：选择距离≤3的空陆地','discard':'选择超限手牌弃置'};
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
  if(!result.ok){setError(result.error??'操作未成功');return;}
  if(result.state===s)return;
  recording.current?.commands.push({command,at});current.current=result.state;setGame(result.state);setNow(at);setError('');setSelected(null);setTargets([]);setDiscard([]);
 };
 useEffect(()=>{const timer=window.setInterval(()=>{const s=current.current;if(!s||s.result)return;const t=time();setNow(t);const due=s.choice?t>=s.choice.deadline:budget(s,t)===0;if(due)send({type:'tick'},t);},150);return()=>clearInterval(timer);},[]);
 const begin=(scripted=false)=>{
  try{const setup:Setup=scripted?tabletopSetup(mode):{mode,seed:Number(seed),seats:[0,1,2,3]};epoch.current=performance.now();const s=createGame(setup,0);recording.current={format:'monkey-legend-replay-v1',setup,commands:[]};setGame(s);current.current=s;setViewer(null);setSelected(null);setTargets([]);setDiscard([]);setError('');setNow(0);setLab(scripted);}catch(e){setError(String(e));}
 };
 const exportReplay=()=>{if(!recording.current)return;const blob=new Blob([JSON.stringify(recording.current,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='monkey-legend-replay.json';a.click();URL.revokeObjectURL(url);};
 const importReplay=async(file:File)=>{try{if(file.size>5_000_000)throw Error('复现文件不得超过5MB');const input=JSON.parse(await file.text()) as ReplayFile;if(hasP4G1Rules(input?.setup?.ruleVersion))throw Error('神牌局需要联机房间，不支持导入本地测试桌。');const s=replay(input);const at=input.commands.at(-1)?.at??0;epoch.current=performance.now()-at;recording.current=input;current.current=s;setGame(s);setNow(at);setViewer(null);setSelected(null);setTargets([]);setDiscard([]);setError('');setLab(false);}catch(e){setError(`载入失败：${String(e)}`);}};
 const requested=game?(game.choice?.actor??game.active):0;
 useEffect(()=>{if(game&&viewer!==null&&viewer!==requested)setViewer(null);},[requested,game?.revision]);
 const panelRef=useRef<HTMLDialogElement>(null),[focusCell,setFocusCell]=useState<string|null>(null);
 const showPanel=(kind:typeof tab,cell:string|null=null)=>{setFocusCell(cell);setTab(kind);const panel=panelRef.current;if(panel&&!panel.open)panel.showModal();};
 useEffect(()=>{if(viewer!==requested){panelRef.current?.close();setReference(null);setPending(null);}},[viewer,requested]);
 const errorPanel=error?<div className="error" role="alert">{error}<button onClick={()=>setError('')} aria-label="关闭提示">×</button></div>:null;
 if(!game)return <main className="online-entry entry-welcome entry-gateway local-setup">
  <div className="entry-spread">
   <CampusBoard local/>
   <section className="entry-paper" aria-labelledby="entry-title">
    <svg className="entry-grain" aria-hidden="true"><rect width="100%" height="100%" filter="url(#entry-grain)"/></svg>
    <p className="entry-kicker">应猴传说<small>本地测试桌 · P1</small></p>
    <h1 id="entry-title">高唐之战</h1>
    <p className="local-intro">四人共用一台设备。轮到下一位时，先交接屏幕，再查看手牌。</p>
    <div className="mode-picker" role="group" aria-label="对局模式">
     <button aria-pressed={mode==='ffa'} className={mode==='ffa'?'chosen':''} onClick={()=>setMode('ffa')}>各自为战<small>四人 · 个人胜负</small></button>
     <button aria-pressed={mode==='team'} className={mode==='team'?'chosen':''} onClick={()=>setMode('team')}>双人同盟<small>四人 · 随机2对2</small></button>
    </div>
    <label className="online-label seed-label">可复现开局种子<input value={seed} onChange={e=>setSeed(e.target.value)} inputMode="numeric"/></label>
    <button className="primary start" onClick={()=>begin()}>开启本地对局 <span>↗</span></button>
    <button className="entry-link" onClick={()=>fileInput.current?.click()}>载入复现文件</button>
    <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void importReplay(file);}}/>
    {errorPanel}
    <footer>web-v0.1.1 · 四座同屏轮换 · 手牌交接遮罩</footer>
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
 <div id="event" role="status">{game.attack?seatName(game,game.attack.actor)+' 使用'+CARDS[definitionId(game.attack.card)].name+' → '+game.attack.targets.map(i=>seatName(game,i)).join('、'):game.events.at(-1)?.text}</div>
 {errorPanel}
 {canSee&&!choice&&<div className="actions c-actions"><button disabled={game.phase!=='action'||me.moved||me.ap<1} onClick={()=>send({type:'move'})}>基础移动 · 1AP</button>{game.phase==='moving'&&<><span>剩余 {game.movement?.remaining}步 · 路径 {game.movement?.path.join(" → ")}</span><button onClick={()=>send({type:'stop'})}>结束移动</button></>}<button onClick={()=>send({type:'end'})}>结束行动 →</button></div>}
 </section>
 <section aria-label="手牌操作">
 <div className="line"><h3>{game.result?'对局已结束':canSee?'我的手牌':'等待座位交接'}{canSee&&<span className="c-hand-count">　{me.hand.length}</span>}</h3><button disabled={!canSee||!me.hand.length} onClick={()=>showPanel('cards')}>牌效详情</button></div>
 {canSee?<><div className="hand">{me.hand.map(card=>{
  const d=CARDS[definitionId(card)],enabled=choice?.kind==='response'?choice.cards?.includes(card):choice?.kind==='discard'?true:!choice&&game.phase==='action'&&d.type!=='response';
  return <button key={card} className={'c-card'+(selected===card||discard.includes(card)?' chosen':'')} title={d.text} aria-pressed={selected===card||discard.includes(card)} disabled={!enabled} onClick={()=>choice?.kind==='response'?send({type:'choose',choice:choice.id,card}):selectCard(card)}><span>{d.type==='attack'?'攻击':d.type==='food'?'食物':'响应'}<b>{d.cost} AP</b></span><img src={cArt[d.type==='response'?'c3':d.type==='food'?'c2':d.name==='吸血'?'c1':'c0']} alt="" draggable={false}/><strong>{d.name}</strong><small>{cardLabels[d.name]??d.text.split(/[；。]/)[0]}</small></button>;
 })}{!me.hand.length&&<p className="c-empty">暂无手牌；仍可移动或结束行动。</p>}</div>
 <div id="prompt" aria-live="polite">{choice?labels[choice.kind]:def?def.name+(def.type==='attack'?' · 选择目标，再确认出牌':' · 确认出牌，或再点牌取消'):'选一张手牌，或使用回合操作'}</div>
 <div className="cta c-confirm">{choice?<><span className="choice-instruction">{labels[choice.kind]}{choice.kind==='discard'?` · 已选${discard.length}/${choice.count}`:''}</span>{choice.kind==='discard'?<button className="btn primary" disabled={discard.length!==choice.count} onClick={()=>send({type:'choose',choice:choice.id,cards:discard})}>确认弃置</button>:choice.kind==='response'?<button className="btn" onClick={()=>send({type:'choose',choice:choice.id,card:null})}>不响应</button>:choice.kind==='teleport'?<button className="btn" onClick={()=>send({type:'choose',choice:choice.id,cell:null})}>放弃传送</button>:<><button className="btn" onClick={()=>send({type:'choose',choice:choice.id,accept:false})}>放弃</button><button className="btn primary" onClick={()=>send({type:'choose',choice:choice.id,accept:true})}>确认发动</button></>}</>:<>{def&&<><span className="c-selected-info">{def.name} · {def.cost}AP{def.type==='attack'?` · 已选${targets.length}/${def.group?'1—2':'1'}目标`:''}</span><button className="btn primary" disabled={me.ap<def.cost||(def.type==='attack'&&!targets.length)} onClick={()=>send({type:'play',card:selected,targets})}>确认出牌</button><button className="btn" onClick={()=>setReference(def.id)}>牌面参考</button></>}</>}</div></>:<div className="c-empty">{game.result?'请查看结算':'手牌在交接前保持隐藏'}</div>}
 </section>
 </div></div>
 <dialog ref={panelRef} className="c-dialog" aria-labelledby="c-panel-title" onClose={()=>setFocusCell(null)}>
 <div className="line"><h3 id="c-panel-title">{{log:'对局日志',help:'规则速览',lab:'复现工具',map:'地图详情',cards:'牌效详情',targets:'选择同格棋子'}[tab]}</h3><button autoFocus onClick={()=>panelRef.current?.close()}>关闭 ×</button></div>
 {tab==='map'?<div className="c-pad"><p>8 × 4 校园棋盘。本轮安全区 {game.safe.length} 格，轰炸：{game.bomb??'无'}。</p><p>陆地耗 1 步，水域耗 2 步；红色毒区标签表示圈外。蓝框是当前席，虚线是可选格，红框是攻击目标，绿框是增益目标。</p><p>下轮安全区 {game.round<12?safeCells(game.round+1).length:'—'} 格。</p><h4>玩家与阵营</h4>{game.players.map(p=><p key={p.seat}>{seatName(game,p.seat)} · {p.faction}{game.mode==='team'?` · 本局${p.team}队`:''} · {p.hp>0?`${p.cell} · 手牌 ${p.hand.length} 张`:'已淘汰'}</p>)}<p>抽牌堆 {game.deck.length} · 弃牌堆 {game.discard.length} · 结算区 {game.resolving.length}</p><details><summary>查看公开弃牌</summary>{game.discard.length?<ul>{game.discard.map(c=><li key={c}>{CARDS[definitionId(c)].name} · {c}</li>)}</ul>:<p>暂无弃牌</p>}</details></div>:tab==='cards'?<div className="c-pad">{canSee&&Array.from(new Set(me.hand.map(definitionId))).map(id=><article key={id}><b>{CARDS[id].name} · {CARDS[id].cost} AP</b><p>{CARDS[id].text}</p><button className="c-mini" onClick={()=>{panelRef.current?.close();setReference(id);}}>原始牌面</button></article>)}</div>:tab==='targets'?<div className="c-pad">{canSee&&game.players.filter(p=>p.cell===focusCell&&legal.includes(p.seat)).map(p=><button className="c-mini" key={p.seat} onClick={()=>{toggleTarget(p.seat);panelRef.current?.close();}}>{targets.includes(p.seat)?'取消 ':'选中 '}{seatName(game,p.seat)}</button>)}</div>:<><div className="c-dialog-tabs">{(['log','help','lab'] as const).map(t=><button className="c-mini" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t==='log'?'日志':t==='help'?'规则':'复现'}</button>)}</div>{tab==='log'?<div className="event-log" aria-label="公开行动记录">{[...game.events].reverse().map(e=><div key={e.seq} className={`event event-${e.type}`}><span>{String(e.seq).padStart(3,'0')}</span><p>{e.text}</p></div>)}</div>:tab==='help'?<div className="help"><h3>行动的节奏</h3><p>每回合可交替移动、攻击和补给，最多两张攻击。基础移动仅一次。</p><h3>读懂距离</h3><p>攻击按地点区域判定。同/相邻区域并非角色必须站相邻格；格子距离只用于土豆传送。水域仅增加移动步耗。</p><h3>环境与终局</h3><p>安全格32→24→16→8→6。环境在整轮开始一次结算，绕过护盾。轰炸从第3轮开始。第12轮后按存活人数、生命比例、击杀、实际伤害比较。</p><h3>时限</h3><p>每人60秒，选择窗口10秒。响应与受伤技能暂停行动预算；交接遮罩继续计时。无响应/技能自动跳过。</p><h3>缩圈表</h3><p>1—3轮：32格<br/>4—5轮：24格 / 圈外伤1<br/>6—7轮：16格 / 圈外伤1<br/>8—9轮：8格 / 圈外伤2<br/>10—12轮：6格 / 圈外伤2</p><small>完整玩法以 web-v0.1.1 为准。</small></div>:<div className="help"><h3>本地复现工具</h3><p>复现文件包含完整牌堆、手牌、随机输入和全部合法命令，仅用于本地开发核对。</p><button onClick={exportReplay}>导出本局复现 JSON</button><button onClick={()=>{panelRef.current?.close();fileInput.current?.click();}}>载入复现 JSON</button><input ref={fileInput} type="file" accept=".json" hidden onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void importReplay(file);}}/><h3>规格场景</h3><p>载入T-FFA/T-TEAM初态。每次按钮执行一条已定义推演输入，不开启机器人或改动玩法。</p><select value={mode} onChange={e=>setMode(e.target.value as Mode)}><option value="ffa">T-FFA</option><option value="team">T-TEAM</option></select><button onClick={()=>{panelRef.current?.close();setPending('scenario');}}>载入规格初态</button><button disabled={!lab||Boolean(game.result)} onClick={()=>{const s=current.current;if(s)send(tabletopCommand(s) as unknown as Record<string,unknown>);}}>执行下一条推演输入</button><p className="subtle">规则数据版本 web-v0.1.1<br/>页面不提供联网、暂停或投降。</p></div>}</>}
 </dialog>
  {game.result&&<div className="result-banner"><span className="eyebrow">MATCH COMPLETE / {game.result.reason}</span><h2>{game.result.winners.length?`${game.result.ranking[0].label} 获胜`:'本局平局'}</h2><div className="ranking">{game.result.ranking.map(r=><div key={r.label}><b>#{r.rank}</b><strong>{r.label}</strong><span>存活{r.alive} · 生命{r.hp}/{r.maxHp} · 击杀{r.kills} · 伤害{r.damage}</span></div>)}</div><button onClick={exportReplay}>导出完整复现</button><button onClick={()=>{setGame(null);current.current=null;setViewer(null);}}>返回开局</button></div>}
 {!game.result&&viewer!==requested&&<div className="handoff" role="dialog" aria-modal="true" aria-label="座位交接"><div><span className="eyebrow">PASS THE SCREEN</span><h2>请将屏幕交给<br/>{seatName(game,requested)}</h2><p>{choice?labels[choice.kind]:'轮到你行动了'}。其他玩家请避开手牌区域。</p><button autoFocus className="primary" onClick={()=>setViewer(requested)}>我已接手，查看手牌 →</button><small>交接期间计时继续；此遮罩仅用于同屏轮换，不能提供独立客户端的数据隐私。</small></div></div>}
 {pending&&<div className="modal-backdrop" style={{zIndex:40}}><section className="confirm-modal" role="dialog" aria-modal="true" aria-label="确认切换对局"><h2>{pending==='home'?'返回开局':'载入规格初态'}</h2><p>此操作会替换当前本地对局。需要保留时，请先取消并导出复现记录。</p><button onClick={()=>setPending(null)}>取消</button><button className="primary" onClick={()=>{const action=pending;setPending(null);if(action==='scenario')begin(true);else{setGame(null);current.current=null;setViewer(null);}}}>确认切换</button></section></div>}
 {reference&&<div className="modal-backdrop" onClick={()=>setReference(null)}><section className="reference-modal" role="dialog" aria-modal="true" aria-label="牌面参考" onClick={e=>e.stopPropagation()}><button className="close" onClick={()=>setReference(null)}>关闭 ×</button>{cardImage(reference)}<div><span className="eyebrow">SOURCE REFERENCE</span><h3>{reference.startsWith('character')?CHARACTERS[reference as keyof typeof CHARACTERS].name:CARDS[reference as keyof typeof CARDS].name}</h3><p>{reference.startsWith('character')?CHARACTERS[reference as keyof typeof CHARACTERS].text:CARDS[reference as keyof typeof CARDS].text}</p><small>图片保留原始牌面。上方文字是本局 web-v0.1.1 执行规则，费用/范围以本版为准。</small></div></section></div>}
 </div>;

}
