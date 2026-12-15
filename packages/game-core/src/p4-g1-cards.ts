import {g4ActionTurn} from './p4-g4-state';
import {hasP4G1Rules} from '../../game-data/src/p4-gods';
import {runtimeForVersion} from '../../game-data/src/index';
import type {Command,GameState,Task} from './types';
import {stage3AttackTargets,type Stage3Ports} from './stage3-engine';
import {beginCard,type PendingCard,type CardStackState} from './stage3-card-stack';
import {attackEquipmentEffect,type ResourceState} from './stage3-resources';
import {withExposedJj} from './stage3-roles';
import {onBoard} from './stage4-board';
import {detachReclaimedEquipment} from './stage4-equipment';
import {hActiveAllowed} from './p3-h-active';
import {northTargets} from './playtest';
import {discardCards} from './exercise';
import {dPay} from './p3-d';
import {p4CCardPaid} from './p4-c';
import {g1Banned} from './p4-g1';

import {g3EffectiveBread} from './p4-g3-state';
import {g3Part,g3Virtual} from './p4-g3-cards';
const labels:Readonly<Record<string,string>>={'god-006':'帝汶','god-009':'外星','god-010':'搏击操'};
const need=(value:unknown,message:string):void=>{if(!value)throw Error(message);};
const task=(action:string,serial:number):Task=>({kind:'stage3',action,serial});
function eligible(s:GameState,c:PendingCard,a:number):boolean {
 const label=labels[s.players[a].character];
 return Boolean(label&&onBoard(s,a)&&runtimeForVersion(s.version).cardTags[c.definition]?.includes(label)&&
  !(a===c.actor&&a===s.active&&s.p4!.g1!.selfReclaims[a].includes(c.card)));
}

/** One offer per physical submission. A second logical copy inherits only
 * declarations, not the original copy's response or counter results. */
export function g1SubmissionTasks(s:GameState,c:PendingCard):Task[] {
 if(!hasP4G1Rules(s.version))return [];
 const declarations=s.p4!.g1!.declarations;
 if(g3Part(c)===2){
  const declaration=declarations.find(d=>d.card===c.card);
  if(declaration)c.cancelled=[...declaration.accepted];
  return [];
 }
 const actors=s.order.filter(a=>eligible(s,c,a)&&(!g3Virtual(c)||a!==c.actor));
 if(!actors.length)return [];
 if(!g3Virtual(c))declarations.push({serial:c.serial,card:c.card,actor:c.actor,accepted:[]});
 return actors.map(actor=>({...task('g1-claim',c.serial),actor}));
}

export function g1ClaimTask(s:GameState,c:PendingCard,a:number,now:number,p:Stage3Ports){
 if(hasP4G1Rules(s.version)&&eligible(s,c,a))p.select(s,'god-reclaim',a,now,{source:c.actor,data:{card:c.card}});
}

export function reclaim(s:GameState,cmd:Extract<Command,{type:'choose'}>):void {
 const choice=s.choice,c=s.cardStack?.stack.at(-1);
 if(!hasP4G1Rules(s.version)||choice?.kind!=='god-reclaim'||!c||choice.actor!==cmd.actor||choice.id!==cmd.choice||
    choice.source!==c.actor||(choice.data as {card:string})?.card!==c.card)throw Error('神牌回收窗口已过期');
 if(g3Virtual(c)){
  // A future second matching role can ignore its own portion, never gain a card.
  need(cmd.actor!==c.actor&&eligible(s,c,cmd.actor),'当前无法声明无视');
  if(cmd.accept)c.cancelled.push(cmd.actor);
  return;
 }
 const declaration=s.p4!.g1!.declarations.find(d=>d.serial===c.serial&&d.card===c.card);
 if(!declaration||declaration.accepted.includes(cmd.actor)||!eligible(s,c,cmd.actor))throw Error('当前无法声明回收');
 if(cmd.accept){declaration.accepted.push(cmd.actor);c.cancelled.push(cmd.actor);}
}

/** Resolve ownership only after the last logical copy leaves the stack.
 * Keep the original discard/installation callbacks, including equipment loss. */
export function g1CloseCard(s:GameState,c:PendingCard,abortedRepeat=false):void {
 if(!hasP4G1Rules(s.version)||g3Virtual(c)||g3Part(c)===1&&!abortedRepeat)return;
 const g=s.p4!.g1!,index=g.declarations.findIndex(d=>d.card===c.card);
 if(index<0)return;
 const owner=g.declarations.splice(index,1)[0].accepted[0];
 if(owner===undefined||!onBoard(s,owner))return;
 need(!s.cardStack!.stack.some(p=>p.card===c.card)&&!s.resolving.includes(c.card),'神牌实体仍在结算');
 const losses=detachReclaimedEquipment(s,c.card);
 const locations=[s.discard,...s.players.map(player=>player.hand)].filter(zone=>zone.includes(c.card));
 need(locations.length===1,'神牌回收实体归属异常');
 locations[0].splice(locations[0].indexOf(c.card),1);
 s.players[owner].hand.push(c.card);
 if(owner===c.actor&&owner===s.active)g.selfReclaims[owner].push(c.card);
 s.queue.unshift(...losses);
}

export function imagineAction(s:GameState,actor:number):{available:boolean,targets:number[]} {
 const user=s.players[actor];
 if(!hasP4G1Rules(s.version)||user?.character!=='god-010'||s.phase!=='action'||s.choice||s.active!==actor||
  !onBoard(s,actor)||!hActiveAllowed(s,actor)||g3EffectiveBread(s,actor)||s.p4!.g1!.imagineTurn===g4ActionTurn(s)||
  !user.hand.length||user.ap<2||g1Banned(s,actor,'basic-004'))return {available:false,targets:[]};
 const targets=stage3AttackTargets(s,actor,'basic-004',false,true);
 return {available:targets.length>0,targets};
}

export function imagine(s:GameState,cmd:Extract<Command,{type:'skill'}>,now:number,p:Stage3Ports):void {
 const {actor,cards=[],targets=[]}=cmd,action=imagineAction(s,actor),user=s.players[actor];
 need(cmd.kind==='imagine'&&action.available,'想象一下当前不可用');
 need(Array.isArray(cards)&&cards.length>=1&&new Set(cards).size===cards.length&&cards.every(c=>user.hand.includes(c)),'想象一下须弃置不同的本人手牌');
 need(Array.isArray(targets)&&targets.length>=1&&targets.length<=3&&new Set(targets).size===targets.length&&targets.every(a=>action.targets.includes(a)),'想象一下目标不合法');
 const st=s as GameState&ResourceState&CardStackState,power=cards.length+1,definition=power===2?'basic-004':'basic-005';
 const effect=attackEquipmentEffect(st,actor,definition,{origin:'role-active',actor,faction:user.faction,roleModifiers:[{actor,kind:'conversion'}]});
 const exposed=withExposedJj(st,actor,definition,northTargets(st,targets),effect);
 northTargets(st,exposed.targets);
 dPay(s,actor,2);
 user.hand=user.hand.filter(c=>!cards.includes(c));
 discardCards(s,cards);
 s.p4!.g1!.imagineTurn=g4ActionTurn(st);
 s.clock={remaining:60000,since:now};
 // Empty card denotes a logical event only; no material enters resolving.
 const pending=beginCard(st,actor,'',definition,exposed.targets,exposed.effect,now,null,1,power);
 p4CCardPaid(s,pending,2);
 user.attacks++;
 p.emit(s,'play',`S${actor+1} 想象一下：弃${cards.length}张牌，支付2AP，发动搏击操${power}`,{actor,targets:exposed.targets});
 s.phase='resolving';
 s.queue.unshift(task('counter',pending.serial),task('continue',pending.serial));
}
