import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {P4_G2_RULE_VERSION as V} from '../../packages/game-data/src/index';
import {GodLobby,GodRules} from '../../apps/client/src/P4Gods';
import {G2Choice,G2Shield,G2Skills,G2Status} from '../../apps/client/src/P4GodsG2';
import DraftBoard from '../../apps/client/src/DraftBoard';
import {actionBlockReason,prepareGameCommand} from '../../apps/client/src/interaction-guards';
import type {Intent,OnlineGame,RoomSnapshot} from '../../packages/online/src/protocol';
import type {DraftView} from '../../packages/game-core/src/draft';

const noop=()=>{};
const old='web-v0.1.26',earlier='web-v0.1.25';
const players=[
 {character:'god-014',hp:3,ap:2,shield:2,fallShield:11.5,effectiveShield:13.5},
 {character:'god-007',hp:3,ap:3,shield:0},
 {character:'god-013',hp:1.5,ap:0,shield:0},
 {character:'god-005',hp:3,ap:3,shield:0}
];
const game=(overrides:Partial<OnlineGame>={})=>({
 version:V,players,revision:11,phase:'action',active:0,choice:null,clock:{remaining:60000,since:0},
 actions:{stage4:{g2Seal:{available:true,targets:[1,3],cost:1},g2Guard:{available:true,targets:[0],cost:1},g2Contest:{available:true,targets:[1,2,3],cost:2}}},
 ...overrides
} as OnlineGame);
const room=(g:OnlineGame,seat=0)=>({seat,game:g,role:'player',memberId:'one',host:'one',roomId:'r',matchId:'m',epoch:1,status:'playing'} as RoomSnapshot);
const choice=(kind:string,actor:number,extra={})=>({id:25,paused:true,deadline:30000,kind,actor,...extra} as OnlineGame['choice']);
const view=(g:OnlineGame,seat:number)=>renderToStaticMarkup(createElement(G2Choice,{game:g,seat,blocked:false,send:noop}));
const submit=(g:OnlineGame,seat:number,intent:Intent,at=10)=>{const s=room(g,seat);return prepareGameCommand(s,s,intent,'request',at);};

it('only v27 and authorized lobby rooms describe the expanded eight-god pool',()=>{
 const lobby=(g:OnlineGame|null)=>renderToStaticMarkup(createElement(GodLobby,{room:{...room(g??game()),status:'lobby',game:g,godsEnabled:true},disabled:false,configure:noop}));
 expect(lobby(game({version:V}))).toContain('八张神牌');
 expect(lobby(game({version:old}))).toContain('加入 May、草帝汶、猴二、乔纳森');
 const rules=(version:OnlineGame['version'])=>renderToStaticMarkup(createElement(GodRules,{game:game({version})}));
 const refs=(version:OnlineGame['version'])=>rules(version).match(/god-\d{3}\.png/g)?.sort()??[];
 expect(refs(V)).toEqual(['003','005','006','007','009','010','013','014'].map(id=>'god-'+id+'.png'));
 expect(refs(old)).toHaveLength(4);expect(rules(earlier)).toBe('');
});

it('v27 draft renders three authorized candidates; spectators and other seats cannot see a stale offer',()=>{
 const draft=(seat:number|null)=>renderToStaticMarkup(createElement(DraftBoard,{seat,
  draft:{version:'draft-v1',revision:1,teams:['A','B','A','B'],catalogVersion:V,status:'choosing',mode:'ffa',order:[0,1,2,3],selected:[null,null,null,null],
   offer:{id:51,actor:0,candidates:['god-007','god-014','character-006'],deadline:30000}} as DraftView,
  members:[],serverTime:1000,busy:false,send:noop}));
 const html=draft(0);
 expect(html).toMatch(/选择呆呆/);expect(html).toMatch(/选择曦/);
 expect(html.match(/class="draft-candidate /g)).toHaveLength(3);
 for(const seat of [1,null])expect(draft(seat)).not.toMatch(/draft-candidate|选择曦|选择呆呆/);
});

it('shield projection and public badges separate ordinary, fall, total, guard, seal and skip',()=>{
 const statusGame=game({g2:{opportunities:[1,1,1,1],births:null,guards:[[{source:2,root:'r',until:2}],[],[],[]],silence:[[{source:1,root:'r',until:null}],[],[],[]],skip:[{source:2,root:'r',at:2},null,null,null]}});
 const shield=(g:OnlineGame,detail=false)=>renderToStaticMarkup(createElement(G2Shield,{game:g,seat:0,detail}));
 expect(shield(statusGame)).toContain('普通盾 2/2，陨落盾 11.5，合计 13.5');
 expect(shield(statusGame,true)).toContain('共 13.5');
 const badges=(g:OnlineGame)=>renderToStaticMarkup(createElement(G2Status,{game:g,seat:0}));
 expect(badges(statusGame)).toMatch(/守护神.*封技.*封印时间/);
 expect(shield({...statusGame,version:old})).toBe('<span title="护盾">◇ 2</span>');
 expect(badges({...statusGame,version:old})).toBe('');
});

it('Dada reaction and path UI are actor-only and use fresh authoritative options',()=>{
 const echo=game({choice:choice('g2-echo',1,{source:0,data:{identity:'card:basic-003'}}),phase:'choice'});
 expect(view(echo,1)).toContain('你说 · 0 AP');expect(view(echo,0)).toBe('');
 expect(submit(echo,1,{type:'choose',choice:25,accept:false}).command).toBeDefined();
 expect(submit(echo,1,{type:'choose',choice:25}).command).toBeUndefined();
 const path=game({choice:choice('g2-echo-move',1,{options:{'r2c1:r3c1':['r2c1','r3c1']}}),phase:'choice'});
 expect(view(path,1)).toContain('r2c1 → r3c1');expect(view(path,0)).toBe('');
 expect(view({...path,version:old},1)).toBe('');
 for(const [s,intent] of [[0,{type:'choose',choice:25,option:'r2c1:r3c1'}],[1,{type:'choose',choice:25,option:'r3c1:r2c1'}],[1,{type:'choose',choice:26}]] as const)
  expect(submit(path,s,intent).command).toBeUndefined();
 expect(submit(path,1,{type:'choose',choice:25,option:'r2c1:r3c1'}).command).toBeDefined();
});

it('only the dead Xi can finish its pending return, not play, revive, or act after its deadline',()=>{
 const g=game({players:players.map((p,i)=>i===0?{...p,hp:0}:p) as OnlineGame['players'],choice:choice('g2-xi-return',0,{targets:[1,3]}),phase:'choice'});
 expect(view(g,0)).toContain('放弃陨落选择');expect(view(g,1)).toBe('');
 expect(actionBlockReason(g,0,false,10)).toBeNull();
 expect(submit(g,0,{type:'choose',choice:25,targets:[3,1]}).command).toBeDefined();
 expect(submit(g,0,{type:'choose',choice:25,targets:[]}).command).toBeDefined();
 expect(submit(g,0,{type:'choose',choice:25}).command).toBeUndefined();
 for(const bad of [{type:'choose',choice:25,targets:[2]},{type:'choose',choice:25,targets:[1,1]},{type:'choose',choice:25,accept:true},{type:'end'}] as Intent[])
  expect(submit(g,0,bad).command).toBeUndefined();
 expect(submit(g,0,{type:'choose',choice:25,targets:[]},30000).command).toBeUndefined();
 const pre=room(g,0),watch={...pre,role:'spectator',seat:null} as RoomSnapshot;
 expect(prepareGameCommand(pre,watch,{type:'choose',choice:25},'watch',10).command).toBeUndefined();
});

it('new skills only render for the active named character and cannot submit spoofed contest targets',()=>{
 const g=game();
 const skills=(game:OnlineGame,seat:number)=>renderToStaticMarkup(createElement(G2Skills,{game,seat,blocked:false,send:noop}));
 expect(skills(g,0)).toContain('物化生年一 · 2 AP');expect(skills(g,1)).toBe('');
 expect(skills({...g,version:old},0)).toBe('');
 expect(skills({...g,active:2},2)).toMatch(/封印时间 · 1 HP.*高唐守护神 · 1 HP/);
 const contest=(targets:number[]):Intent=>({type:'skill',kind:'g2-xi-contest',targets});
 expect(submit(g,0,contest([1,2,3])).command).toBeDefined();
 for(const bad of [[],[0],[4],[1,1],[1,2,3,4]])expect(submit(g,0,contest(bad)).command).toBeUndefined();
});
