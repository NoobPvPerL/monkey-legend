import {useState} from 'react';
import {CHARACTERS} from '../../../packages/game-data/src/index';
import type {OnlineGame} from '../../../packages/online/src/protocol';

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
 let short=text;for(const character of Object.values(CHARACTERS))short=short.replaceAll(' '+character.name+' ',' ');
 return short.replace(/S([1-4]) 淘汰（批次\d+）/g,'S$1 [淘汰]').replace(/(.+) 未命中$/,'$1 → ✕ 未命中');
}
export default function CompactText({text}:{text:string}){
 return <span className="compact-event" title={text} aria-label={text}>{text.split('\n').map((line,index)=><span className="compact-event-line" key={index}>{compactLine(line).split(/(S[1-4](?!\d)|\[[^\]]+\])/g).filter(Boolean).map((part,i)=><span key={i} className={/^S[1-4]$/.test(part)?`event-seat seat-${Number(part[1])-1}`:part.startsWith('[')?'event-effect':undefined}>{part}</span>)}</span>)}</span>;
}
export function PublicLog({events,fullText}:{events:OnlineGame['events'];fullText?:(text:string)=>string}){
 const [full,setFull]=useState(false);
 return <><button aria-pressed={full} onClick={()=>setFull(!full)}>{full?'切换简洁提示':'显示完整描述'}</button><div className="compact-log">{[...events].reverse().map(event=><p key={event.seq}><span>#{event.seq}</span> {full?(fullText?.(event.text)??event.text):<CompactText text={event.text}/>}</p>)}</div></>;
}
