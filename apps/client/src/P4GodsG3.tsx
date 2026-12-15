import {useState} from 'react';
import {cardForVersion,definitionId,hasP4G3Rules,runtimeForVersion} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame} from '../../../packages/online/src/protocol';
import Dialog from './Dialog';

type Props={game:OnlineGame;seat:number;blocked:boolean;send:(intent:Intent)=>void};
export function G3Rules({game}:{game:OnlineGame}){
 if(!hasP4G3Rules(game.version))return null;
 return <div className="g3-rules"><h4>命中、改点和水域</h4>
  <p>6-BA 掷出 1 点时，这张牌必中，直接伤害无视普通盾和陨落盾，但仍要看目标能不能选、是否免疫。始祖奶龙的首球可以必中，但不能穿盾，也不加伤害。</p>
  <p>Jerry 可以替同一行或同一列的对手指定判定点数。曦的拼点、移动步数和不掷骰就能命中的效果都不能改。他陨落后只换背景，不影响玩法。</p>
  <p>风暴过后，全图都是水，原来的区域、毒区、轰炸和课程都还在。陆地坐骑仍占装备栏，但暂时不能用。章鱼可以免费走水路，途中不能上岸。想上岸就选普通移动。</p>
 </div>;
}
export function G3MapBadges({game}:{game:OnlineGame}){
 if(!hasP4G3Rules(game.version))return null;
 return <>{game.g3?.flooded&&<span className="g3-map-tag" title="全图都是水，区域和毒区不变">风暴 · 全图水域</span>}{game.g3?.jerryBackdrop&&<span className="g3-map-tag" title="只换了背景，玩法不变">灾厄洪流 · 仅背景</span>}</>;
}

export const g3ChoiceLabels={
 'g3-jerry':'灾厄洪流：指定最终点数',
 'g3-octopus':'八爪：换条同样远的路线，或按原路走',
 'g3-six-move':'免费向上下左右走 1 格',
 'g3-swing':'一起摇摆：最多选择三名同行者',
 'g3-barrage':'陨落：选好先打谁、再打谁',
 'g3-barrage-continue':'陨落：继续发球',
 'g3-abandon':'自暴自弃：选择弃牌'
} as const;
export const g3ChoiceKind=(kind:string|undefined):kind is keyof typeof g3ChoiceLabels=>!!kind&&Object.hasOwn(g3ChoiceLabels,kind);
const unique=<T,>(old:T[],key:T,max:number)=>old.includes(key)?old.filter(x=>x!==key):old.length<max?[...old,key]:old;
export function G3Choice({game,seat,blocked,send}:Props){
 const [picked,setPicked]=useState<number[]>([]),[path,setPath]=useState(''),[discard,setDiscard]=useState<string[]>([]);
 const c=game.choice;
 if(!hasP4G3Rules(game.version)||!c||c.actor!==seat||!g3ChoiceKind(c.kind))return null;
 const title=g3ChoiceLabels[c.kind],pick=(data?:Omit<Extract<Intent,{type:'choose'}>,'type'|'choice'>)=>send({type:'choose',choice:c.id,...data});
 const hand=game.players[seat].hand??[];
 if(c.kind==='g3-jerry'){
  const options=Object.keys(c.options??{}).filter(k=>/^[1-6]$/.test(k)).sort();
  const data=c.data as {owner?:number;reason?:string}|undefined,owner=data?.owner;
  return <><span>{title}{typeof owner==='number'?' · S'+(owner+1):''}{data?.reason?' · '+data.reason:''}。选「不改判定」就按原来的规则继续。</span>
   <div className="g3-dice-picker" role="group" aria-label="Jerry 最终点数">{options.map(k=><button key={k} disabled={blocked} onClick={()=>pick({option:k})}>最终 {k}</button>)}</div><button disabled={blocked} onClick={()=>pick()}>不改判定</button></>;
 }
 if(c.kind==='g3-octopus'){
  const paths=Object.entries(c.options??{});
  return <><label className="g2-path">{title}{typeof c.source==='number'?' · S'+(c.source+1):''} <select aria-label="八爪等距候选" value={path} disabled={blocked} onChange={e=>setPath(e.target.value)}>
   <option value="">请选择</option>{paths.map(([id,cells])=><option key={id} value={id}>{cells.join(' → ')}</option>)}
  </select></label><button className="primary" disabled={blocked||!Object.hasOwn(c.options??{},path)} onClick={()=>pick({option:path})}>确认改向 · 0 AP</button><button disabled={blocked} onClick={()=>pick()}>按原路线</button></>;
 }
 if(c.kind==='g3-six-move')return <><span>{title} · 不占基础移动次数。</span>
  <div className="g3-dice-picker">{c.cells?.map(cell=><button key={cell} disabled={blocked} onClick={()=>pick({cell})}>{cell}</button>)}</div>
  <button disabled={blocked} onClick={()=>pick({cell:null})}>不移动</button></>;
 if(c.kind==='g3-barrage-continue')return <><span>剩下的球已经付过费了。继续发球不会再扣手牌或 AP。</span><button disabled={blocked} onClick={()=>pick({accept:true})}>继续发球</button><button disabled={blocked} onClick={()=>pick({accept:false})}>结束发球</button></>;
 if(c.kind==='g3-abandon'){
  const cards=(c.cards??[]).filter(id=>hand.includes(id)),count=c.count??0;
  return <><span>{title} · 已选 {discard.length}/{count}</span>
   <div className="g3-compact-pick" role="group" aria-label="自暴自弃合法弃牌">{cards.map((id,i)=><button key={id} disabled={blocked} aria-pressed={discard.includes(id)} onClick={()=>setDiscard(s=>unique(s,id,count))}>
    {i+1} · {cardForVersion(definitionId(id),game.version).name}</button>)}</div>
   <button className="primary" disabled={blocked||discard.length!==count||discard.some(id=>!cards.includes(id))} onClick={()=>pick({cards:discard})}>确认弃置 {count} 张</button></>;
 }
 const chars=runtimeForVersion(game.version).characters,targets=c.targets??[],barrage=c.kind==='g3-barrage';
 return <><span>{title}{barrage?'。先一直打第一个对手，不能再打时才换下一个。超时就按默认顺序发球。':'。大家从各自的位置照着你的方向和距离走，走不了就不动。'}</span>
  <div className="g3-compact-pick" role="group" aria-label={title}>{targets.map(i=><button key={i} disabled={blocked} aria-pressed={picked.includes(i)} onClick={()=>setPicked(old=>unique(old,i,3))}>
   {barrage&&picked.includes(i)?'第'+(picked.indexOf(i)+1)+' · ':''}S{i+1} · {chars[game.players[i].character].name}</button>)}</div>
  <button className="primary" disabled={blocked||!picked.length||picked.some(i=>!targets.includes(i))} onClick={()=>pick({targets:picked})}>{barrage?'确认发球顺序':'确认同行'} · {picked.length} 人</button>
  <button disabled={blocked} onClick={()=>pick({targets:[]})}>{barrage?'放弃发球':'不带人'}</button></>;
}
export function G3Skills({game,seat,blocked,send}:Props){
 const [open,setOpen]=useState(false),[card,setCard]=useState('');
 if(!hasP4G3Rules(game.version)||game.active!==seat||game.phase!=='action'||game.choice)return null;
 const a=game.actions.stage4;
 const bad=a?.g3BadLuck;
 const close=()=>{setOpen(false);setCard('');};
 return <>
  {a?.g3WaterWalk&&<button disabled={blocked} onClick={()=>send({type:'move',waterOnly:true})}>全程留水 · 0 AP</button>}
  {bad&&game.players[seat].character==='god-002'&&<>
   <button disabled={blocked||!bad.available} onClick={()=>setOpen(true)}>霉运 · 弃1张</button>
   {open&&<Dialog title="霉运" className="g1-imagine g3-bad-luck" onClose={close}><p>弃 1 张手牌，不花 AP。和你同一行或同一列的对手各受 1 点无视护盾的伤害。会被打到的人：{bad.targets.map(i=>'S'+(i+1)).join('、')||'无'}</p>
    <fieldset><legend>选择弃牌</legend><div className="g1-picker">{bad.cards.map((id,i)=><button key={id} aria-pressed={id===card} onClick={()=>setCard(v=>v===id?'':id)}><small>{i+1}</small>{cardForVersion(definitionId(id),game.version).name}</button>)}</div></fieldset>
    <footer><button className="primary" disabled={blocked||!bad.available||!bad.cards.includes(card)} onClick={()=>{send({type:'skill',kind:'g3-bad-luck',card});close();}}>确认弃牌并发动</button></footer>
   </Dialog>}
  </>}
 </>;
}
