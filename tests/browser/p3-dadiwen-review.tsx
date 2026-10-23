import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import OnlineBoard from '../../apps/client/src/OnlineBoard';
import '../../apps/client/src/style.css';
import '../../apps/client/src/online.css';
import {createGame,dispatch,publicView,legalSteps,validateState} from '../../packages/game-core/src/index';
import {stage3Actions} from '../../packages/game-core/src/stage3-engine';
import {stage4Actions} from '../../packages/game-core/src/stage4-view';
import type {GameState,Setup,Command} from '../../packages/game-core/src/types';

import {hObserveHp} from '../../packages/game-core/src/p3-h-state';
const scenario=new URLSearchParams(location.search).get('scenario')??'yuwen';
if(!['yuwen','strong'].includes(scenario))throw Error('Unknown local Dadiwen scenario');
let game=createGame({mode:'ffa',ruleVersion:'web-v0.1.20',seed:42,seats:[0,1,2,3],first:0,characters:[scenario==='strong'?'character-023':'character-052','character-008','character-048','character-025']},Date.now());
for(const p of game.players){game.deck.push(...p.hand);p.hand=[];p.cell=['r1c2','r1c3','r2c2','r2c3'][p.seat];p.ap=6;}
game.choice=null;game.queue=[];game.phase='action';game.active=0;game.cursor=0;game.movement=null;game.clock={remaining:60000,since:game.time};hObserveHp(game,true);
let serial=0;
if(scenario==='strong'){const card='basic-002#01';game.deck=game.deck.filter(c=>c!==card);game.players[0].hand.push(card);game.random.dice=[6];}
const command={id:'dw-browser-setup',actor:0,revision:game.revision,...(scenario==='strong'?{type:'play',card:'basic-002#01',targets:[1]}:{type:'skill',kind:'magma'})} as Command;
const result=dispatch(game,command,game.time+1);if(!result.ok)throw Error(result.error);game=result.state;validateState(game);
const initial=game;
declare global{interface Window{__dadiwenReview:{scenario:string;state:GameState;error:string;intents:unknown[];initial:GameState}}}
const intents:unknown[]=[];
function App(){
 const [state,setState]=useState(initial),[error,setError]=useState('');const seat=state.choice?.actor??state.active;
 window.__dadiwenReview={scenario,state:structuredClone(state),error,intents,initial};
 const snapshot={protocol:1,roomId:'00000000-0000-4000-8000-000000000001',code:'0388',status:'playing',mode:state.mode,host:'local0',members:state.players.map(p=>({id:'local'+p.seat,seat:p.seat,name:'审核玩家'+(p.seat+1),ready:true,online:true})),roomRevision:0,matchId:'00000000-0000-4000-8000-000000000002',seat,memberId:'local'+seat,epoch:1,serverTime:Date.now(),game:{...publicView(state,seat),actions:{targets:Object.fromEntries(state.players[seat].hand.map(c=>[c,stage4Actions(state,seat).cards[c]?.targets??[]])),steps:legalSteps(state),stage3:stage3Actions(state,seat),stage4:stage4Actions(state,seat)}}};
 return <main className="online-app"><header className="topbar"><div className="wordmark">应猴传说 <span>本地审核 · {state.version}</span></div><span>房间0388</span></header>{error&&<p className="error">{error}</p>}<OnlineBoard snapshot={snapshot as any} busy={false} animations={false} onToggleAnimations={()=>{}} onRematch={()=>{}} send={intent=>{const at=Date.now(),command={...intent,id:'dw-ui-'+(++serial),actor:seat,revision:state.revision} as Command;const r=dispatch(state,command,at);intents.push({intent,command,at,ok:r.ok,error:r.error,expected:structuredClone(r.state)});if(!r.ok)setError(r.error??'失败');else{validateState(r.state);setError('');setState(r.state);}}}/></main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
