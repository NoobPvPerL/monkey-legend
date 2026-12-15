import {hasP4G3Rules} from '../../game-data/src/p4-gods';
import {g3Part,g3Virtual,type G3Card} from './p4-g3-cards';
import {g2CardSource,g2CloseCard} from './p4-g2-recipient';
import type {G2Source} from './p4-g2-state';
import {hasP4G1Rules} from '../../game-data/src/p4-gods';
import {g1Banned} from './p4-g1';
import {hasP4DRules} from '../../game-data/src/p4-courses';
import {hActiveAllowed} from './p3-h-active';
import {gNow} from './p3-g-dice';
import {gLogical} from './p3-g-cards';
import {gBeginPair} from './p3-g-equipment';
import type {GLogicalCard} from './p3-g-cards';
import {fCastHeal} from './p3-f';
import type {GameState} from './types';
import {cMarkCard} from './p3-c';
import {discardCards} from './exercise';
import {hasPlaytestRules,runtimeForVersion} from '../../game-data/src/index';
import type {EquipmentSource,ResourceState} from './stage3-resources';
import type {Direction} from './stage3-roles';
export interface PendingCard {
 g3?:G3Card;
 g1Power?:number;
 g2?:{source:G2Source;checked:boolean;responseTarget?:number;recheck?:number[];denied?:number[]};
 g2Elbows?:Record<string,G2Source>;
 p4d?:{root:number};
 p4c?:{root:number;scanned:boolean};
 g?:GLogicalCard;
 gSubmitted?:boolean;gCounterOffered?:boolean;
 fTargetsDone?:boolean;
 cFood?:boolean;
 serial:number;actor:number;card:string;definition:string;targets:number[];effect:EquipmentSource;
 cancelled:number[];elbows:number[];countered:boolean;counter:{actor:number;deadline:number}|null;
 responseTo:number|null;responseActor:number|null;
 converted?:boolean;pushDirection?:Direction;replacement?:string;installed?:boolean;
 pursuits?:number[];
 stage4?:{x?:number;dodge?:boolean;counter?:'tactic'|'jianmin'|'food';counterEffective?:boolean;counterOffered?:boolean;
 region?:string;guessDie?:number;officeExempt?:number[];take?:'hand'|'equipment';item?:string;copy?:string;interrupt?:boolean;resumePhase?:'moving'|'action';finishBoundary?:'next'|'round-next';cardTeam?:string};
}
export interface CardStack {serial:number;stack:PendingCard[]}
export interface CardStackState extends ResourceState {cardStack:CardStack;resolving:string[]}
const need=(v:unknown,message:string):void=>{if(!v)throw Error(message);};
export const initialCardStack=():CardStack=>({serial:0,stack:[]});
export function currentCard(s:CardStackState):PendingCard {const card=s.cardStack.stack.at(-1);need(card,'没有待结算卡牌');return card!;}
export function beginCard(s:CardStackState,actor:number,card:string,definition:string,targets:number[],effect:EquipmentSource,at:number,responseTo:number|null=null,logicalCopy:1|2=1,g1Power?:number,g3?:G3Card):PendingCard {
 at=gNow(s as unknown as GameState,at);
 need(Number.isFinite(at)&&at>=0,'卡牌窗口时钟无效');if(g3?.virtual)need(hasP4G3Rules(s.version)&&card===''&&g3.death&&definition==='basic-009'&&s.players[actor].hp===0&&s.players[actor].character==='god-012','陨落虚拟球无效');
 else if(g1Power===undefined)need(s.resolving.includes(card)&&!s.cardStack.stack.some(c=>c.card===card),'待结算实体牌无效');
 else need(hasP4G1Rules(s.version)&&s.players[actor]?.character==='god-010'&&card===''&&Number.isSafeInteger(g1Power)&&g1Power>=2&&definition===(g1Power===2?'basic-004':'basic-005')&&responseTo===null&&!s.cardStack.stack.length,'虚拟搏击操无效');
 if(logicalCopy===1)need(!g1Banned(s,actor,definition),'传承：不能提交此身份牌');
 if(responseTo!==null)need(currentCard(s).serial===responseTo&&!currentCard(s).counter,'父牌尚不可响应');
 const easy=s.players.find(p=>p.hp>0&&p.character==='character-002'&&p.ap>=1&&hActiveAllowed(s,p.seat));
 cMarkCard(s,actor);
 const g=gLogical(s,actor,targets,logicalCopy);if(g&&runtimeForVersion(s.version!).cards[definition as keyof ReturnType<typeof runtimeForVersion>['cards']].type==='equipment')gBeginPair(s,card);const pending:PendingCard={...(g3?{g3}:{}),...(g1Power===undefined?{}:{g1Power}),...(g?{g}:{}),serial:++s.cardStack.serial,actor,card,definition,targets:[...targets],effect:structuredClone(effect),cancelled:[],elbows:[],countered:false,counter:easy?{actor:easy.seat,deadline:at+(hasPlaytestRules(s.version)?30000:10000)}:null,responseTo,responseActor:responseTo===null?null:actor};if(hasP4DRules(s.version))pending.p4d={root:pending.serial};if((s as unknown as GameState).p4?.g2)pending.g2={source:g2CardSource(pending),checked:false,...(responseTo!==null&&['basic-002','basic-028'].includes(definition)?{responseTarget:currentCard(s).actor}:{})};s.cardStack.stack.push(pending);if(!g3?.death&&g3?.copy!==2)fCastHeal(s as unknown as GameState,actor,definition);return pending;
}
export function counterCard(s:CardStackState,actor:number,accept:boolean,at:number,roll:()=>number):{attempted:boolean;roll:number|null;cancelled:boolean;done:boolean}{
 const pending=currentCard(s),window=pending.counter;need(window&&window.actor===actor,'不是当前反制者');
 need(at<=window!.deadline,'反制窗口已过期');
 if(!accept||at===window!.deadline||!hActiveAllowed(s,actor)){pending.counter=null;return {attempted:false,roll:null,cancelled:false,done:true};}
 const p=s.players[actor];need(p.hp>0&&p.character==='character-002'&&p.ap>=1,'反制费用不足');
 const die=roll();need(Number.isInteger(die)&&die>=1&&die<=6,'反制骰子无效');p.ap--;
 pending.countered=die>=3;if(pending.countered||p.ap===0)pending.counter=null;
 return {attempted:true,roll:die,cancelled:pending.countered,done:pending.counter===null};
}
export function closePending(s:CardStackState):PendingCard {
 const pending=currentCard(s);need(!pending.counter,'反制尚未结束');
 if(pending.responseTo!==null){
  const parent=s.cardStack.stack.at(-2);need(parent?.serial===pending.responseTo,'响应父牌已过期');
  if(!pending.countered&&!parent!.g3?.force){
   const cancelled=pending.cancelled.includes(parent!.actor),g2=pending.g2;
   // A G2 recipient's immunity/cancellation removes only the real AP/HP
   // recipient portion. A parry that affects the parent still resolves.
   if(!cancelled||g2?.denied?.includes(parent!.actor)&&['basic-002','basic-028'].includes(pending.definition))
    if(pending.stage4?.counter){if(pending.stage4.counterEffective)parent!.countered=true;}
    else{const a=pending.responseActor!;if(!parent!.cancelled.includes(a))parent!.cancelled.push(a);
     if(pending.definition==='basic-002'&&!cancelled){parent!.elbows.push(a);if(g2)(parent!.g2Elbows??={})[a]=g2.source;}}
  }
 }
 s.cardStack.stack.pop();if(!g3Virtual(pending)&&g3Part(pending)!==1){s.resolving=s.resolving.filter(c=>c!==pending.card);discardCards(s,[pending.card]);}g2CloseCard(s as unknown as GameState,pending);return pending;
}
