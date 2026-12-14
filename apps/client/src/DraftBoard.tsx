import {useEffect,useState} from 'react';
import {coursesForVersion} from '../../../packages/game-data/src/p4-courses';
import {sourceCatalogForVersion,runtimeForVersion,hasP4G1Rules,isP4PlayableGod} from '../../../packages/game-data/src/index';
import type {DraftView} from '../../../packages/game-core/src/draft';
import type {DraftPickIntent} from '../../../packages/online/src/draft-protocol';
import type {Member} from '../../../packages/online/src/protocol';

export default function DraftBoard({draft,seat,members,serverTime,busy,send}:{draft:DraftView;seat:number|null;members:(Member|null)[];serverTime:number;busy:boolean;send:(intent:DraftPickIntent)=>void}){
 const courseRound=draft.status==='courses',gods=hasP4G1Rules(draft.catalogVersion);
 const catalog:Record<string,{name:string;printedHp:string;spawnRegion:string;text:string}>={...sourceCatalogForVersion(draft.catalogVersion).characters,...(courseRound?Object.fromEntries([...Object.values(coursesForVersion(draft.catalogVersion)).map(c=>[c.id,{name:c.name,printedHp:'—',spawnRegion:'课程',text:c.text}]),['none',{name:'不修',printedHp:'—',spawnRegion:'课程',text:'不获得课程效果，本局保持无课程。'}]]):{})},offer=draft.offer;
 const effective=runtimeForVersion(draft.catalogVersion).characters as Record<string,{text:string}>;
 const candidates=gods&&offer?.actor!==seat?undefined:offer?.candidates;
 const [selected,setSelected]=useState<string|null>(null),[now,setNow]=useState(serverTime);
 useEffect(()=>{setSelected(null);},[offer?.id]);
 useEffect(()=>{const start=performance.now();setNow(serverTime);const timer=setInterval(()=>setNow(serverTime+performance.now()-start),200);return()=>clearInterval(timer);},[serverTime]);
 const own=offer?.actor===seat,remaining=offer?Math.max(0,offer.deadline-now):0,canPick=own&&!busy&&remaining>0;
 const countdown=offer?`${Math.ceil(remaining/1000)}s`:'✓';
 const name=(a:number)=>members[a]?.name??`S${a+1}`;
 return <section className="draft-board" aria-label={courseRound?(seat===null?'观战选课':'课程选择'):seat===null?'观战选角':'角色选择'}>
  <header className="draft-heading"><div><strong>{courseRound?(own?'选择你的课程':`${offer?name(offer.actor):''} 正在选择课程`):draft.status==='complete'?'角色已选定':own?'选择你的角色':`${offer?name(offer.actor):''} 正在选择角色`}</strong><p>{gods?'神牌混选 · ':''}{draft.mode==='team'?'机械猴子／帝汶家族 · 双人同盟':'各自为战'} · {courseRound?'选一门或不修 · 不占基础牌池':'按行动顺序三选一'}</p></div><b aria-label={courseRound?'选课剩余时间':'选角剩余时间'}>{countdown}</b></header>
  <ol className="draft-progress" aria-label={courseRound?'选课顺序':'选角顺序'}>{draft.order.map(a=>{
   const pick=draft.selected[a],acting=offer?.actor===a;
   return <li key={a} className={acting?'current':''} aria-current={acting?'step':undefined}>
    <span className={`entry-pawn seat-${a}`} role="img" aria-label={`S${a+1}`}/>
    <div>
     <strong>{name(a)}{seat===a&&' · 你'}</strong>
     {draft.mode==='team'&&<small>{draft.teams[a]}</small>}
     <span>{pick?catalog[pick].name:acting?'正在选择':'等待选择'}</span>
    </div>
   </li>;
  })}</ol>
  {offer&&candidates?<><p className="draft-instruction">{courseRound?'选一门课程或不修；30秒超时不修，不随机代选。':<>{seat===null?'观战可查看当前三张候选。':'选中一张后确认；未选角色会归还牌池。'}30秒超时将从本次候选中随机选择。</>}</p><div className="draft-candidates" role="group" aria-label={courseRound?'本次课程候选':'本次三个候选角色'}>{candidates.map((id,index)=>{
   const character=catalog[id],god=gods&&isP4PlayableGod(draft.catalogVersion,id);return <button key={id} className={`draft-candidate ${selected===id?'picked':''}`} aria-pressed={selected===id} disabled={!canPick} onClick={()=>setSelected(id)} aria-label={`选择${character.name}`}>
    <span className="entry-ticket" aria-hidden="true">{selected===id?'✓ 已选':`候选 0${index+1}`}</span><header><strong>{character.name}</strong>{!courseRound&&<span>♥ {character.printedHp}</span>}</header>{god?<p className="g1-role"><b>神牌</b>中立 · 自选空陆地出生</p>:<p className="entry-spawn" data-region={courseRound?undefined:character.spawnRegion}>{courseRound?'课程能力':'出生：'+character.spawnRegion}</p>}<div>{(courseRound?character.text:effective[id]?.text??character.text).split('\n').map((line,i)=><p key={i}>{line.replace(/^-\s*/,'')}</p>)}</div>
   </button>;
  })}</div>{seat!==null&&own&&<div className="draft-confirm"><b className="entry-clock" aria-hidden="true">{countdown}</b><p role="status">{remaining===0?'选择时间已结束，正在同步':busy?'等待选择确认':selected?`已选：${catalog[selected].name}`:courseRound?'请选择一门课程或不修':'请选择一个候选角色'}</p><button className="primary" disabled={!canPick||!selected||!candidates.includes(selected)} onClick={()=>{if(selected)send({type:'draft-pick',offer:offer.id,character:selected});}}>确认{courseRound?'课程':'角色'}{selected?` · ${catalog[selected].name}`:''}</button></div>}</>:<div className="entry-wait" role="status">
   {draft.status==='complete'?'四名玩家已选定角色，等待对局开始。':<>
    <span className="entry-deck" aria-hidden="true"><i/><i/><i/></span>
    <strong>等待当前玩家完成选择</strong>
    <p>{gods?'候选仅本人可见。':'其他玩家的候选仅本人和观众可见。'}</p>
   </>}
  </div>}
 </section>;
}
