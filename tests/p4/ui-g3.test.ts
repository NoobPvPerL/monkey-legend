import {createElement} from 'react';
import {renderToStaticMarkup as html} from 'react-dom/server';
import {expect,it} from 'vitest';
import {P4_G3_RULE_VERSION as V} from '../../packages/game-data/src/index';
import {GodLobby,GodRules} from '../../apps/client/src/P4Gods';
import {G3Choice,G3MapBadges,G3Skills} from '../../apps/client/src/P4GodsG3';
import {g3ActionReason} from '../../apps/client/src/p4-g3-controls';
import {actionBlockReason,prepareGameCommand,playBlockReason} from '../../apps/client/src/interaction-guards';
import {createGame,publicView} from '../../packages/game-core/src/index';
import {EquipmentLine} from '../../apps/client/src/Stage3Status';
import type {Intent,OnlineGame,RoomSnapshot} from '../../packages/online/src/protocol';
const old='web-v0.1.27',noop=()=>{};
const p=[
 {character:'god-012',hp:3,maxHp:3,ap:1,hand:['basic-003#01'],shield:0},
 {character:'god-002',hp:3,maxHp:3,ap:2,hand:['basic-003#02'],shield:0},
 {character:'god-015',hp:3,maxHp:3,ap:0,hand:[],shield:0},
 {character:'god-001',hp:3,maxHp:3,ap:1,hand:['basic-003#03'],shield:0},
];
const game=(more:Partial<OnlineGame>={})=>({
 version:V,players:p,stage4:{offMap:[]},revision:3,choice:null,phase:'action',active:0,clock:{remaining:60000,since:0},
 actions:{stage4:{g3Cards:{sixBA:true,firstBall:true,ballTargets:[1,2]},g3BadLuck:{available:true,cards:['basic-003#02'],targets:[2],cost:0},g3WaterWalk:true}},
 ...more
} as OnlineGame);
const room=(g:OnlineGame,seat=0)=>({game:g,seat,role:'player',memberId:'m',host:'m',roomId:'r',matchId:'match',epoch:1,status:'playing'} as RoomSnapshot);
const choice=(kind:string,a:number,more={})=>({id:8,kind,actor:a,paused:true,deadline:30000,...more} as OnlineGame['choice']);
function window(g:OnlineGame,seat:number){return html(createElement(G3Choice,{game:g,seat,blocked:false,send:noop}));}
function submit(g:OnlineGame,seat:number,intent:Intent,now=20){const s=room(g,seat);return prepareGameCommand(s,s,intent,'r',now);}

it('twelve playable reference faces in v28 only; v27 keeps exactly eight',()=>{
 const lobby=html(createElement(GodLobby,{room:{...room(game()),game:null,draft:{catalogVersion:V} as RoomSnapshot['draft'],godsEnabled:true,status:'lobby'},disabled:false,configure:noop}));
 expect(lobby).toContain('十二张神牌');
 const refs=(version:OnlineGame['version'])=>html(createElement(GodRules,{game:game({version})})).match(/god-\d{3}.png/g)?.sort();
 expect(refs(V)).toEqual(['001','002','003','005','006','007','009','010','012','013','014','015'].map(n=>'god-'+n+'.png'));
 expect(refs(old)).toHaveLength(8);
});
it('fog decoration does not imply water; both can coexist, and v27 renders neither new badge',()=>{
 const layer=(g:OnlineGame)=>html(createElement(G3MapBadges,{game:g}));
 const flags={flooded:false,jerryBackdrop:true,suspendedMounts:[[],[],[],[]]};
 expect(layer(game({g3:flags}))).toContain('仅背景');
 expect(layer(game({g3:flags}))).not.toContain('全图水域');
 expect(layer(game({g3:{...flags,flooded:true}}))).toContain('全图水域');
 expect(layer(game({g3:{...flags,flooded:true},version:old}))).toBe('');
 const equip=(g:OnlineGame)=>html(createElement(EquipmentLine,{game:g,seat:0,onReference:noop}));
 const legacy=publicView(createGame({ruleVersion:old,mode:'ffa',seed:42,seats:[0,1,2,3],characters:['character-013','character-025','character-026','character-048']},1000),0);
 const g=game({g3:{...flags,flooded:true,suspendedMounts:[['basic-063#01'],[],[],[]]},stage3:{...legacy.stage3!,equipment:[['basic-063#01'],[],[],[]]},stage4:legacy.stage4});
 expect(equip(g)).toContain('水域悬置');expect(equip({...g,version:old})).not.toContain('水域悬置');
});
it('Jerry projects only authorized final points, not raw dice; octopus reads only the authorized path map',()=>{
 const j=game({choice:choice('g3-jerry',1,{data:{owner:2,reason:'判定',raw:82901},options:{'1':[],'6':[]}}),phase:'choice'});
 expect(window(j,1)).toContain('最终 6');expect(window(j,1)).not.toMatch(/最终 2|82901/);
 expect(window(j,0)).toBe('');
 expect(submit(j,1,{type:'choose',choice:8,option:'2'}).command).toBeUndefined();
 expect(submit(j,1,{type:'choose',choice:8,option:'6'}).command).toBeDefined();
 const o=game({choice:choice('g3-octopus',2,{options:{path:['r2c1','r3c1']}}),phase:'choice'});
 expect(window(o,2)).toContain('r2c1 → r3c1');expect(window(o,0)).toBe('');
 expect(submit(o,2,{type:'choose',choice:8,option:'forged'}).command).toBeUndefined();
 expect(submit(o,2,{type:'choose',choice:8,option:'path'}).command).toBeDefined();
});
it('a dead ancestor can submit only the narrow authorized barrage choice and preserves order',()=>{
 const g=game({players:p.map((v,i)=>i===0?{...v,hp:0}:v) as OnlineGame['players'],choice:choice('g3-barrage',0,{targets:[1,2,3]}),phase:'choice'});
 expect(window(g,0)).toContain('确认发球顺序');expect(window(g,1)).toBe('');
 expect(actionBlockReason(g,0,false,20)).toBeNull();
 expect(submit(g,0,{type:'choose',choice:8,targets:[3,1,2]}).command).toMatchObject({intent:{targets:[3,1,2]}});
 for(const bad of [{type:'choose',choice:8,targets:[3,3]},{type:'choose',choice:8,targets:[0]},{type:'end'}] as Intent[])
  expect(submit(g,0,bad).command).toBeUndefined();
 expect(submit(g,0,{type:'choose',choice:8,targets:[]},30000).command).toBeUndefined();
 expect(window({...g,version:old},0)).toBe('');
});
it('6-BA asks for the precise physical selection and no stale extra options',()=>{
 const g=game({choice:choice('g3-abandon',1,{source:3,count:1,cards:['basic-003#02']}),phase:'choice'});
 expect(window(g,1)).toContain('确认弃置 1 张');expect(window(g,0)).toBe('');
 expect(submit(g,1,{type:'choose',choice:8,cards:['basic-003#02']}).command).toBeDefined();
 expect(submit(g,1,{type:'choose',choice:8,cards:['basic-003#01']}).command).toBeUndefined();
});
it('converted dodgeball needs exactly one server candidate, and G3 skills use acknowledged costs and cards',()=>{
 const g=game();
 expect(playBlockReason(g,0,'basic-003#01',[2],false,20,{as:'g3-ball'})).toBeNull();
 expect(playBlockReason(g,0,'basic-003#01',[3],false,20,{as:'g3-ball'})).toBeTruthy();
 expect(playBlockReason(g,0,'basic-003#01',[1,2],false,20,{as:'g3-ball'})).toBeTruthy();
 const j=game({active:1}),o=game({active:2});
 expect(html(createElement(G3Skills,{game:j,seat:1,blocked:false,send:noop}))).toContain('霉运 · 弃1张');
 expect(html(createElement(G3Skills,{game:o,seat:2,blocked:false,send:noop}))).toContain('全程留水 · 0 AP');
 expect(g3ActionReason(j,1,{type:'skill',kind:'g3-bad-luck',card:'basic-003#01'})).toBeTruthy();
 expect(g3ActionReason(j,1,{type:'skill',kind:'g3-bad-luck',card:'basic-003#02'})).toBeNull();
});
