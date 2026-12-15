import {useAreaPreview,useSeatPreview,areaPreview} from './tabletop/preview';
import {equipmentSourceLabel} from './Stage3Status';
import {useEffect,useState} from 'react';
import CardEffectSummary from './CardEffectSummary';
import {cardForVersion,definitionId,hasP4G0Rules,runtimeForVersion} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame} from '../../../packages/online/src/protocol';
import type {Direction} from '../../../packages/game-core/src/stage3-roles';
import {actionBlockReason,playBlockReason} from './interaction-guards';
export interface Stage3ControlProps {
 game:OnlineGame;seat:number;busy:boolean;now:number;selected:string|null;targets:number[];hideCardForm?:boolean;mode?:'flight'|'gift'|null;
 asElbow:boolean;setAsElbow:(v:boolean)=>void;replacement:string;setReplacement:(v:string)=>void;
 direction:Direction|'';setDirection:(v:Direction|'')=>void;breadMode:boolean;setBreadMode:(v:boolean)=>void;
 setTargets:(v:number[])=>void;discard:string[];send:(intent:Intent)=>void;
 locationMode:'ship'|'commute'|'cube'|'leap'|null;setLocationMode:(v:'ship'|'commute'|'cube'|'leap'|null)=>void;
}
export default function Stage3Controls(props:Stage3ControlProps){
 const [pending,setPending]=useState<'magma'|'gas'|'clan'|'circle'|'jj'|'feather'|null>(null);
 const [breadCard,setBreadCard]=useState('');
 const {game,seat,busy,now,selected,targets,hideCardForm=false,asElbow,setAsElbow,replacement,setReplacement,direction,setDirection,breadMode,setBreadMode,setTargets,discard,send,locationMode,setLocationMode}=props;
 const hasCurrentCopy=hasP4G0Rules(game.version);
 const me=game.players[seat],passingOccupied=Boolean(game.movement?.haki&&game.players.some(q=>q.seat!==seat&&q.hp>0&&!game.stage4?.offMap[q.seat]&&q.cell===game.players[seat].cell)),c=game.choice,actions=game.actions.stage3,blocked=actionBlockReason(game,seat,busy,now)!==null;
 useEffect(()=>{if(breadMode&&!actions?.breadTargets.length){setBreadMode(false);setTargets([]);setBreadCard('');}},[breadMode,actions?.breadTargets.length]);
 useEffect(()=>setPending(null),[game.revision,selected,breadMode,locationMode,blocked,props.mode]);
 useAreaPreview(game,seat,pending,Boolean(pending)&&!blocked);
 if(!actions)return <p>正在更新可用技能…</p>;
 const pick=(extra:Omit<Extract<Intent,{type:'choose'}>,'type'|'choice'>)=>{if(c)send({type:'choose',choice:c.id,...extra});};
 if((c?.actor??game.active)!==seat||me.hp===0)return <span className="waiting-action">左右滑动可以看手牌，点牌或角色可以看详情。</span>;
 if(c){
  if(c.kind==='h-equip-draw')return <div className="equipment-share-control"><span>装备哥：新装备装好了，要免费摸 1 张牌吗？你有 30秒决定。</span><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>装备哥 · 免费摸1</button><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃摸牌</button></div>;
  if(c.kind==='h-small')return <div className="small-control"><span>小：你刚经过 S{(c.source??0)+1}。要在 30秒内免费掷骰吗？1—3伤1，4—6随机拿最多2牌。</span><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>小 · 免费判定</button><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃判定</button></div>;
  if(c.kind==='h-birth'||c.kind==='h-respect')return <div className="leap-control"><span>{c.kind==='h-birth'?'世界是多元的：先点一个空格出生，再摸开局手牌。30秒超时采用首个合法格。':`respect：将 S${(c.source??0)+1} 赶到你刚传送到的区域以外。30秒内点一个亮起的空格，也可以放弃。`}</span><button className="character-skill-button primary" disabled={blocked||!c.cells?.length} onClick={()=>pick({cell:c.cells![0]})}>使用首个合法落点</button>{c.kind==='h-respect'&&<button disabled={blocked} onClick={()=>pick({cell:null})}>放弃驱逐</button>}</div>;
  if(c.kind==='g-white-eye')return <><span>白眼：最多选两名对手，从每人手里随机拿 1 张牌。30秒超时按行动顺序自动选人。</span><button className="character-skill-button primary" disabled={blocked||targets.length===0||targets.length>2||targets.some(t=>!c.targets?.includes(t))} onClick={()=>pick({targets})}>从所选 {targets.length} 人各拿1张</button><button disabled={blocked} onClick={()=>pick({targets:[]})}>不拿牌</button></>;
  if(c.kind==='h-ren-retreat')return <><span className="skill-block-reason">做自己喜欢的教育：谁往后退？如果两人都退，先让打伤你的人退，再轮到你。30秒内没选就放弃。</span>{((c.data as {options:string[]}).options).map(option=><button className="character-skill-button" key={option} disabled={blocked} onClick={()=>pick({option})}>{{source:'伤害来源后退',self:'自己后退',both:'双方后退',pass:'放弃后退'}[option]}</button>)}</>;
  if(c.kind==='h-ren-back'||c.kind==='h-ren-expel')return <><span className="skill-block-reason">{c.kind==='h-ren-back'?'教育：往上下左右走 1 格，拉开两人的距离':'厌蠢：选一个空格，不能在你所在的区域或相邻区域'}。这次移动的是 S{(c.source??0)+1}，30秒内可以放弃。</span><button className="character-skill-button primary" disabled={blocked||!c.cells?.length} onClick={()=>pick({cell:c.cells![0]})}>使用首个合法落点</button><button disabled={blocked} onClick={()=>pick({cell:null})}>放弃本次位移</button></>;
  if(c.kind==='h-ren-gear')return <><span className="skill-block-reason">化学金牌教练：想拿这件装备，就选一件换下来。30秒内没选，装备留给原主人。</span>{c.cards?.map(card=><button className="character-skill-button" key={card} disabled={blocked} onClick={()=>pick({card})}>替换{cardForVersion(definitionId(card),game.version).name} · {card.split('#')[1]}</button>)}<button disabled={blocked} onClick={()=>pick({accept:false})}>放弃这件装备</button></>;
  if(c.kind==='h-cooperate')return <><span>南南合作：选 {c.count} 张手牌，和对方换同样多的牌。交换前谁也看不到对方选了什么。30秒超时后，按牌的编号自动选。</span><button className="character-skill-button primary" disabled={blocked||discard.length!==c.count} onClick={()=>pick({cards:discard})}>确认交换 {discard.length}/{c.count}</button></>;
  if(c.kind==='h-circle-pay')return <><span>画圆：这次移动会走出 S{(c.source??0)+1} 的圈。花 1 AP 可以出圈，只对这次连续移动有效。30秒超时拒绝出圈。</span><button className="character-skill-button primary" disabled={blocked||me.ap<1} onClick={()=>pick({accept:true})}>{hasCurrentCopy?'花 1 AP 出圈':'支付1 AP · 本条链越界'}</button><button disabled={blocked} onClick={()=>pick({accept:false})}>拒绝越界</button></>;
  if(c.kind==='h-attract')return <><span>组织部部长：点亮起的格子，让 S{(c.source??0)+1} 朝你靠近。30秒超时采用首个合法格。</span><button className="character-skill-button primary" disabled={blocked||!c.cells?.length} onClick={()=>pick({cell:c.cells![0]})}>使用首个靠近方向</button></>;
  if(c.kind==='h-reroll')return <><span>狂叫：当前点数 {(c.data as {value:number}).value}。这次行动里，你只能用狂叫重掷一次。</span><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>狂叫 · 免费重掷</button><button disabled={blocked} onClick={()=>pick({accept:false})}>保留当前骰</button></>;
  if(c.kind==='dadiwen-ap')return <><span>语汶：你刚掉了血，还没阵亡。要免费拿 2 AP 吗？你有 30秒决定，超出上限的部分仍可能被晓虫拿走。</span><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>语汶 · 免费获得2 AP</button><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃语汶</button></>;
  if(c.kind==='h-six')return <><span>6：最后掷出了 6 点！要免费摸 2 张牌吗？你有 30秒决定。</span><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>6 · 免费摸2张</button><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃摸牌</button></>;
  if(c.kind==='g-program')return <><span>编程：原点数 {(c.data as {value:number}).value}。每个回合只能重掷一次。</span><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>编程 · 免费重掷</button><button disabled={blocked} onClick={()=>pick({accept:false})}>保留原骰</button></>;
  if(c.kind==='g-math')return <><span>数学天才：你可以把点数改成 1～6 中的任意一个。现在是 {(c.data as {value:number}).value}。</span>{[1,2,3,4,5,6].map(n=><button className="character-skill-button" key={n} disabled={blocked} onClick={()=>pick({option:String(n)})}>最终 {n}</button>)}<button disabled={blocked} onClick={()=>pick({})}>保留当前点数</button></>;
  if(c.kind==='g-haki')return <><span>哈基米：你刚经过 S{(c.source??0)+1}。要对其造成 1 点伤害吗？这次移动对同一个人只能用一次。</span><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>哈基米 · 免费造成1伤</button><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃本次伤害</button></>;
  if(c.kind==='g-food')return <><span>过境：要花 2 AP，把 S{(c.source??0)+1} 的这份食物效果转给自己吗？其他人那份不变。</span><button className="character-skill-button primary" disabled={blocked||me.ap<2} onClick={()=>pick({accept:true})}>过境 · 2AP</button><button disabled={blocked} onClick={()=>pick({accept:false})}>保留原受益者</button></>;
  if(c.kind==='g-invisible')return <><span>隐身：掷出 4～6 就能隐身，直到你下个回合开始。</span><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>隐身 · 免费判定</button><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃隐身</button></>;
  if(c.kind==='g-counter')return <><span>好奇怪哦：花 1 AP 掷骰，掷出 1～3 就能挡下这次牌效。每回合只能试一次。</span><button className="character-skill-button primary" disabled={blocked||me.ap<1} onClick={()=>pick({accept:true})}>好奇怪哦 · 1AP</button><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃反制</button></>;
  if(c.kind==='f-tenacity')return <TenacityControl game={game} blocked={blocked} send={send}/>;
  if(c.kind==='f-target')return <><span>自虐：点一名亮起的角色，对其造成 1 点普通伤害。</span><button className="primary" disabled={blocked||targets.length!==1||!c.targets?.includes(targets[0])} onClick={()=>pick({target:targets[0]})}>确认伤害目标</button></>;
  if(['f-self-harm','f-bccb','f-sting'].includes(c.kind))return <><span>要免费掷骰吗？你有 30秒决定，也可以放弃。</span><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>{c.kind==='f-self-harm'?'自虐':c.kind==='f-bccb'?'bccb':'毒蜇'} · 免费判定</button><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃判定</button></>;
  if(c.kind==='move-consent')return <><span>不动：同意对方移动你吗？这次连续移动只问一次，30秒超时拒绝。</span><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>同意本次位移</button><button disabled={blocked} onClick={()=>pick({accept:false})}>拒绝位移</button></>;
  if(c.kind==='egg-move')return <><span>体育部部长：点亮起的格子，免费走 1 格。30秒内也可以放弃。</span><button disabled={blocked} onClick={()=>pick({cell:null})}>放弃反应移动</button></>;
  if(c.kind==='force-step')return <><span>为 S{(c.source??0)+1} 选一个亮起的格子，往上、下、左或右走 1 格。30秒内没选就按第一个可用方向走。</span><button disabled={blocked||!c.cells?.length} onClick={()=>pick({cell:c.cells![0]})}>使用首个合法方向</button></>;
  if(c.kind==='encourage')return <><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>鼓励队友 · 免费判定</button><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃判定</button></>;
  if(c.kind==='primitive-food')return <><button className="character-skill-button primary" disabled={blocked} onClick={()=>pick({accept:true})}>你要不要吃 · 免费判定</button><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃判定</button></>;
  if(['g-discard','f-discard','encourage-discard','discard','water-discard','xiao-overflow'].includes(c.kind))return <button className="primary" disabled={blocked||discard.length!==c.count} onClick={()=>pick({cards:discard})}>{c.kind==='xiao-overflow'?'确认转交':c.kind==='g-discard'?'店长 · 确认弃置':'确认弃置'} {discard.length}/{c.count}</button>;
  if(c.kind==='response')return <button disabled={blocked} onClick={()=>pick({card:null})}>不响应</button>;
  if(c.kind==='east-start')return <><span>先点一名亮起的玩家，再选一起摸牌还是从对方手里拿牌。</span><button disabled={blocked||targets.length!==1} onClick={()=>pick({action:'draw',target:targets[0]})}>双方各摸1张</button><button disabled={blocked||targets.length!==1||game.players[targets[0]].handCount===0} onClick={()=>pick({action:'steal',target:targets[0]})}>随机拿对方1张</button><button disabled={blocked} onClick={()=>pick({})}>放弃</button></>;
  if(c.kind==='xie-ledger')return <><button className="primary" disabled={blocked||targets.length!==1} onClick={()=>pick({target:targets[0]})}>对选中的人造成 1 点伤害</button><button disabled={blocked} onClick={()=>pick({})}>放弃</button></>;
  if(c.kind==='west-carry')return <><span>{targets.length?'在棋盘选择同行落点。乘客要站在西帝汶旁边的空格。':'先点同行玩家的“选择目标”，再点棋盘上亮起的空格。免疫随行的角色不可选。'}</span><button disabled={blocked} onClick={()=>pick({})}>不带人</button></>;
  if(c.kind==='elbow-push')return <><span>点击高亮空格确定撞飞方向</span><button disabled={blocked||!c.cells?.length} onClick={()=>pick({cell:c.cells![0]})}>使用首个合法方向</button></>;
  if(c.kind==='teleport'||c.kind==='equipment-loss'&&Boolean(c.cells))return <><span>点击高亮空格传送</span><button disabled={blocked} onClick={()=>pick({cell:null})}>放弃传送</button></>;
  if(c.kind==='revival-confirm'){
   const data=c.data as {card:string;cost:number},actual=actions.cards[data.card]?.cost??data.cost;
   return <><span>掷出了 {data.cost} 点，这次复活要花 {actual} AP。</span><button className="primary" disabled={blocked||me.ap<actual} onClick={()=>pick({accept:true})}>支付并复活 S{(c.source??0)+1}</button><button disabled={blocked} onClick={()=>pick({accept:false})}>取消 · 不重掷</button></>;
  }
  return <><button disabled={blocked} onClick={()=>pick({accept:false})}>放弃</button><button className="primary" disabled={blocked} onClick={()=>pick({accept:true})}>{c.kind==='easy'?'付1 AP · 反制':c.kind==='qb-pursuit'?'免费发动纯菜':c.kind==='equipment-loss'?'回复2生命':'确认发动'}</button></>;
 }
 if(game.phase==='moving')return <>{game.movement?.haki&&<span>哈基米：可以穿过有人的格子，但须继续至空格才能停。每经过一个人，可以对其造成 1 点伤害，每人限一次。</span>}{me.character==='character-040'&&<span>拖泥带水：走完再选带谁。步数没用完也可以点“结束移动”，照样能带人。</span>}<button className="primary" disabled={blocked||passingOccupied} onClick={()=>send({type:'stop'})}>{(game.movement?.path.length??1)>1?`结束移动 · 扣${game.movement?.costDue?1:0} AP`:'取消移动 · 不扣AP'}</button><button disabled={blocked||passingOccupied} onClick={()=>send({type:'end'})}>结束行动</button></>;
 const d=selected?cardForVersion(definitionId(selected),game.version):null,info=selected?actions.cards[selected]:null;
 const elbow=me.character==='character-023'&&(asElbow||d?.id==='basic-002'),pushes=elbow&&targets.length===1?actions.elbowPush[targets[0]]:undefined;
 const playReason=selected?playBlockReason(game,seat,selected,targets,busy,now,{...(asElbow?{as:'elbow'}:{}),...(replacement?{replacement}:{}),...(elbow&&direction?{direction}:{})}):null;
 if(pending&&!blocked){
  const labels={magma:'岩浆之力 · 2 AP',gas:'释放毒气 · 1 AP',clan:'鸡犬升天 · 弃全部手牌',circle:'画圆 · 0 AP',jj:'懒得喷 · 0 AP',feather:'手长 · 0 AP'};
  const preview=areaPreview(game,seat,pending);
  const list=preview.regions??preview.seats.map(t=>`S${t+1} ${runtimeForVersion(game.version).characters[game.players[t].character].name}`);
  return <div className="skill-preview"><span role="status">{list.length?'作用范围：'+list.join('、'):'当前没有符合条件的目标'}</span>
   <button onClick={()=>setPending(null)}>取消</button>
   <button className="primary" onClick={()=>{setPending(null);send({type:'skill',kind:pending});}}>确认{labels[pending]}</button>
  </div>;
 }
 return <>
  {actions.directionRequired&&<span>拖泥带水：起步时在你上、下、左、右紧挨着的人，可以跟你走。移动结束后，选一个人带到你身旁的空格。</span>}{actions.directionRequired&&<label className="stage3-direction">移动方向 <select aria-label="西帝汶声明移动方向" value={direction} disabled={blocked} onChange={e=>setDirection(e.target.value as Direction|'')}><option value="">请选择</option><option value="up">上 ↑</option><option value="right">右 →</option><option value="down">下 ↓</option><option value="left">左 ←</option></select></label>}
  {me.character==='character-035'?<button className="character-skill-button leap-control" disabled={blocked||me.moved||actions.movementBlocked||me.ap<actions.moveCost||!actions.leap?.cells.length} onClick={()=>{setBreadMode(false);setLocationMode('leap');}}>Leap传送 · {actions.moveCost} AP{actions.basicMovesRemaining>1?` · 余${actions.basicMovesRemaining}次`:''}</button>:actions.cube?.face===6?<button className="character-skill-button" disabled={blocked||me.moved||actions.movementBlocked||me.ap<actions.moveCost||!actions.cube.teleportCells.length} onClick={()=>{setBreadMode(false);setLocationMode('cube');}}>魔方传送 · {actions.moveCost} AP{actions.basicMovesRemaining>1?` · 余${actions.basicMovesRemaining}次`:''}</button>:<button disabled={blocked||me.moved||actions.movementBlocked||me.ap<actions.moveCost||actions.directionRequired&&!direction} onClick={()=>send({type:'move',...(direction?{direction}:{})})}>移动 · {actions.moveCost===0?'免费':`结束扣${actions.moveCost} AP`}{actions.basicMovesRemaining>1?` · 余${actions.basicMovesRemaining}次`:''}</button>}
  {actions.movementBlocked&&<span>{game.stage3?.c?.blocked[seat]?'脚短：本回合不能再发动基础移动':actions.cube?.face===2?(hasCurrentCopy?'魔法有方：掷出了 2，这回合不能移动或传送。':'魔法有方2：本个人回合禁止各类位移'):me.character==='character-007'?'没有手脚：需要有效唐车才能移动':'小白马：你暂时不能主动移动'}</span>}
  {locationMode?<button onClick={()=>setLocationMode(null)}>{locationMode==='leap'?'取消Leap传送':locationMode==='cube'?'取消魔方传送':'取消地点传送'}</button>:<>{actions.locations.ship.length>0&&<button disabled={blocked} onClick={()=>{setBreadMode(false);setLocationMode('ship');}}>飞船传送 · 免费</button>}{actions.locations.commute.length>0&&<button disabled={blocked} onClick={()=>{setBreadMode(false);setLocationMode('commute');}}>通校 · 耗尽AP</button>}</>}
  {game.stage3?.h?.cooperation?.links.filter(l=>l.actor===seat||l.target===seat).map(l=><span className="skill-block-reason" key={l.actor}>南南合作：S{l.actor+1} ↔ S{l.target+1} · {game.stage4?.offMap[l.actor]||game.stage4?.offMap[l.target]?'离场暂停':'到发起人下个回合结束'}</span>)}
  {actions.activeBlocker!=null&&<span className="skill-block-reason" role="status">又开始叫了：同地区 S{actions.activeBlocker+1} 封禁新的主动技能。已经用出的技能仍然生效。</span>}
  {me.character==='character-011'&&actions.circle&&<button className="character-skill-button" disabled={blocked||!actions.circle.available} onClick={()=>setPending('circle')}>{actions.circle.used?'画圆 · 本回合已使用':'画圆 · 0 AP'}</button>}
  {me.character==='character-034'&&actions.ren&&<RenControl game={game} blocked={blocked} send={send}/>}
  {me.character==='character-030'&&actions.cooperate&&<CooperateControl game={game} seat={seat} blocked={blocked} send={send}/>}
  {me.character==='character-039'&&actions.freeze&&<FreezeControl game={game} blocked={blocked} send={send}/>}
  {me.character==='character-053'&&actions.clan&&<button className="character-skill-button" disabled={blocked||!actions.clan.available} title={actions.clan.targets.map(t=>`S${t+1} +2AP`).join('、')} onClick={()=>setPending('clan')}>{actions.clan.used?'鸡犬升天 · 本回合已使用':'弃全部手牌 · 鸡犬升天 · 0 AP'}</button>}
  {me.character==='character-014'&&actions.gas&&<button className="character-skill-button" disabled={blocked||!actions.gas.available} onClick={()=>setPending('gas')}>释放毒气 · 1 AP</button>}
  {me.character==='character-007'&&actions.execute&&<ExecuteControl game={game} selected={selected} blocked={blocked} send={send}/>}
  {me.character==='character-052'&&actions.magma&&<button className="character-skill-button" disabled={blocked||!actions.magma.available} onClick={()=>setPending('magma')}>岩浆之力 · 同区其他人各受 1 点伤害 · 2 AP</button>}
  {me.character==='character-038'&&actions.escape&&<EscapeControl game={game} blocked={blocked} send={send}/>}
  {me.character==='character-046'&&actions.feather&&<button className="character-skill-button" disabled={blocked||!actions.feather.available} onClick={()=>setPending('feather')}>{actions.feather.active?'手长 · 本回合已发动':'手长 · 0 AP'}</button>}
  {me.character==='character-025'&&actions.mayi&&<MayiControl game={game} seat={seat} blocked={blocked} send={send}/>}
  {me.character==='character-022'&&actions.dog&&<DogControl game={game} blocked={blocked} send={send}/>}
  {me.character==='character-003'&&<button className="character-skill-button" disabled={blocked||!actions.jj} onClick={()=>setPending('jj')}>{actions.activeBlocker!=null?'懒得喷 · 当前受封':actions.jj?'懒得喷 · 0 AP':'懒得喷 · 本回合已发动'}</button>}
  {actions.breadTargets.length>0&&<button className="character-skill-button" aria-pressed={breadMode} disabled={blocked} onClick={()=>{setBreadMode(!breadMode);setTargets([]);setLocationMode(null);}}>面包黏稠 · {game.stage3?.jjFree[seat]?0:2} AP</button>}
  {breadMode?<>{game.actions.stage4?.equipmentSkills&&<label>使用哪件面包 <select aria-label="面包装备件" value={game.actions.stage4.equipmentSkills.bread.includes(breadCard)?breadCard:game.actions.stage4.equipmentSkills.bread[0]??''} onChange={e=>setBreadCard(e.target.value)}>{game.actions.stage4.equipmentSkills.bread.map((card,i)=><option key={card} value={card}>面包 {i+1}{equipmentSourceLabel(game,seat,card)} · 已就绪</option>)}</select></label>}<button className="primary" disabled={blocked||targets.length!==1||me.ap<(game.stage3?.jjFree[seat]?0:2)} onClick={()=>send({type:'skill',kind:'bread',target:targets[0],...(game.actions.stage4?.equipmentSkills?{card:game.actions.stage4.equipmentSkills.bread.includes(breadCard)?breadCard:game.actions.stage4.equipmentSkills.bread[0]}:{})})}>让对方下回合不能主动出牌</button><button onClick={()=>{setBreadMode(false);setTargets([]);}}>取消技能</button></>:!hideCardForm&&d&&selected&&info&&<>
   <CardEffectSummary game={game} seat={seat} card={selected} asElbow={asElbow}/>
   {me.character==='character-023'&&d.id!=='basic-002'&&<button aria-pressed={asElbow} disabled={blocked} onClick={()=>{setAsElbow(!asElbow);setTargets([]);setReplacement('');setDirection('');}}>{asElbow?'恢复原牌用法':'当作肘击 · 总价2 AP'}</button>}
   {pushes&&(Object.keys(pushes).length?<label className="stage3-direction">撞飞方向 <select aria-label="牢大撞飞方向" value={direction} disabled={blocked} onChange={e=>setDirection(e.target.value as Direction|'')}><option value="">请选择</option>{Object.entries(pushes).map(([key,cell])=><option key={key} value={key}>{{up:'上 ↑',right:'右 →',down:'下 ↓',left:'左 ←'}[key]} · {cell}</option>)}</select></label>:<span>四周都推不动，这次只造成伤害。</span>)}
   {!asElbow&&info.equipment?.required&&<label className="stage3-replacement">替换装备 <select value={replacement} onChange={e=>setReplacement(e.target.value)} disabled={blocked}><option value="">请选择</option>{info.equipment.cards.map(card=><option key={card} value={card}>{cardForVersion(definitionId(card),game.version).name}</option>)}</select></label>}
   {!asElbow&&info.needsQuote?<button className="primary" disabled={blocked||targets.length!==1} onClick={()=>send({type:'skill',kind:'revival-quote',card:selected,target:targets[0]})}>掷骰锁定复活费用</button>:<button className="primary" title={playReason??'确认出牌'} aria-describedby="action-context" disabled={Boolean(playReason)} onClick={()=>send({type:'play',card:selected,targets,...(asElbow?{as:'elbow' as const}:{}),...(replacement?{replacement}:{}),...(elbow&&direction?{direction}:{})})}>{asElbow?'确认转换肘击':'确认出牌'}{targets.length?` · ${targets.map(t=>`S${t+1}`).join('、')}`:''}</button>}
  </>}
  <button disabled={blocked} onClick={()=>send({type:'end'})}>结束行动 →</button>
 </>;
}

function DogControl({game,blocked,send}:{game:OnlineGame;blocked:boolean;send:(intent:Intent)=>void}){
 const [target,setTarget]=useState(''),[direction,setDirection]=useState<Direction|''>(''),skill=game.actions.stage3?.dog;
 useSeatPreview(blocked?'':target,false);
 useEffect(()=>setTarget(''),[game.revision]);
 if(!skill)return null;return <div className="character-skill-control"><label>狗头军师目标 <select aria-label="狗头军师目标" value={target} disabled={blocked} onChange={e=>setTarget(e.target.value)}><option value="">请选择角色</option>{skill.targets.map(a=><option key={a} value={String(a)}>S{a+1} · {runtimeForVersion(game.version).characters[game.players[a].character].name}</option>)}</select></label><label>推动方向 <select aria-label="狗头军师方向" value={direction} disabled={blocked} onChange={e=>setDirection(e.target.value as Direction|'')}><option value="">请选择方向</option>{(['up','right','down','left'] as const).map(d=><option key={d} value={d}>{{up:'上 ↑',right:'右 →',down:'下 ↓',left:'左 ←'}[d]}</option>)}</select></label><button className="character-skill-button" disabled={blocked||!skill.available||target===''||direction===''} onClick={()=>send({type:'skill',kind:'dog',target:Number(target),direction:direction as Direction})}>狗头军师 · 1 AP</button></div>;
}

function MayiControl({game,seat,blocked,send}:{game:OnlineGame;seat:number;blocked:boolean;send:(intent:Intent)=>void}){
 const [confirm,setConfirm]=useState(false);useEffect(()=>setConfirm(false),[game.revision]);
 useAreaPreview(game,seat,'mayi',confirm&&!blocked);
 const skill=game.actions.stage3?.mayi;if(!skill)return null;
 return confirm?<><div className="mayi-preview" role="status">治疗预览：{skill.targets.map(a=>`S${a+1} ${runtimeForVersion(game.version).characters[game.players[a].character].name}`).join('、')} 各回复1HP</div><button className="character-skill-button primary" disabled={blocked||!skill.available} onClick={()=>{setConfirm(false);send({type:'skill',kind:'mayi'});}}>确认樱岛麻衣 · 3 AP</button><button onClick={()=>setConfirm(false)}>取消治疗</button></>:<button className="character-skill-button" disabled={blocked||!skill.available} onClick={()=>setConfirm(true)}>樱岛麻衣 · 3 AP</button>;
}
function EscapeControl({game,blocked,send}:{game:OnlineGame;blocked:boolean;send:(intent:Intent)=>void}){
 const [region,setRegion]=useState('');useEffect(()=>setRegion(''),[game.revision]);useAreaPreview(game,game.active,'escape',Boolean(region)&&!blocked);const skill=game.actions.stage3?.escape;if(!skill)return null;
 return <><label className="stage3-direction">逃生地区 <select aria-label="逃生演习目标地区" value={region} disabled={blocked||!skill.available} onChange={e=>setRegion(e.target.value)}><option value="">请选择地区</option>{skill.regions.map(r=><option key={r} value={r}>{r}</option>)}</select></label><button className="character-skill-button" disabled={blocked||!skill.available||!skill.regions.includes(region)} onClick={()=>send({type:'skill',kind:'escape',region})}>{skill.used?'逃生演习 · 本回合已使用':'逃生演习 · 2 AP'}</button></>;
}
function TenacityControl({game,blocked,send}:{game:OnlineGame;blocked:boolean;send:(intent:Intent)=>void}){
 const [amount,setAmount]=useState('0'),c=game.choice!;useEffect(()=>setAmount('0'),[c.id]);
 return <><span>坚韧：每少 1 点生命上限，就能少掉 1 点血。上限至少要留 1 点，30秒超时不抵挡。</span><label>抵挡点数 <select aria-label="坚韧抵挡点数" value={amount} disabled={blocked} onChange={e=>setAmount(e.target.value)}>{Array.from({length:(c.count??0)+1},(_,n)=><option key={n} value={n}>{n}</option>)}</select></label><button className="primary" disabled={blocked} onClick={()=>send({type:'choose',choice:c.id,option:amount})}>确认坚韧</button></>;
}
function ExecuteControl({game,selected,blocked,send}:{game:OnlineGame;selected:string|null;blocked:boolean;send:(intent:Intent)=>void}){
 const [target,setTarget]=useState(''),skill=game.actions.stage3!.execute!;useEffect(()=>setTarget(''),[game.revision]);
 useSeatPreview(blocked?'':target,false);
 return <><label>斩杀目标 <select aria-label="斩杀目标" value={target} disabled={blocked||!skill.available} onChange={e=>setTarget(e.target.value)}><option value="">选同一区域只剩 1～2 点血的人</option>{skill.targets.map(a=><option key={a} value={a}>S{a+1} · {game.players[a].hp}HP</option>)}</select></label><button className="character-skill-button" disabled={blocked||!skill.available||!selected||target===''||!skill.targets.includes(Number(target))} onClick={()=>send({type:'skill',kind:'execute',card:selected!,target:Number(target)})}>{skill.used?'斩杀 · 本回合已使用':'弃选中手牌 · 斩杀 · 0 AP'}</button></>;
}

function FreezeControl({game,blocked,send}:{game:OnlineGame;blocked:boolean;send:(intent:Intent)=>void}){
 const [target,setTarget]=useState(''),skill=game.actions.stage3?.freeze;useEffect(()=>setTarget(''),[game.revision]);
 useSeatPreview(blocked?'':target,false);
 if(!skill)return null;
 return <div className="character-skill-control"><label>冰封之力目标 <select aria-label="冰封之力目标" value={target} disabled={blocked||!skill.available} onChange={e=>setTarget(e.target.value)}><option value="">请选择角色</option>{skill.targets.map(a=><option key={a} value={a}>S{a+1} · {runtimeForVersion(game.version).characters[game.players[a].character].name}</option>)}</select></label><button className="character-skill-button" disabled={blocked||!skill.available||target===''||!skill.targets.includes(Number(target))} onClick={()=>send({type:'skill',kind:'freeze',target:Number(target)})}>{skill.remaining?`冰封之力 · 再轮到你 ${skill.remaining} 次就能用`:'冰封之力 · 2 AP'}</button></div>;
}

function CooperateControl({game,seat,blocked,send}:{game:OnlineGame;seat:number;blocked:boolean;send:(intent:Intent)=>void}){
 const [target,setTarget]=useState(''),[cards,setCards]=useState<string[]>([]),skill=game.actions.stage3!.cooperate!,hand=game.players[seat].hand??[];
 useSeatPreview(blocked?'':target,true);
 useEffect(()=>{setTarget('');setCards([]);},[game.revision]);
 const limit=target===''?hand.length:game.players[Number(target)].handCount;
 if(skill.used)return <button className="character-skill-button" disabled>南南合作 · 本回合已使用</button>;
 return <div className="cooperate-control"><label>南南合作目标 <select aria-label="南南合作目标" value={target} disabled={blocked||!skill.available} onChange={e=>{setTarget(e.target.value);setCards([]);}}><option value="">请选择角色</option>{skill.targets.map(a=><option key={a} value={a}>S{a+1} · {runtimeForVersion(game.version).characters[game.players[a].character].name} · {game.players[a].handCount}张手牌</option>)}</select></label><div className="cooperate-cards" role="group" aria-label="南南合作交出的手牌">{hand.map(card=><button key={card} className="character-skill-button" aria-pressed={cards.includes(card)} disabled={blocked||!skill.available||target===''||!cards.includes(card)&&cards.length>=limit} onClick={()=>setCards(old=>old.includes(card)?old.filter(c=>c!==card):[...old,card])}>{cards.includes(card)?'✓ ':''}{cardForVersion(definitionId(card),game.version).name} · {card.split('#')[1]}</button>)}</div><button className="character-skill-button primary" disabled={blocked||!skill.available||target===''||!skill.targets.includes(Number(target))||!cards.length||cards.length>limit} onClick={()=>send({type:'skill',kind:'cooperate',target:Number(target),cards})}>{skill.used?'南南合作 · 本回合已使用':`南南合作 · 交换${cards.length}张 · 0 AP`}</button></div>;
}

function RenControl({game,blocked,send}:{game:OnlineGame;blocked:boolean;send:(intent:Intent)=>void}){
 const [target,setTarget]=useState(''),skill=game.actions.stage3?.ren;useEffect(()=>setTarget(''),[game.revision]);
 useSeatPreview(blocked?'':target,false);
 if(!skill)return null;
 return <div className="character-skill-control ren-control"><label>化学金牌教练目标 <select aria-label="化学金牌教练目标" value={target} disabled={blocked||!skill.available} onChange={e=>setTarget(e.target.value)}><option value="">选同一区域或相邻区域的人</option>{skill.targets.map(a=><option key={a} value={a}>S{a+1} · {runtimeForVersion(game.version).characters[game.players[a].character].name} · 第{skill.attempts[a]+1}次</option>)}</select></label><button className="character-skill-button" disabled={blocked||!skill.available||target===''||!skill.targets.includes(Number(target))} onClick={()=>send({type:'skill',kind:'ren',target:Number(target)})}>{skill.used?'化学金牌教练 · 本回合已使用':'化学金牌教练 · 0 AP'}</button></div>;
}
