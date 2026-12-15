import {p4PlayerText} from './p4-readable';
import {useState} from 'react';
import {cardForVersion,definitionId,hasP4G1Rules,hasP4G2Rules,hasP4G3Rules,hasP4G4Rules,enabledGodIdsForVersion,isP4PlayableGod,runtimeForVersion} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame,RoomSnapshot} from '../../../packages/online/src/protocol';
import Dialog from './Dialog';
import {roomPlayerCount} from './room-size';
import {G2Rules} from './P4GodsG2';
import {G4Rules} from './P4GodsG4';
import {G3Rules} from './P4GodsG3';
import {CURRENT_RULE_VERSION} from '../../../packages/online/src/version';
import {imagineBlockReason} from './p4-god-guards';

export function GodLobby({room,disabled,configure}:{room:RoomSnapshot;disabled:boolean;configure:(enabled:boolean)=>void}){
 if(room.status!=='lobby'&&room.status!=='finished')return null;
 if(roomPlayerCount(room)<4)return <section className="g1-lobby" data-enabled={false} aria-label="角色池">
  <span className="g1-seal" aria-hidden="true">神</span>
  <div><strong>普通角色池</strong><p>神牌混选仅限 4 人房。</p></div>
 </section>;
 // An old server omits this capability. Never treat omission as permission to configure.
 if(typeof room.godsEnabled!=='boolean')return null;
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
  <p>选到神牌后，你一开始属于中立阵营。选完课，点亮起的空陆地，就能决定从哪儿出发。技能要数某个阵营的人数时，只数还在场上的人，队友和对手都算。</p>
  <p>草帝汶能回收帝汶牌，猴二能回收外星牌，乔纳森能回收「搏击操」。你有 30 秒决定要不要无视这张牌，不花 AP，也不影响其他人。超时就算放弃。牌用完后，最先选择无视、而且还在场上的人拿走这张牌。虚拟牌只能无视，不能拿走。</p>
  <p>「传承」只会禁用还没打出的牌。普通复活不能解禁，用「洗澡」可以。但「洗澡」清不掉 May 留下的全图毒区。</p>
  <G2Rules game={game}/>
  <G3Rules game={game}/>
  <G4Rules game={game}/>
  {enabledGodIdsForVersion(game.version).map(id=>isP4PlayableGod(game.version,id)?<details key={id}><summary>{chars[id].name} · 神牌详情</summary>
   {p4PlayerText(id,chars[id].text).split('\n').map(line=><p key={line}>{line}</p>)}<img loading="lazy" src={'/references/'+id+'.png'} alt={chars[id].name+'原始牌面'}/>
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
  return <><span>{c.kind==='god-birth'?'点一块亮起的空陆地作为出生点。':'世界是多元的：点亮起的格子选出生点。'}</span>
   <button disabled={blocked||!first} onClick={()=>send({type:'choose',choice:c.id,cell:first})}>选择首个出生格</button></>;
 }
 if(c.kind!=='god-reclaim')return null;
 const card=(c.data as {card?:string}|undefined)?.card;
 const virtual=card==='';
 const title=virtual?'虚拟搏击操':card&&cardForVersion(definitionId(card),game.version)?.name;
 return <><span>{c.source!==undefined?'S'+(c.source+1)+' 使用':''}{title||'这张牌'}。你可以让它对你无效，其他人不受影响。{virtual?'这是虚拟牌，不能拿到手。':'牌用完后，最先选择无视且还在场上的人能拿到它。'}超时就算放弃。</span>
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
   <p>每回合一次。弃掉至少 1 张手牌，打出一张虚拟「搏击操」。每个目标扣的 AP 比你弃的牌数多 1 点。比如弃 2 张，每人扣 3 AP。AP 不够，差额会变成伤害。</p>
   <fieldset><legend>选择弃牌 · 已选 {cards.length} 张</legend>
    <div className="g1-picker">{hand.map((id,i)=><button key={id} aria-pressed={cards.includes(id)} disabled={blocked}
     onClick={()=>setCards(toggle(cards,id))}><small>{i+1}</small>{cardForVersion(definitionId(id),game.version).name}</button>)}</div>
   </fieldset>
   <fieldset><legend>选择目标 · {targets.length}/3</legend>
    <div className="g1-picker">{action.targets.filter(i=>i!==seat).map(i=><button key={i} aria-pressed={targets.includes(i)}
     disabled={blocked||targets.length>=3&&!targets.includes(i)} onClick={()=>setTargets(toggle(targets,i))}>
     <small>S{i+1}</small>{chars[game.players[i].character].name}</button>)}</div>
   </fieldset>
   <footer><span role="status">{reason??'弃 '+cards.length+' 张 · 每人扣 '+(cards.length+1)+' AP'}</span>
    <button className="primary" disabled={blocked||!!reason} onClick={()=>{send({type:'skill',kind:'imagine',cards,targets});close();}}>确认发动 · 2 AP</button>
   </footer>
  </Dialog>}
 </>;
}
