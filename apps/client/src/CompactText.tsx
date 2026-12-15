import {useState} from 'react';
import {CHARACTERS} from '../../../packages/game-data/src/index';
import type {OnlineGame} from '../../../packages/online/src/protocol';

import type {ChoiceKind} from '../../../packages/game-core/src/types';

// Only use the choice kind already present in the public event. Actor-only
// prompts (offers, targets, hand details) do not belong in this shared log.
const publicChoices:Record<ChoiceKind,string>={
 'course-leave':'通校','course-run':'跑饭','course-rescue':'树兰医学','course-refresh':'大逼兜',
 'g4-awaken':'归零觉醒','g4-reload':'绝对蒙的','g4-howl-rescue':'临危恢复','g4-howl-push':'震开方向',
 'g4-token-place':'放置棋子','g4-token-move':'移动棋子','g4-token-replace':'补放棋子',
 'g4-elbow-first':'连肘目标','g4-elbow-next':'连肘目标','g4-elbow-push':'连肘撞位',
 'g3-jerry':'灾厄洪流','g3-octopus':'八爪','g3-swing':'一起摇摆','g3-barrage':'投球目标',
 'g3-six-move':'移动一格','g3-abandon':'自暴自弃','g3-barrage-continue':'继续投球',
 'g2-echo':'你说','g2-echo-move':'移动路线','g2-xi-return':'陨落目标','god-birth':'出生格','god-reclaim':'无视并回收',
 'dadiwen-ap':'语汶','h-equip-draw':'装备哥摸牌','h-small':'小','h-birth':'出生格','h-respect':'驱逐落点',
 'h-ren-retreat':'后退方式','h-ren-back':'后退方向','h-ren-expel':'移出地区','h-ren-gear':'替换装备',
 'h-cooperate':'南南合作','h-circle-pay':'画圆越界','h-attract':'组织部部长','h-reroll':'狂叫','h-six':'免费摸牌',
 'g-haki':'哈基米','g-food':'过境','g-invisible':'隐身','g-white-eye':'白眼','g-counter':'好奇怪哦',
 'g-discard':'店长弃牌','g-program':'编程','g-math':'数学天才','f-bccb':'bccb','f-sting':'毒蜇',
 'f-self-harm':'自虐','f-discard':'技能弃牌','f-target':'自虐目标','f-tenacity':'坚韧',
 'move-consent':'是否同意移动','egg-move':'体育部部长移动','force-step':'移动方向',
 encourage:'鼓励队友','encourage-discard':'鼓励队友弃牌','primitive-food':'你要不要吃',
 'draw-start':'额外摸牌','draw-end':'额外摸牌',response:'响应攻击','lemon-reward':'攻击者奖励',
 'lemon-support':'支援队友','runner-roll':'跑者掷骰','runner-pay':'跑者回血',teleport:'传送落点',
 discard:'弃牌','water-discard':'水域弃牌',easy:'easy','qb-pursuit':'追击','east-start':'东帝汶',
 'xiao-overflow':'交出多余手牌','xie-ledger':'谢bro','elbow-push':'撞飞方向','west-carry':'随行',
 'equipment-loss':'装备离场','revival-confirm':'确认复活','card-counter':'反制','forced-card':'交牌',
 'board-path':'移动路线','board-cell':'传送落点','board-guess':'猜点','board-tax':'上交手牌',
 'board-return':'返回棋盘','gear-loss':'装备离场','gear-cloak':'斗篷抵挡','gear-reflect':'正装反弹',
 'gear-chalk':'粉笔追击','gear-plant':'传送落点','gear-react':'移动落点','gear-push':'推开目标',
 'gear-terrain':'忽略地形','native-shore':'上岸位置'
};
function publicLine(text:string):string{
 const choice=text.match(/^(S[1-4] (?:.+ )?(?:等待选择|选择超时)：)([a-z0-9-]+)$/);
 return choice&&Object.hasOwn(publicChoices,choice[2])?choice[1]+publicChoices[choice[2] as ChoiceKind]:text;
}

// Only transform known engine phrases; preserve unrecognized and original text.
export function compactLine(text:string):string {
 // Match the engine's whole public line, never free-form text or hidden state.
 if(text==='60秒行动预算用完')return '60 秒到了，行动结束。';
 if(text==='风暴：全图叠加永久水层')return '风暴：全图永久覆盖水域。';
 const leave=text.match(/^S([1-4]) 通校：(同意|拒绝)本次移出学府位移链$/);
 if(leave)return `S${leave[1]} 通校：${leave[2]}被移出云上学府`;
 const bath=text.match(/^S([1-4]) 洗澡：支付(\d+(?:\.\d+)?)AP，清除当前及已安排的非课程负面；已结算HP与资源不追回$/);
 if(bath)return `S${bath[1]} [−${bath[2]} AP] 洗澡：清掉身上和即将生效的非课程负面效果，已经损失的血和资源不返还。`;
 const run=text.match(/^S([1-4]) 跑饭使整张原牌失效，返还实付(\d+(?:\.\d+)?)AP$/);
 if(run)return `S${run[1]} 跑饭：整张牌失效，退回 ${run[2]} AP。`;
 const awaken=text.match(/^S([1-4]) 觉醒：恢复1生命，解除有限上限$/);
 if(awaken)return `S${awaken[1]} 觉醒：恢复到 1 点血，生命不再有上限。`;
 const play=text.match(/^S([1-4])\s.*? 使用(.+?)，支付(\d+)AP(?:，目标(.*))?$/);
 if(play){const targets=[...(play[4]??'').matchAll(/S([1-4])(?:\s|$)/g)].map(match=>'S'+match[1]);return `S${play[1]} [−${play[3]} AP] ─${play[2]}→ ${targets.length?targets.join('、'):'自己'}`;}
 const damage=text.match(/^S([1-4])\s.*? (环境|普通)伤害(\d+)，护盾抵挡(\d+)，实际失血(\d+)$/);
 if(damage)return `${damage[2]==='环境'?'⚠ 环境 → ':''}S${damage[1]} ${Number(damage[5])?`[♥ −${damage[5]}]`:'[♥ 不变]'}${Number(damage[4])?` [◇ 抵挡${damage[4]}]`:''}`;
 const head=text.match(/^S([1-4])\s.*? 头锤：从S([1-4])\s.*?吸收全部(\d+)AP（目标AP (\d+)→0）$/);
 if(head)return `S${head[1]} [AP +${head[3]}] ←头锤─ S${head[2]} [AP ${head[4]}→0]`;
 const response=text.match(/^S([1-4])\s.*? 使用(防御姿态|肘击)，支付(\d+)AP/);
 if(response)return `S${response[1]} [−${response[3]} AP] ${response[2]==='肘击'?'↩':'⛨'} ${response[2]} [取消来袭效果]`;
 const heal=text.match(/^S([1-4])\s.*? 回复(\d+)生命$/);if(heal)return `S${heal[1]} [♥ +${heal[2]}]`;
 const ap=text.match(/^S([1-4])\s.*? 被扣(\d+)AP → (\d+)$/);if(ap)return `S${ap[1]} [AP −${ap[2]} → ${ap[3]}]`;
 let short=publicLine(text);for(const character of Object.values(CHARACTERS))short=short.replaceAll(' '+character.name+' ',' ');
 return short.replace(/S([1-4]) 淘汰（批次\d+）/g,'S$1 [淘汰]').replace(/(.+) 未命中$/,'$1 → ✕ 未命中');
}
export default function CompactText({text}:{text:string}){
 const description=text.split('\n').map(publicLine).join('\n');
 return <span className="compact-event" title={description} aria-label={description}>{text.split('\n').map((line,index)=><span className="compact-event-line" key={index}>{compactLine(line).split(/(S[1-4](?!\d)|\[[^\]]+\])/g).filter(Boolean).map((part,i)=><span key={i} className={/^S[1-4]$/.test(part)?`event-seat seat-${Number(part[1])-1}`:part.startsWith('[')?'event-effect':undefined}>{part}</span>)}</span>)}</span>;
}
export function PublicLog({events,fullText}:{events:OnlineGame['events'];fullText?:(text:string)=>string}){
 const [full,setFull]=useState(false);
 return <><button aria-pressed={full} onClick={()=>setFull(!full)}>{full?'切换简洁提示':'显示完整描述'}</button><div className="compact-log">{[...events].reverse().map(event=><p key={event.seq}><span>#{event.seq}</span> {full?(fullText?.(publicLine(event.text))??publicLine(event.text)):<CompactText text={event.text}/>}</p>)}</div></>;
}
