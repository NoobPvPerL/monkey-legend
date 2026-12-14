import {expect,it,afterAll,vi} from 'vitest';
import {database,literal,scalar} from '../p2/database';
vi.setConfig({testTimeout:120000});
const db=await database(undefined,40);afterAll(()=>db.close());
import {P4_G4_RULE_VERSION as V,enabledGodIdsForVersion,runtimeForVersion} from '../../packages/game-data/src/index';
import type {CharacterId} from '../../packages/game-data/src/index';
import {createGame,dispatch,publicView,validateState} from '../../packages/game-core/src/index';
import type {GameState,Command,DamageHit} from '../../packages/game-core/src/types';
import {fDamage,fUncapped} from '../../packages/game-core/src/p3-f';
import {g4ActionTurn,g4State,g4Uncapped} from '../../packages/game-core/src/p4-g4-state';
import {hActiveAllowed} from '../../packages/game-core/src/p3-h-active';
import {resourceHealing,revivalCells,type ResourceState} from '../../packages/game-core/src/stage3-resources';
import {commandSchema} from '../../packages/online/src/protocol';

const fixture=(roles:CharacterId[]= ['god-002','god-004','character-048','god-008'],mode:'ffa'|'team'='ffa',first=0)=>
 createGame({mode,seed:42,first,ruleVersion:V,seats:[0,1,2,3],characters:roles,teams:['A','B','B','A'],sortedReshuffles:true},1000);
function act(s:GameState,body:Record<string,unknown>,ok=true,at=s.time+1){
 const cmd={id:'g4-'+s.revision,revision:s.revision,actor:s.choice?.actor??s.active,...body} as Command;
 const r=dispatch(s,cmd,at);expect(r.ok,(r.error??'')+' '+JSON.stringify({c:s.choice?.kind,active:s.active,body})).toBe(ok);
 const sql=scalar<any>(db,'select ml_private.dispatch('+literal(s)+','+literal(cmd)+','+at+')');
 function first(a:any,b:any,path=''):string{
  if(JSON.stringify(a)===JSON.stringify(b))return '';
  if(a===null||b===null||typeof a!=='object'||typeof b!=='object')return path+': '+JSON.stringify(a)?.slice(0,420)+' != '+JSON.stringify(b)?.slice(0,420);
  for(const key of new Set([...Object.keys(a),...Object.keys(b)])){const x=first(a[key],b[key],path+'.'+key);if(x)return x;}
  return '';
 }
 expect(sql.ok,JSON.stringify({sqlError:sql.error,cmd,choice:s.choice?.kind})).toBe(r.ok);
 const diff=first(JSON.parse(JSON.stringify(r.state)),sql.state);
 expect(diff,JSON.stringify({cmd,choice:s.choice?.kind})).toBe('');

 if(!ok)expect(r.state).toBe(s);validateState(r.state);return r.state;
}
function choose(s:GameState,fields:Record<string,unknown>={accept:false}){return act(s,{type:'choose',choice:s.choice!.id,...fields});}
function drain(s:GameState){for(let i=0;i<100&&s.choice;i++)s=act(s,{type:'tick'},true,s.choice.deadline);return s;}
function open(characters?:CharacterId[],mode?:'ffa'|'team',first?:number){
 let s=fixture(characters,mode,first);
 while(s.choice?.kind==='god-birth'||s.choice?.kind==='h-birth')s=choose(s,{cell:s.choice.cells![0]});
 return drain(s);
}
function cells(s:GameState,arr=['r2c2','r2c4','r1c8','r4c2']){s.players.forEach((p,i)=>p.cell=arr[i]);return s;}
function give(s:GameState,a:number,id:string){
 const inHand=s.players[a].hand.find(c=>c.startsWith(id+'#'));if(inHand)return inHand;
 const zones=[s.deck,s.discard,...s.players.map(p=>p.hand)],zone=zones.find(z=>z.some(c=>c.startsWith(id+'#'))),i=zone?.findIndex(c=>c.startsWith(id+'#'))??-1;
 if(!zone||i<0)throw Error('fixture missing card '+id);const c=zone.splice(i,1)[0];s.players[a].hand.push(c);return c;
}
function frame(s:GameState,hits:DamageHit[]){
 const card=give(s,s.active,'basic-045');
 // This fixture injects only root damage; the normal public command dispatcher
 // advances the true health, cards, medicine, choice, and resource code paths.
 s.queue.push(...fDamage(s,hits));return act(s,{type:'skill',kind:'quote-cost',card});
}
const hurt=(target:number,amount:number,source:number|null=0):DamageHit=>({target,amount,source,category:source===null?'environment':'response'});

it('v29 alone grants four G4 roles, no physical card changes, and strict wire declarations',()=>{
 expect(enabledGodIdsForVersion(V)).toHaveLength(16);
 expect(runtimeForVersion(V).characterIds.length).toBe(69);
 expect(runtimeForVersion(V).allCards).toEqual(runtimeForVersion('web-v0.1.25').allCards);
 expect(new Set(runtimeForVersion(V).allCards).size).toBe(191);
 const s=open();expect(g4State(s).roles.map(r=>Boolean(r))).toEqual([false,true,false,true]);expect(s.players[2]).not.toHaveProperty('godState');
 expect(publicView(s,-1).g4).toMatchObject({dying:[],howl:[null,null,null,0],board:{tokens:[]}});
 for(const key of ['zeros','serial','roles','extraReturn','actionTurn'])expect(publicView(s,-1).g4).not.toHaveProperty(key);
 const request={op:'game',requestId:'g4-new',revision:0,matchId:'1580d587-7f17-4c78-bffd-fba502be7d56'};
 for(const intent of [{type:'skill',kind:'g4-howl',targets:[],target:1},{type:'skill',kind:'g4-howl',targets:[1,2]},{type:'skill',kind:'g4-howl-heal'},{type:'skill',kind:'g4-man',target:2}])expect(commandSchema.safeParse({...request,intent}).success).toBe(true);
 for(const intent of [{type:'skill',kind:'g4-howl',targets:[]},{type:'skill',kind:'g4-howl',targets:[1,1]},{type:'skill',kind:'g4-howl',targets:[1],cost:0},{type:'skill',kind:'g4-howl-heal',target:1},{type:'skill',kind:'g4-man',targets:[1,2]}])expect(commandSchema.safeParse({...request,intent}).success).toBe(false);
});

it('naturally submitted Jerry injury wakes Q only at zero, no root/kill/window leaks, after save wakes to exactly one',()=>{
 let s=cells(open());s.players[1].hp=1;s.players[0].shield=0;
 const card=s.players[0].hand[0];s=act(s,{type:'skill',kind:'g3-bad-luck',card});
 expect(s.choice).toMatchObject({kind:'g4-awaken',actor:1,paused:true});
 expect(s.choice!.deadline-s.time).toBe(30000);expect(s.players[1]).toMatchObject({hp:0,eliminated:null});
 expect(s.players[0].kills).toBe(0);expect(s.players[1].godState).toMatchObject({awakenings:0,firstZero:true,dying:true});
 expect(publicView(s,-1).g4!.dying).toEqual([1]);expect(publicView(s,-1).choice).not.toHaveProperty('data');
 act(s,{type:'choose',choice:s.choice!.id,actor:0,accept:true},false);
 act(s,{type:'choose',choice:s.choice!.id,accept:true,cost:0},false);
 s=choose(JSON.parse(JSON.stringify(s)),{accept:true});
 expect(s.choice?.kind).toBe('g4-reload');expect(s.players[1]).toMatchObject({hp:1,maxHp:3});
 expect(s.players[1].godState).toMatchObject({awakenings:1,dying:false});
 expect(g4State(s).vulnerability[0]).toBe(s.p4!.g2!.opportunities[0]+1);
 expect(publicView(s,2).players[1].uncappedHp).toBe(true);
 expect(s.discard).toContain(card);expect(s.players[0].kills).toBe(0);
 s=choose(s);expect(g4State(s).zeros).toEqual([]);
});

it('non-lethal loss and full shield never open a Q zero window; two actual awakenings only',()=>{
 let s=cells(open());s.players[1].shield=1;
 s=frame(s,[hurt(1,1)]);expect(s.players[1].godState!.events).toEqual([]);expect(s.choice).toBeNull();
 s=frame(s,[hurt(1,.5)]);expect(s.players[1].hp).toBe(2.5);expect(s.players[1].godState!.events.map(e=>e.kind)).toEqual(['loss']);
 for(let i=1;i<=2;i++){
  s=frame(s,[hurt(1,9)]);expect(s.choice?.kind).toBe('g4-awaken');
  s=choose(s,{accept:true});s=choose(s);expect(s.players[1].hp).toBe(1);expect(s.players[1].godState!.awakenings).toBe(i);
 }
 s=frame(s,[hurt(1,9)]);expect(s.choice).toBeNull();expect(s.players[1].godState).toMatchObject({firstZero:true,awakenings:2,confirmedDeaths:1});
 expect(s.players[1].eliminated).not.toBeNull();expect(s.players[0].kills).toBe(1);
});

it('medicine restores Q before awakening and reload preserves paid root and paused original action namespace',()=>{
 let s=cells(open(undefined,'team'));s.p4!.courses[2]='course-006';s.players[2].ap=30;s.players[1].hp=1;s.players[1].ap=9;
 const actor=0,card=s.players[0].hand[0],epoch=s.stage3!.turn,starts=s.stage3!.starts.slice(),clock=s.clock.remaining;
 s=act(s,{type:'skill',kind:'g3-bad-luck',card});expect(s.choice).toMatchObject({kind:'course-rescue',actor:2,source:1});
 expect(s.players[1].godState!.awakenings).toBe(0);
 s=choose(s,{accept:true});expect(s.choice?.kind).toBe('g4-reload');expect(s.players[1].hp).toBe(1.5);
 expect(s.players[0].kills).toBe(0);expect(s.discard).toContain(card);expect(s.stage3!.starts).toEqual(starts);
 s=choose(JSON.parse(JSON.stringify(s)),{accept:true});expect(s.active).toBe(1);expect(s.phase).toBe('action');
 expect(g4State(s).extraReturn).toMatchObject({active:actor,cursor:0,scope:{turn:epoch}});
 expect(s.players[1].hand.length).toBe(5);expect(s.players[1].ap).toBe(9);expect(s.stage3!.starts[1]).toBe(starts[1]+1);
 expect(s.players[1].godState!.awakenings).toBe(0);expect(s.cardStack!.stack).toEqual([]);
 s=drain(act(s,{type:'end'}));expect(s.active).toBe(actor);expect(s.phase).toBe('action');
 expect(s.stage3!.starts[actor]).toBe(starts[actor]);expect(s.stage3!.turn).toBe(epoch+1);expect(g4ActionTurn(s)).toBe(epoch);
 expect(s.clock.remaining).toBeLessThanOrEqual(clock);expect(s.clock.remaining).toBeGreaterThan(clock-5);
 expect(s.p4!.g3!.jerryUsed[0]).toBe(epoch);act(s,{type:'skill',kind:'g3-bad-luck',card:s.players[0].hand[0]},false);
});

it('skipped Q insertion consumes an opportunity but neither starts Q nor grants May a benefit',()=>{
 let s=cells(open(['god-002','god-004','god-003','god-013']));s.players[1].hp=1;s.p4!.g2!.skip[1]={source:3,root:1,at:1};
 const mayHand=s.players[2].hand.length,starts=s.stage3!.starts.slice(),count=s.events.filter(e=>e.type==='turn').length;
 s=act(s,{type:'skill',kind:'g3-bad-luck',card:s.players[0].hand[0]});s=choose(s,{accept:true});s=choose(s,{accept:true});
 expect(s.active).toBe(0);expect(s.phase).toBe('action');expect(s.stage3!.starts).toEqual(starts);
 expect(s.p4!.g2!.opportunities[1]).toBe(1);expect(s.p4!.g2!.skip[1]).toBeNull();
 expect(s.players[2].hand.length).toBe(mayHand);expect(s.events.filter(e=>e.type==='turn')).toHaveLength(count);
 expect(g4State(s).extraReturn).toBeNull();
});

it('Q Infinity is a tag not the old monkey trait, half execute excludes it, and ordinary food can heal beyond finite display',()=>{
 let s=cells(open(['god-002','god-004','character-019','character-048']));s.players[1].hp=1;
 s=frame(s,[hurt(1,1)]);s=choose(s,{accept:true});s=choose(s);
 expect(g4Uncapped(s,1)).toBe(true);expect(fUncapped(s as GameState&ResourceState,1)).toBe(false);
 expect(fUncapped(s as GameState&ResourceState,2)).toBe(true);
 s.p4!.courses[0]='course-001';s.players[1].hp=.5;act(s,{type:'course',kind:'execute',target:1},false);
 s.players[1].hp=4;expect(resourceHealing(s as GameState&ResourceState,1,2)).toBe(2);validateState(s);
 s.stage3!.f!.unlimitedCeil[1]=4;expect(resourceHealing(s as GameState&ResourceState,1,2)).toBe(0);
});

it('howl actual source/recipient per hit; self hit once, no shield-only reward; one real committed food',()=>{
 let s=cells(open(['god-008','god-004','character-048','god-002']));
 const p=s.players[0];p.shield=1;
 s=frame(s,[hurt(0,1,0)]);expect(g4State(s).roles[0]!.howl).toBe(0);expect(s.players[0].shield).toBe(0);
 const ap=s.players[0].ap,n=s.players[0].hand.length;
 s=frame(s,[hurt(0,.5,0),hurt(1,.5,0),hurt(2,.5,0)]);
 expect(g4State(s).roles[0]!.howl).toBe(3);expect(s.players[0].ap).toBe(ap+3);expect(s.players[0].hand.length).toBe(n+3);
 const food=give(s,0,'basic-045');s=drain(act(s,{type:'play',card:food,targets:[]}));expect(g4State(s).roles[0]!.howl).toBe(4);
 expect(s.discard).toContain(food);
});

it('howl first zero grants +3 before medicine; after C survivor gets normal +1 but no second rescue',()=>{
 let s=cells(open(['god-002','god-008','character-048','god-004'],'team'));s.p4!.courses[2]='course-006';s.players[2].ap=30;s.players[1].hp=.5;
 s=frame(s,[hurt(1,1)]);expect(s.choice?.kind).toBe('course-rescue');expect(g4State(s).roles[1]!.howl).toBe(3);
 s=choose(s,{accept:true});expect(s.choice).toBeNull();expect(s.players[1].hp).toBe(1.5);expect(g4State(s).roles[1]!.howl).toBe(4);
 s=frame(s,[hurt(1,3)]);expect(s.choice).toBeNull();expect(s.players[1].eliminated).not.toBeNull();expect(g4State(s).roles[1]!.howl).toBe(4);
 expect(s.players[1].godState!.confirmedDeaths).toBe(1);expect(s.players[0].kills).toBe(1);
});

it('howl no-C first rescue is reversible once; malformed/timeout/dying resource gates are authoritative',()=>{
 let s=cells(open(['god-002','god-008','character-048','god-004']));s.players[1].hp=.5;
 s=frame(s,[hurt(1,1)]);expect(s.choice?.kind).toBe('g4-howl-rescue');
 act(s,{type:'skill',kind:'g4-howl-heal',actor:1},false);act(s,{type:'choose',choice:s.choice!.id,cards:[],accept:true},false);
 const declined=drain(structuredClone(s));expect(declined.players[1].hp).toBe(0);expect(g4State(declined).roles[1]!.howl).toBe(3);
 s=choose(s,{accept:true});expect(s.players[1].hp).toBe(1);expect(g4State(s).roles[1]!.howl).toBe(1);
 expect(s.players[0].kills).toBe(0);expect(g4State(s).zeros).toEqual([]);
});

it('separate Howl seal, optional pushes, expiration on actual or skipped opportunities and no duplicate active use',()=>{
 let s=cells(open(['god-008','god-004','character-048','god-002']));
 const ap=s.players[0].ap,positions=s.players.map(q=>q.cell);
 s=act(s,{type:'skill',kind:'g4-howl',targets:[1],target:2});
 expect(s.choice).toMatchObject({kind:'g4-howl-push',actor:1,source:0});expect(publicView(s,-1).choice).not.toHaveProperty('source');
 expect(hActiveAllowed(s,2)).toBe(false);expect(s.players[0].ap).toBe(ap-2);
 const landing=s.choice!.cells![0];s=choose(s,{cell:landing});expect(s.players[1].cell).toBe(landing);expect(s.players[2].cell).toBe(positions[2]);
 act(s,{type:'skill',kind:'g4-howl',targets:[],target:2},false);
 s.p4!.g2!.skip[2]={source:3,root:1,at:1};s=drain(act(s,{type:'end'}));expect(s.active).toBe(1);s=drain(act(s,{type:'end'}));
 expect(s.active).toBe(3);expect(s.stage3!.starts[2]).toBe(0);expect(g4State(s).silence[2]).toBeNull();
});

it('true finite max zero records howl first real loss but does not open self/C or ordinary revival',()=>{
 let s=cells(open(['character-036','god-008','character-048','god-004'],'team'));
 s.p4!.courses[2]='course-006';s.players[2].ap=30;
 s=frame(s,[hurt(1,10)]);expect(s.choice).toBeNull();expect(g4State(s).roles[1]).toMatchObject({howl:3,death:1});
 expect(s.players[1].godState).toMatchObject({firstZero:true,eliminated:true,confirmedDeaths:1});
 expect(revivalCells(s as GameState&ResourceState,1,false)).toEqual([]);
});

it('G4 input rounds end in two complete saved games with exact independent three-token and 191-card ledgers',()=>{
 for(const mode of ['ffa','team'] as const){
  let s=fixture(['god-004','god-008','god-011','god-016'],mode);
  for(let i=0;i<510&&!s.result;i++){
   s=JSON.parse(JSON.stringify(s));validateState(s);
   if(s.choice?.kind==='god-birth')s=choose(s,{cell:s.choice.cells![0]});
   else if(s.choice?.kind==='g4-token-place')s=choose(s,{cell:s.choice.cells![0]});
   else if(s.choice)s=act(s,{type:'tick'},true,s.choice.deadline);
   else s=act(s,{type:'end'});
  }
  expect(s.result).not.toBeNull();expect(g4State(s).board.tokens).toHaveLength(3);expect(g4State(s).zeros).toEqual([]);
 }
});

it('Q weakness adds one only to a qualifying real attack, not zero or environment; wash clears it',()=>{
 let s=cells(open(['god-002','god-004','character-048','god-008']));s.players[1].hp=1;
 s=frame(s,[hurt(1,1)]);s=choose(s,{accept:true});s=choose(s);expect(g4State(s).vulnerability[0]).not.toBeNull();
 const hp=s.players[0].hp;s=frame(s,[hurt(0,0,2),hurt(0,.5,null)]);expect(s.players[0].hp).toBe(hp-.5);
 s.players[0].shield=1;s=frame(s,[hurt(0,.5,2)]);
 expect(s.players[0].hp).toBe(hp-1);expect(s.players[0].shield).toBe(0);
 s.p4!.courses[0]='course-008';s=act(s,{type:'course',kind:'bath'});expect(g4State(s).vulnerability[0]).toBeNull();
 s=frame(s,[hurt(0,.5,2)]);expect(s.players[0].hp).toBe(hp-1.5);
});

it('Q weakness survives the source’s current turn but ends at their next skipped opportunity',()=>{
 let s=cells(open(['god-002','god-004','character-048','god-013']));s.players[1].hp=1;
 s=frame(s,[hurt(1,1)]);s=choose(s,{accept:true});s=choose(s);
 s.p4!.g2!.skip[0]={source:3,root:1,at:2};s=drain(act(s,{type:'end'}));
 expect(s.active).toBe(1);expect(g4State(s).vulnerability[0]).toBe(2);
 for(let i=0;i<4&&g4State(s).vulnerability[0]!==null;i++)s=drain(act(s,{type:'end'}));
 expect(g4State(s).vulnerability[0]).toBeNull();expect(s.stage3!.starts[0]).toBe(1);
});

it('an otherwise eligible Q with two awake charges used can still reload on a later C rescue',()=>{
 let s=cells(open(undefined,'team'));s.players[1].hp=1;
 for(let i=0;i<2;i++){s=frame(s,[hurt(1,9)]);s=choose(s,{accept:true});s=choose(s);}
 expect(s.players[1].godState!.awakenings).toBe(2);
 s.p4!.courses[2]='course-006';s.players[2].ap=30;s.stage4!.drawBlocked[1]=true;
 s=frame(s,[hurt(1,9)]);expect(s.choice?.kind).toBe('course-rescue');s=choose(s,{accept:true});
 expect(s.choice?.kind).toBe('g4-reload');const prior=s.players[1].hand.slice();
 // Skip the extra opportunity so the test sees the real reload, not the next turn reset.
 s.p4!.g2!.skip[1]={source:3,root:1,at:1};
 s=choose(s,{accept:true});expect(s.players[1].godState!.awakenings).toBe(2);
 expect(s.players[1].hand).toEqual([]);expect(prior.every(card=>s.discard.includes(card))).toBe(true);
 expect(s.players[1].ap).toBe(5);expect(s.players[1].hp).toBeGreaterThan(0);
});

it('safe insertion retaining its exact incurred random quote and Q changed board state',()=>{
 let s=cells(open(['god-002','god-004','god-008','character-048']));s.players[1].hp=1;
 const price=give(s,0,'basic-037');s.random.dice=[5];
 s=act(s,{type:'skill',kind:'quote-cost',card:price});
 const quoted=structuredClone(s.stage4!.costs),scope=s.stage3!.costLocks[price];
 const discard=s.players[0].hand.find(c=>c!==price)!;s=act(s,{type:'skill',kind:'g3-bad-luck',card:discard});
 s=choose(s,{accept:true});s=choose(s,{accept:true});expect(s.active).toBe(1);
 expect(s.stage3!.costLocks).toEqual({});expect(s.stage4!.costs.locks).toEqual({});
 const food=give(s,1,'basic-045');s=drain(act(s,{type:'play',card:food,targets:[]}));
 const settledHP=s.players[1].hp;
 s=drain(act(s,{type:'end'}));expect(s.active).toBe(0);expect(s.players[1].hp).toBe(settledHP);
 expect(s.stage4!.costs).toEqual(quoted);expect(s.stage3!.costLocks[price]).toEqual(scope);
 s.random.dice=[6];s=act(s,{type:'skill',kind:'quote-cost',card:price});expect(s.random.dice).toEqual([6]);expect(s.stage4!.costs).toEqual(quoted);
});

it('two confirmed lethal hits in one frame keep the first body untouched while the second rescue window is open',()=>{
 let s=cells(open());s.players[1].hp=1;s.players[3].hp=.5;
 const hand=s.players[3].hand.slice(),ap=s.players[3].ap;
 s=frame(s,[hurt(3,1),hurt(1,1)]);expect(s.choice?.kind).toBe('g4-howl-rescue');
 s=choose(s);expect(s.choice?.kind).toBe('g4-awaken');
 expect(s.players[3]).toMatchObject({hp:0,eliminated:null,hand,ap});
 expect(s.players[0].kills).toBe(0);expect(g4State(s).zeros.map(z=>[z.actor,z.stage])).toEqual([[3,'finalize'],[1,'response']]);
 s=choose(JSON.parse(JSON.stringify(s)));expect(s.choice).toBeNull();expect(g4State(s).zeros).toEqual([]);
 expect(s.players[0].kills).toBe(2);expect(s.players[1].eliminated).not.toBeNull();expect(s.players[3].eliminated).not.toBeNull();
 expect(s.players[1].godState!.confirmedDeaths).toBe(1);expect(s.players[3].godState!.confirmedDeaths).toBe(1);
});

it('awakened Q eats a real food above the finite display and honors the old lock-wound cap',()=>{
 let s=cells(open(['god-002','god-004','god-008','character-048']));
 s.players[1].hp=1;
 s=frame(s,[hurt(1,1)]);s=choose(s,{accept:true});s=choose(s);
 s=drain(act(s,{type:'end'}));expect(s.active).toBe(1);
 s.players[1].hp=4;s.players[1].ap=10;
 const food=give(s,1,'basic-045');
 s=drain(act(s,{type:'play',card:food,targets:[]}));
 expect(s.players[1].hp).toBeGreaterThan(4);
 expect(s.players[1].maxHp).toBe(3);
});
