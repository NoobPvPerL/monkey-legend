import {useState} from 'react';
import {cardForVersion,hasP4G2Rules,runtimeForVersion} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame} from '../../../packages/online/src/protocol';
import Dialog from './Dialog';

type Props={game:OnlineGame;seat:number;blocked:boolean;send:(intent:Intent)=>void};
export function G2Shield({game,seat,detail=false,spectator=false}:{game:OnlineGame;seat:number;detail?:boolean;spectator?:boolean}){
 const p=game.players[seat];
 if(!hasP4G2Rules(game.version))return detail?<>{p.shield}</>:<span title={spectator?undefined:'护盾'}>◇ {p.shield}</span>;
 const fall=p.fallShield??0,total=p.effectiveShield??p.shield+fall;
 const text='普通盾 '+p.shield+'/2，陨落盾 '+fall+'，合计 '+total;
 return detail?<span className="g2-shield-details">{p.shield}/2 普通 + {fall} 陨落（共 {total}）</span>:
  <span className="g2-shield" title={text} data-effective-shield={total}>◇ {p.shield}{fall>0?'+'+fall:''}</span>;
}
export function G2Status({game,seat,detail=false}:{game:OnlineGame;seat:number;detail?:boolean}){
 if(!hasP4G2Rules(game.version))return null;
 const labels=[] as Array<[string,string]>;
 if(game.g2?.guards[seat]?.length)labels.push(['守','高唐守护神：替你挡住别人新加的负面效果。挡不住课程和掉血。']);
 if(game.g2?.silence[seat]?.length)labels.push(['封','封技：不能再发动角色和课程的主动技能。锁定技和已经发动的技能照常生效。']);
 if(game.g2?.skip[seat])labels.push(['跳','封印时间：下次轮到你时，整个回合都会跳过。']);
 if(!labels.length)return null;
 return detail?<p className="g2-status-detail">{labels.map(([symbol,text])=><span key={symbol}>{text}</span>)}</p>:
  <span className="g2-status" title={labels.map(([,text])=>text).join(' ')}>{labels.map(([symbol,text])=><b key={symbol} aria-label={text}>{symbol}</b>)}</span>;
}
export function G2Rules({game}:{game:OnlineGame}){
 if(!hasP4G2Rules(game.version))return null;
 return <div className="g2-rules">
  <h4>护盾、状态和拼点</h4>
  <p>普通盾最多 2 点。Strong哥给的陨落盾另算。受伤时，先扣陨落盾，再扣普通盾。真实伤害会直接扣血。</p>
  <p>「守」能挡住别人新加的负面效果，但挡不住课程和掉血，也不会清掉已有状态。「封」表示不能再发动主动技能。「跳」表示下个回合会被整个跳过。</p>
  <p>拼点时，大家能看见谁参加、掷了几点、谁赢了，看不见别人拿了哪些牌。曦掷 3 个骰子取最高点。同分的人最多重掷 3 次。最高分或最低分还有并列，就不转移手牌和 AP。</p>
 </div>;
}
const toggle=(old:number[],seat:number)=>old.includes(seat)?old.filter(s=>s!==seat):old.length<3?[...old,seat]:old;
function G2Targets({game,targets,picked,blocked,onPick}:{game:OnlineGame;targets:number[];picked:number[];blocked:boolean;onPick:(seat:number)=>void}){
 const chars=runtimeForVersion(game.version).characters;
 return <fieldset><legend>选择目标 · {picked.length}/3</legend><div className="g1-picker">{targets.map(i=><button key={i} aria-pressed={picked.includes(i)} disabled={blocked||picked.length>=3&&!picked.includes(i)} onClick={()=>onPick(i)}><small>S{i+1}</small>{chars[game.players[i].character].name}</button>)}</div></fieldset>;
}
export function G2Choice({game,seat,blocked,send}:Props){
 const [picked,setPicked]=useState<number[]>([]),[path,setPath]=useState('');
 const c=game.choice;
 if(!hasP4G2Rules(game.version)||!c||c.actor!==seat)return null;
 if(c.kind==='g2-echo'){
  const identity=(c.data as {identity?:string}|undefined)?.identity;
  const card=identity?.startsWith('card:')?cardForVersion(identity.slice(5) as Parameters<typeof cardForVersion>[0],game.version)?.name:null;
  return <><span>{c.source===undefined?'这张牌或主动技能':'S'+(c.source+1)+' 的'+(card??'主动技能')}就要对你生效了。要掷骰发动「你说」吗？这次只能掷一次。</span>
   <button className="primary" disabled={blocked} onClick={()=>send({type:'choose',choice:c.id,accept:true})}>你说 · 0 AP</button>
   <button disabled={blocked} onClick={()=>send({type:'choose',choice:c.id,accept:false})}>不回应</button></>;
 }
 if(c.kind==='g2-echo-move'){
  const paths=Object.entries(c.options??{});
  return <><label className="g2-path">你说 · 选一条走两步的路线，也可以不动 <select aria-label="你说两步路径" value={path} disabled={blocked} onChange={e=>setPath(e.target.value)}>
   <option value="">请选择路径</option>{paths.map(([key,steps])=><option key={key} value={key}>{steps.join(' → ')}</option>)}
   </select></label>
   <button className="primary" disabled={blocked||!Object.hasOwn(c.options??{},path)} onClick={()=>send({type:'choose',choice:c.id,option:path})}>确认两步 · 0 AP</button>
   <button disabled={blocked} onClick={()=>send({type:'choose',choice:c.id})}>原地不动</button></>;
 }
 if(c.kind!=='g2-xi-return')return null;
 return <><span>曦陨落了。选最多 3 个对手，送回各自的出生格。回不去的人留在原地。</span>
  <div className="g2-choices"><G2Targets game={game} targets={c.targets??[]} picked={picked} blocked={blocked} onPick={i=>setPicked(old=>toggle(old,i))}/></div>
  <button className="primary" disabled={blocked||!picked.length||picked.some(i=>!c.targets?.includes(i))} onClick={()=>send({type:'choose',choice:c.id,targets:picked})}>确认送回 {picked.length} 人</button>
  <button disabled={blocked} onClick={()=>send({type:'choose',choice:c.id,targets:[]})}>放弃陨落选择</button></>;
}
export function G2Skills({game,seat,blocked,send}:Props){
 const [open,setOpen]=useState<''|'seal'|'guard'|'contest'>(''),[picked,setPicked]=useState<number[]>([]);
 if(!hasP4G2Rules(game.version)||game.choice||game.phase!=='action'||game.active!==seat)return null;
 const a=game.actions.stage4,p=game.players[seat];
 const close=()=>{setOpen('');setPicked([]);};
 if(p.character==='god-013'&&(a?.g2Seal||a?.g2Guard)){
  const guard=open==='guard',projection=guard?a.g2Guard:a.g2Seal;
  return <>
   <button disabled={blocked||!a.g2Seal?.available} onClick={()=>setOpen('seal')}>封印时间 · 1 HP</button>
   <button disabled={blocked||!a.g2Guard?.available} onClick={()=>setOpen('guard')}>高唐守护神 · 1 HP</button>
   {open&&<Dialog title={guard?'高唐守护神':'封印时间'} className="g1-imagine g2-picker-dialog" onClose={close}>
    <p>{guard?'替队友挡住别人新加的负面效果，直到下次轮到你或你陨落。挡不住课程和掉血。':'让下列对手跳过下一个完整回合。'}</p>
    <p>扣自己 1 点血，不能用护盾抵，不花 AP。影响的人：{projection?.targets.map(i=>'S'+(i+1)).join('、')||'无'}</p>
    <footer><button className="primary" disabled={blocked||!projection?.available||p.hp<=1} onClick={()=>{send({type:'skill',kind:guard?'g2-guard':'g2-seal'});close();}}>确认支付 1 HP</button></footer>
   </Dialog>}
  </>;
 }
 const contest=a?.g2Contest;
 if(p.character!=='god-014'||!contest)return null;
 return <>
  <button disabled={blocked||!contest.available} onClick={()=>setOpen('contest')}>物化生年一 · {contest.cost} AP</button>
  {open&&<Dialog title="物化生年一" className="g1-imagine g2-picker-dialog" onClose={close}>
   <p>选 1 到 3 人和你拼点。你掷 3 个骰子取最高点，别人只掷 1 个。同分的人最多重掷 3 次。最高分拿走最低分的手牌和剩余 AP。最高或最低还有并列，就不转移。</p>
   <G2Targets game={game} targets={contest.targets.filter(i=>i!==seat)} picked={picked} blocked={blocked} onPick={i=>setPicked(old=>toggle(old,i))}/>
   <footer><span role="status">已选 {picked.length} 人 · 支付 {contest.cost} AP</span>
    <button className="primary" disabled={blocked||!contest.available||!picked.length||picked.some(i=>!contest.targets.includes(i))} onClick={()=>{send({type:'skill',kind:'g2-xi-contest',targets:picked});close();}}>确认拼点 · {contest.cost} AP</button>
   </footer>
  </Dialog>}
 </>;
}
