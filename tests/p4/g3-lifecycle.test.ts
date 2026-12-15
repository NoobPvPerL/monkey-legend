import {expect,it} from 'vitest';
import {P4_G3_RULE_VERSION as V,enabledGodIdsForVersion,runtimeForVersion,mapForVersion} from '../../packages/game-data/src/index';
import type {CharacterId} from '../../packages/game-data/src/index';
import {createGame,dispatch,publicView,validateState,legalSteps} from '../../packages/game-core/src/index';
import type {GameState,Command} from '../../packages/game-core/src/types';
import {boardWater} from '../../packages/game-core/src/stage4-board';
import {hActiveAllowed} from '../../packages/game-core/src/p3-h-active';
import {g3EffectiveBread,g3Flooded,g3MountSuspended,g3OctopusWet,g3EffectiveDraw} from '../../packages/game-core/src/p4-g3-state';
import {g3SingleOptions,g3WalkOptions} from '../../packages/game-core/src/p4-g3-move';
import {g2Protected} from '../../packages/game-core/src/p4-g2-state';
import {changeStage4Faction,refreshP4Faction} from '../../packages/game-core/src/stage4-factions';
import {type ResourceState} from '../../packages/game-core/src/stage3-resources';
import {commandSchema} from '../../packages/online/src/protocol';

const fixture=(characters:CharacterId[],first=0,mode:'ffa'|'team'='ffa',version:GameState['version']=V)=>
 createGame({mode,seed:42,first,ruleVersion:version,seats:[0,1,2,3],characters,teams:['A','B','A','B']},1000);
function act(s:GameState,input:Record<string,unknown>,ok=true,at=s.time+1){
 const cmd={id:'g3-'+s.revision,revision:s.revision,actor:s.choice?.actor??s.active,...input} as Command;
 const r=dispatch(s,cmd,at);expect(r.ok,(r.error??'')+' '+JSON.stringify({phase:s.phase,active:s.active,kind:s.choice?.kind,input})).toBe(ok);if(!ok)expect(r.state).toBe(s);
 validateState(r.state);return r.state;
}
function born(s:GameState){
 while(s.choice?.kind==='god-birth'||s.choice?.kind==='h-birth')s=act(s,{type:'choose',choice:s.choice.id,cell:s.choice.cells![0]});
 while(s.choice)s=act(s,{type:'tick'},true,s.choice.deadline);return s;
}
function cells(s:GameState,row:string[]){s.players.forEach((q,i)=>{q.cell=row[i];});return s;}
const wantMove=(s:GameState)=>{s.random.dice=[6];return act(s,{type:'move'});};

it('v28 uses 12 gods, strict intent flags, unchanged 191-card deck, v27 retains its own fields',()=>{
 expect(enabledGodIdsForVersion(V)).toHaveLength(12);
 expect(runtimeForVersion(V).characterIds).toHaveLength(65);
 expect(runtimeForVersion(V).allCards).toEqual(runtimeForVersion('web-v0.1.25').allCards);
 const old=born(fixture(['god-003','god-005','god-013','god-014'],0,'team','web-v0.1.27'));expect(old.p4).not.toHaveProperty('g3');expect(publicView(old,0)).not.toHaveProperty('g3');
 expect(()=>fixture(['god-001','god-005','god-013','god-014'],0,'team','web-v0.1.27')).toThrow();
 const g={op:'game',requestId:'g3',revision:0,matchId:'1580d587-7f17-4c78-bffd-fba502be7d56'};
 expect(commandSchema.safeParse({...g,intent:{type:'skill',kind:'g3-bad-luck',card:'basic-003#1'}}).success).toBe(true);
 for(const i of [{type:'skill',kind:'g3-bad-luck',card:'x',raw:6},{type:'play',card:'x',targets:[1],force:true},{type:'move',waterOnly:'true'},{type:'choose',choice:1,raw:6}])
  expect(commandSchema.safeParse({...g,intent:i}).success).toBe(false);
});
it('Jerry offers only explicit owned judgments; raw stays private, wrong seat and forged fields are immutable',()=>{
 let s=cells(born(fixture(['god-002','character-046','character-048','god-015'],1)),['r2c5','r2c2','r1c8','r4c7']);
 s.random.dice=[1,6];const old=s.events.length;
 s=act(s,{type:'move'});
 expect(s.choice).toMatchObject({kind:'g3-jerry',actor:0,data:{owner:1,reason:'脚短'},paused:true});
 expect(s.choice!.deadline).toBe(s.time+30000);expect(s.random.dice).toEqual([6]);
 expect(publicView(s,1).choice).not.toHaveProperty('options');expect(publicView(s,0).choice!.data).not.toHaveProperty('raw');
 expect(s.events.slice(old).filter(x=>x.type==='dice')).toHaveLength(0);
 act(s,{type:'choose',choice:s.choice!.id,actor:1,option:'6'},false);
 act(s,{type:'choose',choice:s.choice!.id,option:'6',raw:1},false);
 const c=s.choice!.id;s=act(JSON.parse(JSON.stringify(s)),{type:'choose',choice:c,option:'5'});
 expect(s.phase).toBe('moving');expect(s.random.dice).toEqual([]);
 expect(s.events.slice(old).filter(x=>x.type==='dice').map(x=>x.text)).toEqual(['脚短：d6 = 5','基础移动：d6 = 6']);
});
it('Jerry final 6 bypasses programmer replacement, but observes official 6 once; declining goes through old chain',()=>{
 const open=()=>cells(born(fixture(['god-002','character-046','character-033','character-001'],1)),['r2c5','r2c2','r1c8','r4c7']);
 // Founder-era programmer may first be offered a start-related roll; no dice in this fixture's start.
 let s=open();s.random.dice=[2,1];s=act(s,{type:'move'});
 expect(s.choice?.kind).toBe('g3-jerry');s=act(s,{type:'choose',choice:s.choice!.id,option:'6'});
 expect(s.choice).toMatchObject({kind:'h-six',actor:3,data:{value:6}});expect(s.stage3!.g!.programUsed[2]).toBe(false);
 expect(s.events.filter(x=>x.type==='dice'&&x.text.startsWith('脚短'))).toHaveLength(1);
 // A pass definitely reaches programmer before anyone else, and logs raw exactly once.
 let t=open();t.random.dice=[2,1];t=act(t,{type:'move'});t=act(t,{type:'choose',choice:t.choice!.id});
 expect(t.choice).toMatchObject({kind:'g-program',actor:2});expect(t.events.filter(x=>x.type==='dice'&&x.text==='脚短：d6 = 2')).toHaveLength(1);
});
it('Jerry excludes teammates, same-region diagonals, and basic movement dice; far same-row enemy qualifies',()=>{
 const chars=['god-002','character-046','character-048','god-015'] as CharacterId[];
 let s=cells(born(fixture(chars,1)),['r1c4','r2c3','r1c8','r4c7']);s.random.dice=[4,6];s=act(s,{type:'move'});expect(s.choice).toBeNull();
 s=cells(born(fixture(chars,1,'team')),['r2c8','r2c2','r1c8','r4c7']);s.players[1].team='A';s.players[2].team='B';s.random.dice=[4,6];s=act(s,{type:'move'});expect(s.choice).toBeNull();
 s=cells(born(fixture(chars,1)),['r2c8','r2c2','r1c8','r4c7']);s.random.dice=[4,6];s=act(s,{type:'move'});
 expect(s.choice?.kind).toBe('g3-jerry');
});
it('霉运 only targets cross enemies, preserves both shields and max HP, pays genuine entity once',()=>{
 let s=cells(born(fixture(['god-002','character-048','god-015','character-025'])),['r1c1','r1c7','r3c8','r4c2']);
 s.players[1].shield=2;s.p4!.g2!.fallShield[1]=3;
 const card=s.players[0].hand[0],hp=s.players[1].hp,maxHp=s.players[1].maxHp,ap=s.players[0].ap;
 s=act(s,{type:'skill',kind:'g3-bad-luck',card});
 expect(s.players[1]).toMatchObject({hp:hp-1,maxHp,shield:2});expect(s.p4!.g2!.fallShield[1]).toBe(3);
 expect(s.p4!.g3!.jerryUsed[0]).toBe(s.stage3!.turn);expect(s.discard).toContain(card);expect(s.players[0].ap).toBe(ap);
 act(s,{type:'skill',kind:'g3-bad-luck',card:s.players[0].hand[0]},false);
});
it('storm snapshots old water, hits through two shields, then floods without remapping poison or discarding instantly',()=>{
 let s=cells(born(fixture(['character-048','god-015','character-036','god-003'])),['r1c1','r1c5','r4c6','r2c3']);
 s.players[1].hp=1;s.players[2].shield=2;s.p4!.g2!.fallShield[2]=3;s.p4!.courses[0]='course-001';s.p4!.g1!.allPoison=true;s.safe=[];
 const hp=s.players[2].hp,m=s.players[2].maxHp,land=s.players[3].hp,hands=s.players.slice(2).map(x=>x.hand.length),old=s.classic!.poison.slice();
 s=act(s,{type:'course',kind:'execute',target:1});
 expect(s.p4!.g3!.flooded).toBe(true);expect(s.players[2]).toMatchObject({hp:hp-2,shield:2,maxHp:m});
 expect(s.players[3].hp).toBe(land);expect(s.players.slice(2).map(x=>x.hand.length)).toEqual(hands);expect(s.classic!.poison).toEqual(old);
 expect(s.safe).toEqual([]);expect(mapForVersion(V).cells.every(c=>boardWater(s,c.id,0))).toBe(true);
 expect(s.events.findIndex(x=>x.type==='damage')).toBeLessThan(s.events.findIndex(x=>x.text.startsWith('风暴：')));
});
it('full water permits native and equipped walkers while suspending old 063 but retaining exactly one real mount',()=>{
 let s=cells(born(fixture(['god-015','character-036','god-002','character-025'])),['r2c2','r4c5','r1c8','r4c2']);
 const mount=s.deck.find(c=>c.startsWith('basic-063#'))!;
 s.deck.splice(s.deck.indexOf(mount),1);s.stage3!.equipment[0].push(mount);s.stage3!.equipmentSources[mount]={origin:'card',actor:0,faction:s.players[0].faction,roleModifiers:[]};
 s.p4!.g3!.flooded=true;s.players[0].ap=0;s.random.dice=[6];validateState(s);
 expect(g3Flooded(s)).toBe(true);expect(g3MountSuspended(s,'basic-063')).toBe(true);expect(publicView(s,3).g3?.suspendedMounts[0]).toEqual([mount]);
 act(s,{type:'move'},false);s=act(s,{type:'move',waterOnly:true});
 expect(s.movement).toMatchObject({waterOnly:true,remaining:3,costDue:false});
 s=act(s,{type:'step',path:[legalSteps(s)[0]]});
 expect(s.players[0].ap).toBe(0);expect(s.stage3!.equipment[0]).toEqual([mount]);
 s=act(s,{type:'stop'});s.active=1;s.phase='action';s.players[1].ap=5;s.random.dice=[6];
 s=act(s,{type:'move'});expect(legalSteps(s).length).toBeGreaterThan(0);
});
it('submerged Octopus suspends existing restrictions but retains their records and no refund of paid resources',()=>{
 const s=cells(born(fixture(['god-015','god-002','god-005','character-048'],0,'team')),['r2c2','r1c7','r1c8','r4c2']);
 const a=0,ap=s.players[a].ap;s.p4!.g1!.banned[a]=['帝汶'];s.stage3!.breadBlocked[a]=true;s.stage4!.drawBlocked[a]=true;
 s.p4!.g2!.silence[a]=[{source:1,root:'death:1:3',until:null}];
 changeStage4Faction(s,a,'dimon');
 expect(hActiveAllowed(s,a)).toBe(false);expect(s.players[a].faction).toBe('帝汶家族');
 s.players[a].cell='r4c6';refreshP4Faction(s,a);
 expect(g3OctopusWet(s,a)).toBe(true);expect(hActiveAllowed(s,a)).toBe(true);expect(g3EffectiveBread(s,a)).toBe(false);
 expect(g3EffectiveDraw(s,a)).toBe(false);expect(g2Protected(s,a,1,'course-active')).toBe(true);expect(g2Protected(s,a,1,'environment')).toBe(false);
 expect(s.players[a].faction).toBe('中立');expect(s.stage4!.conversion[a]).toBe('dimon');expect(s.players[a].ap).toBe(ap);
 s.players[a].cell='r2c2';refreshP4Faction(s,a);
 expect(hActiveAllowed(s,a)).toBe(false);expect(g3EffectiveBread(s,a)).toBe(true);expect(s.players[a].faction).toBe('帝汶家族');
});
it('八爪 has equal orthogonal hops, private legal options, persisted choice, one redirect and no fee replay',()=>{
 let s=cells(born(fixture(['god-015','character-048','god-002','character-025'],1)),['r4c2','r2c3','r4c8','r1c8']);
 s=wantMove(s);const ap=s.players[1].ap,origin=s.players[1].cell;
 const orig=[legalSteps(s)[0]],alts=g3WalkOptions(s,orig,legalSteps);expect(Object.keys(alts).length).toBeGreaterThan(0);
 s=act(s,{type:'step',path:orig});
 expect(s.choice?.kind).toBe('g3-octopus');expect(s.players[1].cell).toBe(origin);
 expect(publicView(s,1).choice).not.toHaveProperty('options');expect(s.choice?.options).toEqual(alts);
 act(s,{type:'choose',choice:s.choice!.id,option:'r9c9'},false);
 const [option,best]=Object.entries(alts)[0];s=act(JSON.parse(JSON.stringify(s)),{type:'choose',choice:s.choice!.id,option});
 expect(s.players[1].cell).toBe(best[0]);expect(s.p4!.g3!.octopusTurn).toBe(s.stage3!.turn);
 expect(s.players[1].ap).toBe(ap);while(s.choice)s=act(s,{type:'tick'},true,s.choice.deadline);if(s.movement&&s.phase==='moving')s=act(s,{type:'stop'});
 expect(s.players[1].ap).toBe(ap-1);
});
it('八爪 teleport options match original Manhattan distance exactly and cannot gain academy access',()=>{
 const s=cells(born(fixture(['god-015','character-048','god-002','character-025'],1)),['r4c2','r2c3','r4c8','r1c8']);
 const alts=g3SingleOptions(s,1,'r2c3','r2c6','teleport');
 const map=mapForVersion(V).map;
 expect(Object.keys(alts).length).toBeGreaterThan(0);
 for(const [k,path] of Object.entries(alts)){const c=map[k];expect(Math.abs(c.row-2)+Math.abs(c.col-3)).toBe(3);expect(c.region).not.toBe('云上学府');expect(path).toEqual([k]);}
});

for(const mode of ['ffa','team'] as const)it(mode+' v28 unarranged play reaches a result across saved active rolls, death jobs, and 191 cards',()=>{
 let s=fixture(['god-001','god-002','god-012','god-015'],0,mode);
 for(let i=0;i<850&&!s.result;i++){
  s=JSON.parse(JSON.stringify(s));validateState(s);
  s=s.choice?act(s,{type:'tick'},true,s.choice.deadline):act(s,{type:'end'});
 }
 expect(s.result).not.toBeNull();expect(s.phase).toBe('over');expect(s.p4!.g3!.barrage).toEqual([]);
 expect(s.players.some(q=>q.godState?.confirmedDeaths)).toBe(true);
});

it('a long time jump stops after one fresh barrage boundary without rolling back or ending the death',()=>{
 let s=cells(born(fixture(['god-012','character-048','character-025','character-008'],1)),['r2c3','r2c2','r1c8','r4c8']);
 s.players[0].hp=1;s.players[0].ap=500;
 s.players[1].hp=1000;s.players[1].maxHp=1000;
 s.p4!.courses[1]='course-001';s.random.dice=Array(40).fill(1);
 s=act(s,{type:'course',kind:'execute',target:0});expect(s.choice?.kind).toBe('g3-barrage');
 const first=s.choice!.id,at=s.time+3_000_000;
 s=act(s,{type:'tick'},true,at);
 expect(s.choice?.kind).toBe('g3-barrage-continue');expect(s.choice!.id).toBeGreaterThan(first);
 expect(s.p4!.g3!.barrage[0].sent).toBe(8);expect(s.p4!.g3!.barrage[0].ap).toBeGreaterThan(490);
 const one=s.choice!.id;
 s=act(s,{type:'tick'},true,at+1);
 expect(s.choice?.kind).toBe('g3-barrage-continue');expect(s.choice!.id).toBeGreaterThan(one);
 expect(s.p4!.g3!.barrage[0].sent).toBe(16);
});
