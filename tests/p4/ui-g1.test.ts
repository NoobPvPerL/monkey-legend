import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {P4_G1_RULE_VERSION as V,P4_G0_RULE_VERSION as G0} from '../../packages/game-data/src/index';
import {GodLobby,GodChoice,GodRules,GodBans,ImagineAction} from '../../apps/client/src/P4Gods';
import {imagineBlockReason} from '../../apps/client/src/p4-god-guards';
import {prepareGameCommand} from '../../apps/client/src/interaction-guards';
import DraftBoard from '../../apps/client/src/DraftBoard';
import type {DraftView} from '../../packages/game-core/src/draft';
import type {OnlineGame,RoomSnapshot,Intent} from '../../packages/online/src/protocol';

const noop=()=>{};
const held=['basic-002#01','basic-002#02','basic-002#03','basic-002#04'];
const game=(overrides:Partial<OnlineGame>={})=>({
 version:V,active:0,phase:'action',revision:5,clock:{remaining:60000,since:0},choice:null,
 players:[{character:'god-010',hand:held,ap:3,hp:4}],actions:{stage4:{imagine:{available:true,targets:[1,2,3]}}},
 ...overrides
} as OnlineGame);
const room=(overrides:Partial<RoomSnapshot>={})=>({
 role:'player',roomId:'room',memberId:'p',host:'p',status:'lobby',seat:0,epoch:1,matchId:'match',
 ...overrides
} as RoomSnapshot);
const lobby=(s:RoomSnapshot)=>renderToStaticMarkup(createElement(GodLobby,{room:s,disabled:false,configure:noop}));
const control=(g:OnlineGame,seat=0)=>renderToStaticMarkup(createElement(GodChoice,{game:g,seat,blocked:false,send:noop}));
const choice=(overrides:Record<string,unknown>)=>({actor:0,id:10,deadline:30000,...overrides} as OnlineGame['choice']);

it('only a capable lobby host sees the opt-in switch; no old-server, spectator or in-game switch',()=>{
 expect(lobby(room())).toBe('');
 expect(lobby(room({godsEnabled:false}))).toContain('aria-checked="false"');
 expect(lobby(room({godsEnabled:true}))).toContain('aria-checked="true"');
 for(const s of [room({memberId:'q'}),room({role:'spectator',seat:null}),room({status:'finished'})]){
  const html=lobby({...s,godsEnabled:true});
  expect(html).not.toContain('switch');
  expect(html).toContain('神牌混选');
 }
 expect(lobby(room({status:'drafting',godsEnabled:true}))).toBe('');
});

it('v26 draft fails closed for observers and other seats even with a stale owner offer; v25 stays unchanged',()=>{
 const draft=(seat:number|null,catalogVersion:typeof V|typeof G0)=>renderToStaticMarkup(createElement(DraftBoard,{
  seat,serverTime:1,members:[],busy:false,send:noop,
  draft:{catalogVersion,status:'choosing',mode:'ffa',order:[0,1,2,3],selected:[null,null,null,null],
   offer:{id:42,actor:0,candidates:catalogVersion===V?['god-003','god-006','god-010']:['character-001','character-002','character-003'],deadline:30000}} as DraftView
 }));
 expect(draft(0,V)).toContain('中立 · 自选空陆地出生');
 for(const other of [1,null])expect(draft(other,V)).not.toMatch(/选择May|选择乔纳森|draft-candidate/);
 expect(draft(null,G0)).toContain('draft-candidates');
 expect(draft(null,G0)).not.toContain('神牌');
});

it('birth and reclaim are actor-only, including private source and represented entity; v25 remains closed',()=>{
 const birth=game({choice:choice({kind:'god-birth',cells:['r1c1']})});
 const reclaim=game({choice:choice({kind:'god-reclaim',source:1,data:{card:'basic-002#01'}})});
 expect(control(birth)).toContain('选择首个出生格');
 expect(control(reclaim)).toContain('S2 使用');
 expect(control(reclaim)).toContain('无视并回收');
 expect(control(reclaim)).not.toContain('#01');
 for(const g of [birth,reclaim]){
  expect(control(g,1)).toBe('');
  expect(control({...g,version:G0})).toBe('');
 }
 expect(control(game({choice:choice({kind:'god-reclaim',data:{card:''}})}))).toContain('这是虚拟牌，不能拿到手。');
});

it('only the four enabled faces can appear in the G1 guide; public bans are per-seat',()=>{
 const rules=(g:OnlineGame)=>renderToStaticMarkup(createElement(GodRules,{game:g}));
 expect(rules(game({version:G0}))).toBe('');
 expect(rules(game()).match(/god-\d{3}\.png/g)?.sort()).toEqual(['god-003.png','god-006.png','god-009.png','god-010.png']);
 const g=game({g1:{allPoison:true,banned:[['帝汶','搏击操'],[],[],[]]}});
 expect(renderToStaticMarkup(createElement(GodBans,{game:g,seat:0}))).toContain('禁用帝汶、搏击操牌');
 expect(renderToStaticMarkup(createElement(GodBans,{game:g,seat:1}))).toBe('');
});

it('imagine is owner-only, retains more than two discards and targets, rejects stale or invalid submissions',()=>{
 const g=game(),s=room({game:g,status:'playing'});
 const submit=(cards:string[],targets:number[]):Intent=>({type:'skill',kind:'imagine',cards,targets});
 const intent=submit(held,[1,2,3]);
 expect(prepareGameCommand(s,s,intent,'r1',1).command).toMatchObject({op:'game',intent});
 expect(prepareGameCommand(s,room({game:game({revision:6})}),intent,'r1',1).command).toBeUndefined();
 expect(prepareGameCommand(s,room({role:'spectator',seat:null,game:g}),intent,'r1',1).command).toBeUndefined();
 for(const bad of [submit([],[1]),submit([held[0],held[0]],[1]),submit(['absent'],[1]),submit(held,[]),
  submit(held,[1,1]),submit(held,[0]),submit(held,[4]),submit(held,[1,2,3,0])])
  expect(prepareGameCommand(s,s,bad,'r2',1).command).toBeUndefined();
 expect(imagineBlockReason({...g,version:G0},0,held,[1])).toBeTruthy();
 expect(imagineBlockReason({...g,active:1},0,held,[1])).toBeTruthy();
 expect(imagineBlockReason({...g,phase:'moving'},0,held,[1])).toBeTruthy();
 const action=(v:OnlineGame)=>renderToStaticMarkup(createElement(ImagineAction,{game:v,seat:0,send:noop,blocked:false}));
 expect(action(g)).toContain('想象一下');
 expect(action({...g,version:G0})).toBe('');
});
