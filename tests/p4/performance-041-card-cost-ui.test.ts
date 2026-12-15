import {readFile} from 'node:fs/promises';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import Stage4Controls from '../../apps/client/src/Stage4Controls';
import {stage4PlayReason} from '../../apps/client/src/stage4-guards';
import {createGame,dispatch,publicView,validateState} from '../../packages/game-core/src/index';
import {stage3Actions} from '../../packages/game-core/src/stage3-engine';
import {stage4Actions} from '../../packages/game-core/src/stage4-view';
import type {Command,GameState} from '../../packages/game-core/src/types';
import type {OnlineGame,Intent} from '../../packages/online/src/protocol';
import {database} from '../p2/database';

const rock='basic-025#01',random='basic-029#01',steal='basic-024#01';
const testCards=[rock,random,steal],versions=['web-v0.1.25','web-v0.1.29'] as const;
type Rules=typeof versions[number];

function fixture(ruleVersion:Rules){
 const s=createGame({mode:'ffa',ruleVersion,seed:42,seats:[0,1,2,3],first:0,
  characters:['character-048','character-027','character-026','character-031'],courses:[null,null,null,null]},1000);
 // Use a 191-card state with no eligible countercards in neighboring hands.
 for(const player of s.players){s.deck.push(...player.hand);player.hand=[];}
 const p=s.players[s.active];
 for(const card of testCards){
  s.deck=s.deck.filter(c=>c!==card);
  p.hand.push(card);
 }
 p.ap=8;s.random.dice=[2,4];
 expect(s.phase).toBe('action');expect(s.choice).toBeNull();
 validateState(s);return s;
}

const tsView=(s:GameState,seat:number):OnlineGame=>({...publicView(s,seat),actions:{targets:{},steps:[],stage3:stage3Actions(s,seat),stage4:stage4Actions(s,seat)}});
function projected(game:OnlineGame,seat:number){
 return Object.fromEntries(testCards.filter(c=>game.players[seat].hand?.includes(c)).map(c=>{
  const {cost,costKind,printedCost,needsQuote}=game.actions.stage4!.cards[c];
  return [c,{cost,costKind,printedCost,needsQuote}];
 }));
}
const noop=()=>{};
function controls(game:OnlineGame,seat:number,card:string){
 return renderToStaticMarkup(createElement(Stage4Controls,{
  game,seat,selected:card,busy:false,now:1001,targets:[],setTargets:noop,asElbow:false,setAsElbow:noop,
  replacement:'',setReplacement:noop,direction:'',setDirection:noop,discard:[],send:noop,
  mode:null,setMode:noop,breadMode:false,setBreadMode:noop,locationMode:null,setLocationMode:noop,
 }));
}
function confirmXUi(game:OnlineGame,seat:number){
 expect(game.actions.stage4!.cards[rock]).toMatchObject({costKind:'variable',printedCost:'X',cost:null,needsQuote:false});
 expect(game.actions.stage4!.cards[steal].costKind).not.toBe('variable');
 expect(stage4PlayReason(game,seat,rock,[],{})).toContain('X必须');
 expect(stage4PlayReason(game,seat,rock,[],{x:2})).toBeNull();
 expect(stage4PlayReason(game,seat,rock,[],{x:9})).toContain('X必须');
 expect(controls(game,seat,rock)).toContain('aria-label="收集石头X"');
 expect(controls(game,seat,rock)).toContain('填几就摸几张牌，费用看下方的确认按钮。');
 expect(controls(game,seat,rock)).not.toContain('锁定本张费用');
}
function confirmQuoteUi(before:OnlineGame,after:OnlineGame,seat:number){
 expect(before.actions.stage4!.cards[random]).toMatchObject({costKind:'tiers',cost:null,needsQuote:true});
 expect(after.actions.stage4!.cards[random]).toMatchObject({costKind:'tiers',cost:4,needsQuote:false});
 expect(controls(before,seat,random)).toContain('锁定本张费用');
 expect(controls(after,seat,random)).not.toContain('锁定本张费用');
 expect(controls(after,seat,random)).not.toContain('aria-label="收集石头X"');
}

it.each(versions)('%s TS state distinguishes X input from private quote',rule=>{
 const s=fixture(rule),seat=s.active,game=tsView(s,seat);
 confirmXUi(game,seat);
 const cmd={type:'skill',kind:'quote-cost',card:random,id:'ts-quote',actor:seat,revision:s.revision} as Command;
 const quoted=dispatch(s,cmd,s.time+1);expect(quoted.ok,quoted.error).toBe(true);
 confirmQuoteUi(game,tsView(quoted.state,seat),seat);
 const play={type:'play',card:rock,targets:[],x:2,id:'ts-rock',actor:seat,revision:quoted.state.revision} as Command;
 const played=dispatch(quoted.state,play,quoted.state.time+1);expect(played.ok,played.error).toBe(true);
 expect(played.state.players[seat].ap).toBe(s.players[seat].ap-2);
 expect(played.state.players[seat].hand).toHaveLength(s.players[seat].hand.length+1);
 expect(played.state.discard).toContain(rock);
});

it('040 and 041 preserve v25/v29 player cost shape, X settlement and quote controls',async()=>{
 const db=await database(undefined,40);
 const q=async<T,>(sql:string,...args:unknown[])=>(await db.query<{v:T}>('select '+sql+' v',args)).rows[0].v;
 const view=(s:GameState,seat:number)=>q<OnlineGame>('ml_private.public_view($1::jsonb,$2)',JSON.stringify(s),seat);
 let serial=0;
 const send=async(s:GameState,intent:Intent)=>{
  const cmd={...intent,id:'p4-card-cost-'+(++serial),actor:s.active,revision:s.revision} as Command;
  const ts=dispatch(s,cmd,s.time+1);
  const pg=await q<{ok:boolean;error?:string;state:GameState}>('ml_private.dispatch($1::jsonb,$2::jsonb,$3)',JSON.stringify(s),JSON.stringify(cmd),s.time+1);
  expect(ts.ok,ts.error).toBe(true);expect(pg.ok,pg.error).toBe(true);expect(pg.state).toEqual(ts.state);return pg.state;
 };
 try{
  const baseline=new Map<Rules,unknown>();
  for(const apply of [false,true]){
   if(apply)await db.exec(await readFile('database/performance/v40/041_p4_performance.sql','utf8'));
   for(const rule of versions){
    const s=fixture(rule),seat=s.active,opening=await view(s,seat);
    expect(projected(opening,seat)).toEqual(projected(tsView(s,seat),seat));
    confirmXUi(opening,seat);
    const other=(seat+1)%4;expect(Object.keys((await view(s,other)).actions.stage4!.cards)).not.toContain(rock);
    const quoted=await send(s,{type:'skill',kind:'quote-cost',card:random}),quoteView=await view(quoted,seat);
    confirmQuoteUi(opening,quoteView,seat);
    const played=await send(quoted,{type:'play',card:rock,targets:[],x:2});
    expect(played.players[seat].ap).toBe(s.players[seat].ap-2);
    expect(played.players[seat].hand).toHaveLength(s.players[seat].hand.length+1);
    expect(played.discard).toContain(rock);
    const costFootprint=[projected(opening,seat),projected(quoteView,seat)];
    if(apply)expect(costFootprint).toEqual(baseline.get(rule));else baseline.set(rule,costFootprint);
   }
  }
 }finally{await db.close();}
},120_000);
