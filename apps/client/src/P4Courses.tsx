import {LocalArt} from './local-art';
import {useContext} from 'react';
import {p4PlayerText} from './p4-readable';
import type {OnlineGame,Intent} from '../../../packages/online/src/protocol';
import {P4_D_COURSES,hasP4ARules,hasP4BRules,hasP4CRules,hasP4DRules,coursesForVersion} from '../../../packages/game-data/src/p4-courses';
import type {CourseId} from '../../../packages/game-data/src/p4-courses';
const cooldownText=(turns:number)=>turns===1?'你的下回合可用':turns===2?'你的下下回合可用':`再轮到你 ${turns} 次后可用`;
function courseReason(reason?:string){
 switch(reason){
  case '等待自己的自由行动':return '等轮到你自由行动时再用';
  case '主动技能被封禁':return '你被封技了，暂时不能用这门课';
  case '没有可斩杀目标':return '现在没人符合淘汰条件';
  case '没有合法闪现空格':return '范围内没有能闪现过去的空格';
  case '没有合法学府空格':return '学府里没有你能传送到的空格';
  case '本个人回合已使用':return '这个回合已经用过了';
  case '行动点不足':return '你的 AP 不够';
  default:return reason;
 }
}
export function P4CourseControls({game,seat,busy,now,send,runMode,onRunMode}:{game:OnlineGame;seat:number;busy:boolean;now:number;send:(intent:Intent)=>void;runMode:boolean;onRunMode:()=>void}){
 const data=game.p4;if(!data)return null;const held=data.courses[seat],course=held?P4_D_COURSES[held]:null,action=data.action?.execute,choice=game.choice;
 const waiting=choice?.kind==='course-refresh'&&choice.actor===seat,disabled=busy||Boolean(choice&&now>=choice.deadline);
 return <section className="p4-course-controls" aria-label="课程操作"><strong>课程：{course?.name??'不修'}</strong>
 {held==='course-005'&&<span aria-label="十佳学子生效状态">{data.dying===seat?'正等人救你，课程仍然生效':game.players[seat].hp>0?`常驻 · ${game.players[seat].character==='god-003'?'手牌不限':'手牌限'+data.handLimits[seat]} · 毒圈和轰炸伤害减半`:'淘汰期间暂停'}</span>}
 {(held==='course-002'||held==='course-003')&&(()=>{const kind=held==='course-002'?'rage':'military',act=data.action?.[kind];return <><span>{act?.active?'到你下个回合开始时结束':'当前未生效'}</span><button disabled={disabled||!act?.available} title={courseReason(act?.reason)} onClick={()=>send({type:'course',kind})}>{course?.name} · {act?.remaining?cooldownText(act.remaining):`${act?.cost??2} AP`}</button></>;})()}
 {held==='course-004'&&<><button disabled={disabled||!data.action?.run?.available} title={courseReason(data.action?.run?.reason)} aria-pressed={runMode} onClick={onRunMode}>跑饭 · {data.action?.run?.remaining?cooldownText(data.action.run.remaining):`${data.action?.run?.cost??2} AP`}</button>{runMode&&<span>点亮起的空格闪现，再点「跑饭」取消</span>}</>}
 {held==='course-007'&&<><span>在学府里，群体伤害无效，毒圈和轰炸伤害减半。别人单独打你，必须刚好相距 2 格。</span><button disabled={disabled||!data.action?.commute?.available} title={courseReason(data.action?.commute?.reason)} aria-pressed={runMode} onClick={onRunMode}>通校 · {data.action?.commute?.used?'本回合已用':'0 AP'}</button>{runMode&&<span>点学府里亮起的空格传送，再点「通校」取消</span>}</>}
 {held==='course-008'&&<button disabled={disabled||!data.action?.bath?.available} title={courseReason(data.action?.bath?.reason)} onClick={()=>send({type:'course',kind:'bath'})}>洗澡 · {data.action?.bath?.remaining?'你的下回合可用':`${data.action?.bath?.cost??2} AP`}</button>}
 {choice?.actor===seat&&choice.kind==='course-leave'&&<><span>有人要把你移出云上学府。30 秒内不选，就算拒绝。</span><button disabled={disabled} onClick={()=>send({type:'choose',choice:choice.id,accept:true})}>同意移出</button><button disabled={disabled} onClick={()=>send({type:'choose',choice:choice.id,accept:false})}>拒绝移出</button></>}
 {held==='course-006'&&(()=>{const med=data.action?.medicine;return med?.targets.length?med.targets.map(target=><button key={target} disabled={disabled||!med.available} title={courseReason(med.reason)} onClick={()=>send({type:'course',kind:'medicine',target})}>树兰医学 · 额外治疗S{target+1} · {med.remaining?cooldownText(med.remaining):`${med.cost} AP`}</button>):<button disabled={disabled||!med?.available} title={courseReason(med?.reason)} onClick={()=>send({type:'course',kind:'medicine'})}>树兰医学 · {med?.remaining?cooldownText(med.remaining):`${med?.cost??2} AP`}</button>;})()}
 {choice?.actor===seat&&choice.kind==='course-run'&&<><span>跑饭：点击棋盘高亮空格 · {(choice.data as {cost:number})?.cost??2} AP</span><button disabled={disabled} onClick={()=>send({type:'choose',choice:choice.id,accept:false})}>放弃跑饭</button></>}
 {choice?.actor===seat&&choice.kind==='course-rescue'&&<><button className="primary" disabled={disabled} onClick={()=>send({type:'choose',choice:choice.id,accept:true,target:choice.source})}>树兰医学 · 救援S{(choice.source??0)+1} · {(choice.data as {cost:number})?.cost??2} AP</button><button disabled={disabled} onClick={()=>send({type:'choose',choice:choice.id,accept:false})}>放弃救援</button></>}
 {held==='course-001'&&!waiting&&<>{action?.available?action.targets.map(target=><button key={target} disabled={disabled} onClick={()=>send({type:'course',kind:'execute',target})}>大逼兜 · S{target+1} · {action.cost} AP</button>):<button disabled title={courseReason(action?.reason)}>大逼兜 · {action?.remaining?cooldownText(action.remaining):courseReason(action?.reason)??'等待行动'}</button>}</>}
 {waiting&&<><button className="primary" disabled={disabled} onClick={()=>send({type:'choose',choice:choice.id,accept:true})}>大逼兜 · 判定刷新</button><button disabled={disabled} onClick={()=>send({type:'choose',choice:choice.id,accept:false})}>放弃刷新</button></>}
 </section>;
}
export function P4CourseRules({game}:{game:OnlineGame}){const localArt=useContext(LocalArt);if(!hasP4ARules(game.version))return null;return <section className="p4-course-rules"><h3>{hasP4DRules(game.version)?'P4 D · 八门课程':hasP4CRules(game.version)?'P4 C · 六门课程':hasP4BRules(game.version)?'P4 B · 四门课程':'P4 A · 两门课程'}</h3><p>选完角色，先选课，再出生、发牌。你有 30 秒选一门课，也可以选「不修」。超时就算不修。大家可以选同一门课，选好后不能换，也不能交易。课程不占牌堆里的 191 张基础牌（共 76 种）。</p>
 <p>用技能或课程不会重置 60 秒倒计时。被封技时不能主动使用课程，已经生效的效果不会消失。JJ 的减费也适用于原本要花 AP 的课程，具体看按钮上的费用。黄虫不能复制课程。角色对主动技或常驻效果的免疫，也适用于同类课程。</p>
 {Object.values(coursesForVersion(game.version)).map(c=><p key={c.id}><strong>{c.name}：</strong>{p4PlayerText(c.id,c.text)}</p>)}
 <h4>遇到这些情况怎么算？</h4>
 <p>大逼兜：梅梅涛和谢bro的保护仍然有效。生命值可以有半点。比如对方的生命上限是 5，剩 2.5 点血时就能选。</p>
 <p>十佳学子：算手牌上限时，先去掉当前血量的小数，再加 1。猴五的生命仍然没有上限。山洞野人造成的伤害不享受这项减免。淘汰后这门课暂停，普通复活后恢复，不会重复增加上限。</p>
 {hasP4BRules(game.version)&&<>
  <p>红温：加伤和回血仍受免疫、伤害上限和治疗限制影响。</p>
  <p>军训：同区对手都在范围内。望远镜、羽化能扩大范围，换一张攻击牌不会。对手同时受到多人的军训影响，打出的伤害也只减半一次。</p>
  <p>伤害有多个倍数时，先全部乘完，再向上取到最近的半点。比如 0.75 算 1 点。免疫或完全挡下，仍然是 0 点。</p>
 </>}
 {hasP4CRules(game.version)&&<>
  <p>跑饭：同一张攻击牌，每人只能用一次跑饭。有人闪现后，逐个看还打不打得到。只有所有目标都打不到了，才弃掉这张牌，把出牌实际花的 AP 退给出牌人。</p>
  <p>树兰医学：队友的血量回到 0 以上才算救活。救人不会重置死亡或觉醒次数。</p>
 </>}
 {hasP4DRules(game.version)&&<>
  <p>通校：没选这门课，也能被推或撞进学府。出生、复活和重返地图时，仍按各自的规则选位置。要把选了通校的人强行移出学府，得先征求本人同意。30 秒没答复就算拒绝。</p>
  <p>洗澡：阵营和队伍恢复到开局时的样子。它不会取消技能、毒圈或轰炸造成的扣血，也不影响课程、全图地形和别人的范围效果。</p>
 </>}
 {Object.values(coursesForVersion(game.version)).map(c=><details key={c.id}><summary>{c.name}原始牌面</summary><img style={{maxWidth:'100%',width:360}} src={localArt?localArt[c.id]:`/references/${c.id}.jpg`} alt={`${c.name}原始牌面`}/></details>)}</section>;}
export function P4CourseBadge({id}:{id?:CourseId|null}){return <small className="p4-course-badge">课程：{id?P4_D_COURSES[id].name:'不修'}</small>;}
