import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import SpectatorBoard from '../../apps/client/src/SpectatorBoard';
import OnlineBoard from '../../apps/client/src/OnlineBoard';
import '../../apps/client/src/style.css';
import '../../apps/client/src/online.css';
import {createGame,dispatch,publicView,legalSteps,validateState} from '../../packages/game-core/src/index';
import {stage3Actions} from '../../packages/game-core/src/stage3-engine';
import {stage4Actions} from '../../packages/game-core/src/stage4-view';
import type {GameState,Setup,Command} from '../../packages/game-core/src/types';


// Local-only review. Use the production view and dispatcher, never connect to a room.
const scenarios:Record<string,[string,string]>={
 'watch':['052','观战视角'],'f-magma':['052','岩浆之力'],'e-gas':['014','释放毒气'],'d-clan':['053','鸡犬升天'],
 'f-execute':['007','斩杀'],'heal':['025','樱岛麻衣'],'freeze':['039','冰封之力'],
 'circle':['011','画圆'],'e-escape':['038','逃生演习'],'dog':['022','狗头军师'],
 'ren':['034','化学金牌教练'],'cooperate':['030','南南合作'],'feather':['046','手长'],'jj':['003','懒得喷']
};
const scenario=new URLSearchParams(location.search).get('scenario')??'f-magma';
const role=scenarios[scenario]?.[0]??'052';
const team=['d-clan','cooperate'].includes(scenario);
const game=createGame({mode:team?'team':'ffa',teams:['A','B','A','B'],ruleVersion:'web-v0.1.19',seed:42,seats:[0,1,2,3],first:0,characters:[role,'048','031','037'].map(id=>'character-'+id) as Setup['characters']},Date.now());
for(const p of game.players){
 game.deck.push(...p.hand);p.hand=[];p.cell=['r1c2','r1c3','r2c2','r2c3'][p.seat];p.ap=6;
}
game.players[1].hp=2;
game.choice=null;game.queue=[];game.phase='action';game.active=0;game.cursor=0;game.movement=null;game.clock={remaining:60000,since:game.time};
let serial=0;
function give(a:number,card:string){game.deck=game.deck.filter(c=>c!==card);game.discard=game.discard.filter(c=>c!==card);game.players.forEach(p=>p.hand=p.hand.filter(c=>c!==card));game.players[a].hand.push(card);}

['basic-009#01','basic-006#01','basic-045#01','basic-001#01'].forEach(c=>give(0,c));
give(1,'basic-003#01');
validateState(game);
const initial=game;
declare global{interface Window{__tableReview:{scenario:string;state:GameState;error:string;intents:unknown[]}}}
const intents:unknown[]=[];
function App(){
 const [state,setState]=useState(initial),[error,setError]=useState('');const seat=state.choice?.actor??state.active;
 window.__tableReview={scenario,state:structuredClone(state),error,intents};
 const snapshot={protocol:1,roomId:'00000000-0000-4000-8000-000000000001',code:'0388',status:'playing',mode:state.mode,host:'local0',members:state.players.map(p=>({id:'local'+p.seat,seat:p.seat,name:['小林','阿青','小夏','小满'][p.seat],ready:true,online:true})),roomRevision:0,matchId:'00000000-0000-4000-8000-000000000002',seat,memberId:'local'+seat,epoch:1,serverTime:Date.now(),game:{...publicView(state,seat),actions:{targets:Object.fromEntries(state.players[seat].hand.map(c=>[c,stage4Actions(state,seat).cards[c]?.targets??[]])),steps:legalSteps(state),stage3:stage3Actions(state,seat),stage4:stage4Actions(state,seat)}}};
 return <main className="online-app"><header className="topbar"><div className="wordmark">应猴传说 <span>本地审核 · {state.version}</span></div><select aria-label="切换验收场景" value={scenario} onChange={e=>location.search='?scenario='+e.target.value}>{Object.entries(scenarios).map(([key,[,name]])=><option value={key} key={key}>{name}</option>)}</select><button onClick={()=>location.reload()}>重置</button></header>{error&&<p className="error">{error}</p>} {scenario==='watch'?<SpectatorBoard snapshot={{...snapshot,role:'spectator',seat:null,game:{...snapshot.game,players:snapshot.game.players.map((p,i)=>({...p,hand:state.players[i].hand}))}} as any} animations={false} onToggleAnimations={()=>{}}/>:<OnlineBoard snapshot={snapshot as any} busy={false} animations={false} onToggleAnimations={()=>{}} onRematch={()=>{}} send={intent=>{const at=Date.now(),command={...intent,id:'cdef-ui-'+(++serial),actor:seat,revision:state.revision} as Command;const r=dispatch(state,command,at);intents.push({intent,command,at,ok:r.ok,error:r.error,expected:structuredClone(r.state)});if(!r.ok)setError(r.error??'失败');else{validateState(r.state);setError('');setState(r.state);}}}/>}</main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
