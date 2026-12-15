import {useState} from 'react';
import {cardForVersion,definitionId} from '../../../packages/game-data/src/index';
import type {OnlineGame} from '../../../packages/online/src/protocol';
import {cardEffectDescription} from './card-effect-description';
import Dialog from './Dialog';

export default function CardEffectSummary({game,seat,card,asElbow=false,x=1}:{game:OnlineGame;seat:number;card:string;asElbow?:boolean;x?:number}){
 const [open,setOpen]=useState(false),effect=cardEffectDescription(game,seat,card,asElbow,x);
 const range=game.phase==='action'&&game.stage3?.c?.feather[seat]&&cardForVersion(definitionId(card),game.version).type==='attack'&&effect.name!=='肘击';
 const content=<><strong>{effect.name} · 本次{effect.cost}{effect.originalName?`（使用${effect.originalName}）`:''}</strong><p>{effect.text}</p>{range&&<p>手长：这次攻击不限距离。对方仍能免疫主动技能，所在区域禁用的牌也不能打。</p>}</>;
 return <section className="card-effect-summary" aria-label="本次卡牌效果">
  <div className="card-effect-inline">{content}</div><button aria-haspopup="dialog" className="card-effect-open" onClick={()=>setOpen(true)}>牌效与费用</button>
  {open&&<Dialog className="c-effect-dialog" title="本次卡牌效果" onClose={()=>setOpen(false)}>{content}<small>看牌时倒计时不会暂停。</small></Dialog>}
 </section>;
}
