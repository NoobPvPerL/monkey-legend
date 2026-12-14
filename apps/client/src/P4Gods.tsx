import {useState} from 'react';
import {cardForVersion,definitionId,hasP4G1Rules,hasP4G2Rules,hasP4G3Rules,hasP4G4Rules,enabledGodIdsForVersion,isP4PlayableGod,runtimeForVersion} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame,RoomSnapshot} from '../../../packages/online/src/protocol';
import Dialog from './Dialog';
import {G2Rules} from './P4GodsG2';
import {G4Rules} from './P4GodsG4';
import {G3Rules} from './P4GodsG3';
import {CURRENT_RULE_VERSION} from '../../../packages/online/src/version';
import {imagineBlockReason} from './p4-god-guards';

export function GodLobby({room,disabled,configure}:{room:RoomSnapshot;disabled:boolean;configure:(enabled:boolean)=>void}){
 // An old server omits this capability. Never treat omission as permission to configure.
 if(typeof room.godsEnabled!=='boolean'||(room.status!=='lobby'&&room.status!=='finished'))return null;
 const enabled=room.godsEnabled,host=room.status==='lobby'&&room.role!=='spectator'&&room.host===room.memberId;
 const version=room.game?.version??room.draft?.catalogVersion??CURRENT_RULE_VERSION,g2=hasP4G2Rules(version),g3=hasP4G3Rules(version),g4=hasP4G4Rules(version);
 return <section className="g1-lobby" data-enabled={enabled} aria-label="角色池">
  <span className="g1-seal" aria-hidden="true">神</span>
  <div><strong>{enabled?'神牌混选':'普通角色池'}</strong>
   <p>{enabled?(g4?'已加入十六张神牌。选角仍是三选一。':g3?'已加入十二张神牌。选角仍是三选一。':g2?'已加入八张神牌。选角仍是三选一。':'加入 May、草帝汶、猴二、乔纳森。每人仍是三选一。'):host?(g4?'开启后，16 张神牌加入选角池。更改后需重新准备。':g3?'开启后，12 张神牌加入选角池。更改后需重新准备。':g2?'开启后，8 张神牌加入选角池。更改后需重新准备。':'开启后，4 张神牌会加入选角池。更改后需重新准备。'):'本局不含神牌。'}</p>
  </div>
  {host?<button role="switch" aria-checked={enabled} aria-label="神牌混选" disabled={disabled}
    onClick={()=>configure(!enabled)}><i aria-hidden="true"/>{enabled?'已开启':'已关闭'}</button>
   :<small>{enabled?'已开启':'已关闭'}</small>}
 </section>;
}

export function GodRules({game}:{game:OnlineGame}){
 if(!hasP4G1Rules(game.version))return null;
 const chars=runtimeForVersion(game.version).characters;
 return <section className="g1-rules"><h3>神牌混选</h3>
  <p>神牌初始阵营为中立，选课后在高亮空陆地选择出生点。阵营计数只看当下存活在图的角色，队友和对手都算。</p>
  <p>匹配实体牌时，30 秒内可免费声明无视对自己的效果，其他目标照常结算。整张牌结算完，仍存活在图的首位有效声明者回收实体。超时放弃，虚拟牌无实体可取。</p>
  <p>传承只限制后续提交，普通复活不解除。洗澡可以清除本人禁牌，不能清除全图永久毒区。</p>
  <G2Rules game={game}/>
  <G3Rules game={game}/>
  <G4Rules game={game}/>
  {enabledGodIdsForVersion(game.version).map(id=>isP4PlayableGod(game.version,id)?<details key={id}><summary>{chars[id].name} · 神牌详情</summary>
   <p>{chars[id].text}</p><img loading="lazy" src={'/references/'+id+'.png'} alt={chars[id].name+'原始牌面'}/>
  </details>:null)}
 </section>;
}

export function GodBans({game,seat}:{game:OnlineGame;seat:number}){
 const bans=game.g1?.banned[seat];
 return hasP4G1Rules(game.version)&&bans?.length?<p className="g1-bans">传承 · 禁用{bans.join('、')}牌，可用洗澡解除。</p>:null;
}

interface ControlProps {game:OnlineGame;seat:number;blocked:boolean;send:(intent:Intent)=>void}
export function GodChoice({game,seat,blocked,send}:ControlProps){
 const c=game.choice;
 if(!hasP4G1Rules(game.version)||!c||c.actor!==seat)return null;
 if(c.kind==='god-birth'||c.kind==='h-birth'){
  const first=c.cells?.[0];
  return <><span>{c.kind==='god-birth'?'点击棋盘高亮的空陆地出生。':'世界是多元的：点击高亮出生格。'}</span>
   <button disabled={blocked||!first} onClick={()=>send({type:'choose',choice:c.id,cell:first})}>选择首个出生格</button></>;
 }
 if(c.kind!=='god-reclaim')return null;
 const card=(c.data as {card?:string}|undefined)?.card;
 const virtual=card==='';
 const title=virtual?'虚拟搏击操':card&&cardForVersion(definitionId(card),game.version)?.name;
 return <><span>{c.source!==undefined?'S'+(c.source+1)+' 使用':''}{title||'匹配牌'}。只无视对你的效果，{virtual?'无实体可取':'结算后回收'}，超时放弃。</span>
  <button className="primary" disabled={blocked||!title} onClick={()=>send({type:'choose',choice:c.id,accept:true})}>{virtual?'无视效果':'无视并回收'} · 0 AP</button>
  <button disabled={blocked} onClick={()=>send({type:'choose',choice:c.id,accept:false})}>{virtual?'放弃无视':'放弃回收'}</button></>;
}
function toggle<T>(items:T[],item:T){return items.includes(item)?items.filter(x=>x!==item):[...items,item];}

export function ImagineAction({game,seat,blocked,send}:ControlProps){
 const [open,setOpen]=useState(false),[cards,setCards]=useState<string[]>([]),[targets,setTargets]=useState<number[]>([]);
 const me=game.players[seat],action=game.actions.stage4?.imagine;
 if(!hasP4G1Rules(game.version)||me.character!=='god-010'||game.choice||game.active!==seat||!action)return null;
 const hand=me.hand??[],chars=runtimeForVersion(game.version).characters;
 const reason=imagineBlockReason(game,seat,cards,targets);
 const close=()=>{setOpen(false);setCards([]);setTargets([]);};
 return <>
  <button disabled={blocked||!action.available} onClick={()=>setOpen(true)}>想象一下 · 2 AP</button>
  {open&&<Dialog title="想象一下" className="g1-imagine" onClose={close}>
   <p>每回合一次。弃 X 张牌，打出虚拟搏击操 X+1。每名目标扣除对应 AP，不足部分扣生命。</p>
   <fieldset><legend>选择弃牌 · 已选 {cards.length} 张</legend>
    <div className="g1-picker">{hand.map((id,i)=><button key={id} aria-pressed={cards.includes(id)} disabled={blocked}
     onClick={()=>setCards(toggle(cards,id))}><small>{i+1}</small>{cardForVersion(definitionId(id),game.version).name}</button>)}</div>
   </fieldset>
   <fieldset><legend>选择目标 · {targets.length}/3</legend>
    <div className="g1-picker">{action.targets.filter(i=>i!==seat).map(i=><button key={i} aria-pressed={targets.includes(i)}
     disabled={blocked||targets.length>=3&&!targets.includes(i)} onClick={()=>setTargets(toggle(targets,i))}>
     <small>S{i+1}</small>{chars[game.players[i].character].name}</button>)}</div>
   </fieldset>
   <footer><span role="status">{reason??'弃 '+cards.length+' 张 · 搏击操 '+(cards.length+1)}</span>
    <button className="primary" disabled={blocked||!!reason} onClick={()=>{send({type:'skill',kind:'imagine',cards,targets});close();}}>确认发动 · 2 AP</button>
   </footer>
  </Dialog>}
 </>;
}
