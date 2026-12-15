import {createElement} from 'react';
import {renderToStaticMarkup as html} from 'react-dom/server';
import {expect,it} from 'vitest';
import {P4_G4_RULE_VERSION as V} from '../../packages/game-data/src/index';
import {GodLobby,GodRules} from '../../apps/client/src/P4Gods';
import {G4Choice,G4Status,G4MapTokens,G4Suspended,G4Skills} from '../../apps/client/src/P4GodsG4';
import {actionBlockReason,prepareGameCommand} from '../../apps/client/src/interaction-guards';
import {attention} from '../../apps/client/src/board-feedback';
import type {Intent,OnlineGame,RoomSnapshot} from '../../packages/online/src/protocol';
const old='web-v0.1.28' as const,noop=()=>{};
const p=['god-016','god-011','god-008','god-004'].map((character,seat)=>({seat,character,hp:seat===3?0:3,maxHp:3,ap:4,handCount:2,hand:[],shield:0,uncappedHp:seat===3}));
const snapshot=(extra:Partial<OnlineGame>={})=>({
 version:V,players:p,revision:3,choice:null,phase:'action',active:0,clock:{remaining:60000,since:0},
 g4:{dying:[3],vulnerability:[true,false,false,false],silence:[0,1,0,0],howl:[null,null,3,null],board:{tokens:[{actor:1,id:1,generation:2,cell:'r1c2'}]}},
 actions:{stage4:{g4:{man:{available:true,targets:[1,2]},howl:{available:true,healAvailable:true,cost:2,targets:[0,1],sealTargets:[0,1,3]}}}},
 ...extra
} as OnlineGame);
const room=(game:OnlineGame,seat=0)=>({game,seat,role:'player',memberId:'m',host:'m',roomId:'r',matchId:'match',epoch:1,status:'playing'} as RoomSnapshot);
const choice=(kind:string,actor:number,more={})=>({id:8,kind,actor,deadline:30000,...more} as OnlineGame['choice']);
const window=(game:OnlineGame,seat:number)=>html(createElement(G4Choice,{game,seat,blocked:false,send:noop}));
const skills=(game:OnlineGame,seat:number)=>html(createElement(G4Skills,{game,seat,blocked:false,send:noop}));
const submit=(g:OnlineGame,seat:number,intent:Intent,now=20)=>{const s=room(g,seat);return prepareGameCommand(s,s,intent,'r',now);};
it('the v29 lobby explicitly offers all 16 faces and ordinary/older pools stay unchanged',()=>{
 const lobby=(v:OnlineGame['version'])=>html(createElement(GodLobby,{room:{...room(snapshot()),game:null,draft:{catalogVersion:v} as RoomSnapshot['draft'],godsEnabled:true,status:'lobby'},disabled:false,configure:noop}));
 expect(lobby(V)).toContain('十六张神牌');
 expect(lobby(old)).toContain('十二张神牌');
 const faces=(version:OnlineGame['version'])=>html(createElement(GodRules,{game:snapshot({version})})).match(/god-\d{3}.png/g)?.sort();
 expect(faces(V)).toEqual(Array.from({length:16},(_,i)=>`god-${String(i+1).padStart(3,'0')}.png`));
 expect(faces(old)).toHaveLength(12);
});
it('explains the displayed cost and when an elbow chain continues',()=>{
 const rules=html(createElement(GodRules,{game:snapshot()}));
 expect(rules).toContain('用光剩余 AP，弃掉所有手牌');
 expect(rules).toContain('让对方掉血并把人撞开一格');
 expect(rules).toContain('最多肘 3 人，不能重复');
});
it('actual public G4 states display without leaking choice internals or old versions',()=>{
 const markup=(game:OnlineGame,seat:number)=>html(createElement(G4Status,{game,seat}));
 expect(markup(snapshot(),3)).toMatch(/临危.*无生命上限/);
 expect(markup(snapshot(),2)).toContain('howl 3');
 expect(markup(snapshot({version:old}),2)).toBe('');
 const token=(game:OnlineGame,cell:string)=>html(createElement(G4MapTokens,{game,cell}));
 expect(token(snapshot(),'r1c2')).toContain('S2 棋子 1');
 expect(token(snapshot(),'r1c2')).not.toMatch(/generation|r1c2|route/);
 expect(token(snapshot(),'r2c2')).toBe('');
 expect(token(snapshot({version:old}),'r1c2')).toBe('');
});
it('0 HP only authorizes named lifecycle choices; dead regular actions and stale requests never escape',()=>{
 const g=snapshot({choice:choice('g4-awaken',3,{data:{id:88991,raw:'private'}}),phase:'choice',clock:{remaining:59999,since:null}});
 expect(window(g,3)).toContain('恢复 1 生命');
 expect(window(g,3)).not.toMatch(/88991|private/);
 expect(window(g,2)).toBe('');
 expect(actionBlockReason(g,3,false,20)).toBeNull();
 expect(attention(g,3)?.text).toContain('觉醒');
 expect(attention(g,2)).toBeNull();
 expect(html(createElement(G4Suspended,{game:g}))).toContain('原行动暂停');
 expect(submit(g,3,{type:'choose',choice:8,accept:true}).command).toBeDefined();
 expect(submit(g,3,{type:'choose',choice:8,accept:false}).command).toBeDefined();
 for(const [seat,intent,at] of [[3,{type:'end'},20],[2,{type:'choose',choice:8,accept:true},20],[3,{type:'choose',choice:9,accept:true},20],[3,{type:'choose',choice:8,accept:true},30000],[3,{type:'choose',choice:8},20],[3,{type:'choose',choice:8,accept:true,cell:'r1c2'},20]] as [number,Intent,number][])
  expect(submit(g,seat,intent,at).command).toBeUndefined();
 expect(actionBlockReason(snapshot(),3,false,20)).toContain('濒死');
 expect(window({...g,version:old},3)).toBe('');
});
it('Man uses one projected target and Howl respects literal limits and affected seats',()=>{
 const g=snapshot();expect(skills(g,0)).toContain('全部 AP 和手牌');expect(skills(g,1)).toBe('');
 expect(submit(g,0,{type:'skill',kind:'g4-man',target:1}).command).toBeDefined();
 expect(submit(g,0,{type:'skill',kind:'g4-man',target:3}).command).toBeUndefined();
 expect(submit(g,0,{type:'skill',kind:'g4-man',target:1,targets:[2]}).command).toBeUndefined();
 const howl=snapshot({active:2});
 expect(submit(howl,2,{type:'skill',kind:'g4-howl',targets:[0,1],target:3}).command).toBeDefined();
 expect(submit(howl,2,{type:'skill',kind:'g4-howl',targets:[],target:1}).command).toBeDefined();
 expect(submit(howl,2,{type:'skill',kind:'g4-howl',targets:[0,0]}).command).toBeUndefined();
 expect(submit(howl,2,{type:'skill',kind:'g4-howl',targets:[3]}).command).toBeUndefined();
 expect(submit(howl,2,{type:'skill',kind:'g4-howl-heal'}).command).toBeDefined();
});
it('piece route and elbow next target use only valid actor choices, never raw transient fields',()=>{
 const g=snapshot({phase:'choice',choice:choice('g4-token-move',1,{cells:['r1c2'],data:{id:1,generation:1729,turn:1730}})});
 expect(window(g,1)).toMatch(/棋子 1.*r1c2/);expect(window(g,0)).toBe('');
 expect(window(g,1)).not.toMatch(/1729|1730|r2c2/);
 expect(submit(g,1,{type:'choose',choice:8,cell:'r1c2'}).command).toBeDefined();
 expect(submit(g,1,{type:'choose',choice:8,cell:'r2c2'}).command).toBeUndefined();
 expect(submit(g,1,{type:'choose',choice:8,accept:false}).command).toBeDefined();
 const elbow=snapshot({phase:'choice',choice:choice('g4-elbow-next',0,{targets:[1]})});
 expect(window(elbow,0)).toContain('S2 ·');
 expect(window(elbow,0)).not.toContain('S3 ·');
 expect(submit(elbow,0,{type:'choose',choice:8,target:1}).command).toBeDefined();
 expect(submit(elbow,0,{type:'choose',choice:8,target:2}).command).toBeUndefined();
});
