import {hasP3HRules} from '../../game-data/src/index';
import type {GameState,Task} from './types';
import type {HCooperation} from './p3-h-links';
import type {HRenState} from './p3-h-ren';
export const hEnabled=hasP3HRules;
export function hChoiceLabel(kind:string):string{return ({'g4-awaken':'Q博：归零觉醒','g4-reload':'Q博：绝对蒙的','g4-howl-rescue':'嚎：临危恢复','g4-howl-push':'howl：选择震开方向','g4-token-place':'生活委员：放置棋子','g4-token-move':'生活委员：移动棋子','g4-token-replace':'生活委员：补放棋子','g4-elbow-first':'牢：选择连肘目标','g4-elbow-next':'连肘：选择新目标','g4-elbow-push':'连肘：选择撞位','g3-jerry':'灾厄洪流','g3-octopus':'八爪','g3-six-move':'比较强势的技能：可移动一格','g3-swing':'一起摇摆：选择同动角色','g3-abandon':'自暴自弃：选择弃牌','g3-barrage':'始祖奶龙陨落：按顺序选目标','g3-barrage-continue':'始祖奶龙陨落：继续投球','g2-echo':'你说','g2-echo-move':'你说：选择两步路线','g2-xi-return':'曦：选择回到出生格的对手','god-birth':'神牌：选择出生格','god-reclaim':'神牌：无视并回收','dadiwen-ap':'语汶：免费获得2AP','h-equip-draw':'装备哥：成功安装后摸1','h-small':'小：跨过角色判定','h-birth':'世界是多元的：选择出生格','h-respect':'respect：选择驱逐落点','h-ren-retreat':'做自己喜欢的教育','h-ren-back':'教育：选择后退方向','h-ren-expel':'厌蠢：选择移出地区','h-ren-gear':'化学金牌教练：选择装备替换','h-cooperate':'南南合作：选择等量交换手牌','h-attract':'组织部部长','h-reroll':'狂叫','h-six':'6：免费摸牌','h-circle-pay':'画圆：支付1AP越界'} as Record<string,string>)[kind]??kind;}
export interface P3HState {
 frozenBy:(number|null)[];freezeReadyAt:number[];
 lowest:boolean[];pendingTurns:number[];extraReturn:{cursor:number;queue:Task[]}|null;
 rerollRoots:Record<string,boolean>;
 circles:{id:string;actor:number;regions:string[]}[];circleUsed:boolean[];circlePermissions:Record<string,boolean>;
 cooperation?:HCooperation;
 ren?:HRenState;
 birth?:(string|null)[];smallSeen?:Record<string,boolean>;
 sharedWatches?:Record<string,Record<number,{current:string|null;previous:string|null}>>;
}
export function initialHState():P3HState{return {frozenBy:[null,null,null,null],freezeReadyAt:[0,0,0,0],lowest:[false,false,false,false],pendingTurns:[],extraReturn:null,rerollRoots:{},circles:[],circleUsed:[false,false,false,false],circlePermissions:{}};}
export function hState(s:GameState):P3HState{if(!s.stage3?.h)throw Error('H批状态缺失');return s.stage3.h;}
/** Observe actual HP transitions, including healing and deaths of other roles. */
export function hObserveHp(s:GameState,initial=false){
 if(!hEnabled(s.version))return;const h=hState(s),living=s.players.filter(q=>q.hp>0),min=Math.min(...living.map(q=>q.hp));
 for(const q of s.players){const low=q.hp>0&&q.hp===min;if(!initial&&q.character==='character-015'&&low&&!h.lowest[q.seat]&&q.seat!==s.active&&!h.pendingTurns.includes(q.seat))h.pendingTurns.push(q.seat);h.lowest[q.seat]=low;}
}
