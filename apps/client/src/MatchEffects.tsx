import {useEffect,useRef,useState} from 'react';
import {hasP4G1Rules,runtimeForVersion} from '../../../packages/game-data/src/index';
import type {RoomSnapshot} from '../../../packages/online/src/protocol';
import DiceQueue from './DiceRoll';

export default function MatchEffects({room,dealMatchId,enabled}:{room:RoomSnapshot;dealMatchId:string|null;enabled:boolean}) {
 const game=room.game!,catalog=runtimeForVersion(game.version);
 const dealt=useRef<string|null>(null);
 const [deal,setDeal]=useState(false);
 useEffect(()=>{
  // G1 starts the match at birth selection. No hand exists before the last spawn.
  const spawning=hasP4G1Rules(game.version)&&(game.choice?.kind==='god-birth'||game.choice?.kind==='h-birth');
  if(!spawning&&dealMatchId===room.matchId&&dealt.current!==room.matchId){dealt.current=room.matchId;if(enabled)setDeal(true);}
 },[room.matchId,room.epoch,game.revision,enabled,dealMatchId]);
 useEffect(()=>{if(!enabled)setDeal(false);},[enabled]);
 useEffect(()=>{if(!deal)return;const timer=setTimeout(()=>setDeal(false),1200);return()=>clearTimeout(timer);},[deal]);
 return <div className="match-effects c-match-effects" aria-live="polite">
  {enabled&&<DiceQueue key={`${room.matchId}:${room.epoch}:${room.seat}`} events={game.events}/>}
  {deal&&<div className="deal-effect"><strong>角色已分配 · 正在发牌</strong><div>{game.players.map((player,index)=><div className="deal-card" data-seat={player.seat} style={{animationDelay:`${index*100}ms`}} key={player.seat}><span>{room.members[player.seat]?.name}</span><b>{catalog.characters[player.character].name}</b><small>手牌 {player.handCount} 张</small></div>)}</div><button onClick={()=>setDeal(false)}>跳过动画</button></div>}
 </div>;
}
