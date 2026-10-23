import type {OnlineGame,Intent} from '../../../packages/online/src/protocol';
import {P4_A_COURSES,hasP4ARules} from '../../../packages/game-data/src/p4-courses';
import type {CourseId} from '../../../packages/game-data/src/p4-courses';
export function P4CourseControls({game,seat,busy,now,send}:{game:OnlineGame;seat:number;busy:boolean;now:number;send:(intent:Intent)=>void}){
 const data=game.p4;if(!data)return null;const held=data.courses[seat],course=held?P4_A_COURSES[held]:null,action=data.action?.execute,choice=game.choice;
 const waiting=choice?.kind==='course-refresh'&&choice.actor===seat,disabled=busy||Boolean(choice&&now>=choice.deadline);
 return <section className="p4-course-controls" aria-label="课程操作"><strong>课程：{course?.name??'不修'}</strong>
 {held==='course-005'&&<span aria-label="十佳学子生效状态">{game.players[seat].hp>0?`常驻 · 手牌限${data.handLimits[seat]} · 天道减半`:'淘汰期间暂停'}</span>}
 {held==='course-001'&&!waiting&&<>{action?.available?action.targets.map(target=><button key={target} disabled={disabled} onClick={()=>send({type:'course',kind:'execute',target})}>大逼兜 · S{target+1} · {action.cost} AP</button>):<button disabled title={action?.reason}>大逼兜 · {action?.remaining?`冷却余${action.remaining}次自己开始`:action?.reason??'等待行动'}</button>}</>}
 {waiting&&<><button className="primary" disabled={disabled} onClick={()=>send({type:'choose',choice:choice.id,accept:true})}>大逼兜 · 判定刷新</button><button disabled={disabled} onClick={()=>send({type:'choose',choice:choice.id,accept:false})}>放弃刷新</button></>}
 </section>;
}
export function P4CourseRules({game}:{game:OnlineGame}){if(!hasP4ARules(game.version))return null;return <section className="p4-course-rules"><h3>P4 A · 两门课程</h3><p>选角后、出生发牌前选一门或不修，30秒超时不修；多人可修同课。课程独立于76种191基础牌实体，不可交易或更换。</p><p>大逼兜：自由行动2AP，全图其他在图存活角色（含队友），当前HP≤有限上限一半；直接淘汰且不能普通复活。成功可判定，1—3刷新；否则冷却到自己第二次个人开始。每次仍支付费用；技能／课程不刷新60秒。</p><p>十佳学子：手牌上限floor(HP)+1、有限生命上限+1，当前HP不加；普通补AP门槛6、跑者补足7、晓虫新增AP截流线8。毒圈／轰炸伤害减半，保留累计；山洞野人不减半。猴五仍为∞。死亡暂停、普通复活恢复，不重复增加上限。</p><p>课程按主动／常驻适用免疫；大逼兜受主动封禁及梅梅涛／谢bro保护，JJ固定正技能费优惠适用。黄虫不复制课程。半血按0.5单位；旧局、旧选角保持原版。</p>{Object.values(P4_A_COURSES).map(c=><details key={c.id}><summary>{c.name}原始牌面</summary><img style={{maxWidth:'100%',width:360}} src={`/references/${c.id}.jpg`} alt={`${c.name}原始牌面`}/></details>)}</section>;}
export function P4CourseBadge({id}:{id?:CourseId|null}){return <small className="p4-course-badge">课程：{id?P4_A_COURSES[id].name:'不修'}</small>;}
