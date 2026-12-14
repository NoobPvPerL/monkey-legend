import {useState} from 'react';
import {cardForVersion,definitionId,hasP4G3Rules,runtimeForVersion} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame} from '../../../packages/online/src/protocol';
import Dialog from './Dialog';

type Props={game:OnlineGame;seat:number;blocked:boolean;send:(intent:Intent)=>void};
export function G3Rules({game}:{game:OnlineGame}){
 if(!hasP4G3Rules(game.version))return null;
 return <div className="g3-rules"><h4>第三批神牌</h4>
  <p>6-BA 强制不跳过硬性免疫和资格；直接牌伤绕过两层盾。始祖最高球只保命中，不绕盾、不附加伤害。</p>
  <p>Jerry 只改活对手的明确判定，不能改曦拼点、步数或无骰的强制命中。陨落留下的背景没有玩法效果。</p>
  <p>风暴使全图成为有效水域，区域、毒区、轰炸和课程保留。陆用坐骑仍占原装备槽但暂停生效。章鱼可以选择全程留水的免费基础移动，上岸仍需按常规行动。</p>
 </div>;
}
export function G3MapBadges({game}:{game:OnlineGame}){
 if(!hasP4G3Rules(game.version))return null;
 return <>{game.g3?.flooded&&<span className="g3-map-tag" title="全图为有效水域，区域及毒区照旧">风暴 · 全图水域</span>}{game.g3?.jerryBackdrop&&<span className="g3-map-tag" title="视觉背景，不影响判定范围或游戏规则">灾厄洪流 · 仅背景</span>}</>;
}

export const g3ChoiceLabels={
 'g3-jerry':'灾厄洪流：选择最终判定点',
 'g3-octopus':'八爪：选择等距改向或按原路线',
 'g3-six-move':'选择正交单格免费移动',
 'g3-swing':'一起摇摆：最多选择三名同行者',
 'g3-barrage':'陨落：选定躲避球受领顺序',
 'g3-barrage-continue':'继续陨落躲避球',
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
  return <><span>{title}{typeof owner==='number'?' · S'+(owner+1):''}{data?.reason?' · '+data.reason:''}；放弃沿原判定链继续。</span>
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
 if(c.kind==='g3-barrage-continue')return <><span>剩余躲避球已出资。继续不会再扣牌或 AP。</span><button disabled={blocked} onClick={()=>pick({accept:true})}>继续发球</button><button disabled={blocked} onClick={()=>pick({accept:false})}>结束发球并清算</button></>;
 if(c.kind==='g3-abandon'){
  const cards=(c.cards??[]).filter(id=>hand.includes(id)),count=c.count??0;
  return <><span>{title} · 已选 {discard.length}/{count}</span>
   <div className="g3-compact-pick" role="group" aria-label="自暴自弃合法弃牌">{cards.map((id,i)=><button key={id} disabled={blocked} aria-pressed={discard.includes(id)} onClick={()=>setDiscard(s=>unique(s,id,count))}>
    {i+1} · {cardForVersion(definitionId(id),game.version).name}</button>)}</div>
   <button className="primary" disabled={blocked||discard.length!==count||discard.some(id=>!cards.includes(id))} onClick={()=>pick({cards:discard})}>确认弃置 {count} 张</button></>;
 }
 const chars=runtimeForVersion(game.version).characters,targets=c.targets??[],barrage=c.kind==='g3-barrage';
 return <><span>{title}{barrage?'；按选择顺序寻找仍合法的敌席，超时用默认顺序。':'。按实际执行的路线或位移向量，合法者才移动。'}</span>
  <div className="g3-compact-pick" role="group" aria-label={title}>{targets.map(i=><button key={i} disabled={blocked} aria-pressed={picked.includes(i)} onClick={()=>setPicked(old=>unique(old,i,3))}>
   {barrage&&picked.includes(i)?'第'+(picked.indexOf(i)+1)+' · ':''}S{i+1} · {chars[game.players[i].character].name}</button>)}</div>
  <button className="primary" disabled={blocked||!picked.length||picked.some(i=>!targets.includes(i))} onClick={()=>pick({targets:picked})}>{barrage?'确认发球顺序':'确认同行'} · {picked.length} 人</button>
  <button disabled={blocked} onClick={()=>pick({targets:[]})}>{barrage?'放弃发球':'不同动'}</button></>;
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
   {open&&<Dialog title="霉运" className="g1-imagine g3-bad-luck" onClose={close}><p>弃 1 张自己的实体手牌，0 AP。合法十字敌席：{bad.targets.map(i=>'S'+(i+1)).join('、')||'无'}</p>
    <fieldset><legend>选择弃牌</legend><div className="g1-picker">{bad.cards.map((id,i)=><button key={id} aria-pressed={id===card} onClick={()=>setCard(v=>v===id?'':id)}><small>{i+1}</small>{cardForVersion(definitionId(id),game.version).name}</button>)}</div></fieldset>
    <footer><button className="primary" disabled={blocked||!bad.available||!bad.cards.includes(card)} onClick={()=>{send({type:'skill',kind:'g3-bad-luck',card});close();}}>确认弃牌并发动</button></footer>
   </Dialog>}
  </>}
 </>;
}
