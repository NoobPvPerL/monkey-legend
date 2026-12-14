import {createGame,dispatch,publicView,validateState} from '../../packages/game-core/src/index';
import {createStage3Draft,dispatchDraft,draftView} from '../../packages/game-core/src/draft';
import {stage3Actions} from '../../packages/game-core/src/stage3-engine';
import {stage4Actions} from '../../packages/game-core/src/stage4-view';
import type {Snapshot,WatchSnapshot} from '../../packages/online/src/protocol';

export const members=Array.from({length:4},(_,seat)=>({seat,name:'玩家'+(seat+1),id:'m'+seat,ready:true,online:true}));

export function draftFixture(courses:boolean,version:'web-v0.1.23'|'web-v0.1.24'='web-v0.1.24'){
 let s=createStage3Draft('ffa',{seed:42,dice:[],bombs:[],reshuffles:[],sortedReshuffles:false},1000,version);
 for(let n=0;courses&&n<4;n++){
  const offer=s.offer!;
  const r=dispatchDraft(s,{id:'d1-pick'+n,type:'pick',revision:s.revision,actor:offer.actor,offer:offer.id,character:offer.candidates[0]},1001+n);
  if(!r.ok)throw Error(r.error);
  s=r.state;
 }
 const seat=s.offer!.actor;
 return {draft:draftView(s,seat),seat,members,serverTime:1004};
}

export function leaveFixture(seat:number):Snapshot;
export function leaveFixture(seat:null):WatchSnapshot;
export function leaveFixture(seat:number|null):Snapshot|WatchSnapshot {
 const s=createGame({mode:'ffa',ruleVersion:'web-v0.1.24',seed:42,seats:[0,1,2,3],first:0,
  characters:['character-022','character-048','character-025','character-031'],courses:[null,'course-007',null,null]},1000);
 for(const p of s.players){
  s.deck.push(...p.hand);p.hand=[];p.cell=['r4c6','r4c8','r1c2','r3c5'][p.seat];p.ap=20;
 }
 s.choice=null;s.queue=[];s.phase='action';s.clock={remaining:60000,since:1000};
 validateState(s);
 const result=dispatch(s,{id:'d1-push',revision:s.revision,actor:0,type:'skill',kind:'dog',target:1,direction:'left'},1001);
 const state=result.state;
 if(!result.ok||state.choice?.kind!=='course-leave'||state.choice.actor!==1)throw Error(result.error??'未创建强制移出窗口');
 validateState(state);
 const viewer=seat??0;
 const game={...publicView(state,viewer),actions:{targets:{},steps:[],stage3:stage3Actions(state,viewer),stage4:stage4Actions(state,viewer)}};
 const snapshot:Snapshot={protocol:1,roomId:'d1',code:'1234',status:'playing',mode:'ffa',host:'m0',members,roomRevision:1,
  matchId:'match',seat:viewer,memberId:'m'+viewer,epoch:1,serverTime:state.time,game};
 return seat===null?{...snapshot,seat:null,memberId:'observer',role:'spectator'}:snapshot;
}
