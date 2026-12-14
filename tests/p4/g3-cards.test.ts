import {afterAll,expect,it} from 'vitest';
import {createGame,dispatch,publicView,validateState} from '../../packages/game-core/src/index';
import type {Command,GameState,Setup} from '../../packages/game-core/src/types';
import {mapForVersion} from '../../packages/game-data/src/index';
import {g3BarrageOwned,g3CardActions} from '../../packages/game-core/src/p4-g3-cards';
import {gPhysicalEquipment} from '../../packages/game-core/src/p3-g-equipment';
import {give,equip} from '../p2/p3-fixture';

import {database,scalar,literal} from '../p2/database';
const db=await database(undefined,39);
afterAll(()=>db.close());
let serial=0;
const actors=['god-001','character-013','character-025','character-048'];
const map=mapForVersion('web-v0.1.28'), first=map.map['r2c4'], same=map.cells.find(x=>x.region===first.region&&x.id!==first.id)!;
const spots=[first.id,same.id,...map.cells.filter(x=>x.terrain==='land'&&!['r2c4',same.id].includes(x.id)).slice(0,2).map(x=>x.id)];
function go(s:GameState,body:Record<string,unknown>,ok=true,at=s.time+1){
 const cmd={id:'g3-cards-'+ ++serial,actor:s.choice?.actor??s.active,revision:s.revision,...body} as Command;
 const result=dispatch(s,cmd,at);
 const sql=scalar<ReturnType<typeof dispatch>>(db,`select ml_private.dispatch(${literal(s)},${literal(cmd)},${at})`);
 expect(sql.ok,sql.error).toBe(ok);
 const normalized=JSON.parse(JSON.stringify(result.state));
 function delta(x:any,y:any,path='$'):string[]{
  if(x===y)return [];
  if(x==null||y==null||typeof x!=='object'||typeof y!=='object')return [`${path}: ts=${JSON.stringify(x)?.slice(0,200)} sql=${JSON.stringify(y)?.slice(0,200)}`];
  return [...new Set([...Object.keys(x),...Object.keys(y)])].flatMap(k=>delta(x[k],y[k],path+'.'+k));
 }
 const mismatch=delta(normalized,sql.state);
 if(mismatch.length)throw Error(cmd.type+' '+JSON.stringify(body)+' diff count '+mismatch.length+'\n'+mismatch.slice(0,12).join('\n'));
 expect(result.ok,result.error).toBe(ok);
 if(ok)validateState(result.state);else expect(result.state).toEqual(s);
 return result.state;
}
function choose(s:GameState,body:Record<string,unknown>={}){return go(s,{type:'choose',choice:s.choice!.id,...body});}
function fixture(characters=actors,positions=spots){
 let s=createGame({mode:'ffa',seed:42,seats:[0,1,2,3],first:0,ruleVersion:'web-v0.1.28',characters:characters as Setup['characters']},1000);
 while(s.choice?.kind==='god-birth'||s.choice?.kind==='h-birth')s=choose(s,{cell:s.choice.cells![0]});
 for(const q of s.players){s.deck.push(...q.hand);q.hand=[];q.ap=20;q.cell=positions[q.seat];}
 s.phase='action';s.queue=[];s.choice=null;s.clock={remaining:60000,since:s.time};validateState(s);return s;
}
function play(s:GameState,card:string,targets:number[]=[],extra={}){
 give(s,s.active,card);
 return go(s,{type:'play',card,targets,...extra});
}
function conserved(s:GameState,barrage=false){
 const all=[...s.deck,...s.discard,...s.resolving,...s.players.flatMap(p=>p.hand),
  ...s.stage3!.equipment.flat().filter(c=>!c.includes('~g')),...gPhysicalEquipment(s),...g3BarrageOwned(s)];
 expect(all.length).toBe(191);expect(new Set(all).size).toBe(191);
 if(!barrage)expect(s.p4!.g3!.barrage).toEqual([]);
}
it('6-BA 一：原牌强制不掷命中、不弹 easy、真伤不减上限，Strong 按实损学牌',()=>{
 let s=fixture(['god-001','god-005','character-002','character-048']);
 s.players[1].shield=2;s.p4!.g2!.fallShield[1]=3;s.random.dice=[1,5,6];
 s=play(s,'basic-006#01',[1],{sixBA:true});
 expect(s.choice).toBeNull();expect(s.players[1]).toMatchObject({hp:2,maxHp:3,shield:2});expect(s.p4!.g2!.fallShield[1]).toBe(3);
 expect(s.p4!.g2!.memory[1]).toEqual([{identity:'card:basic-006',root:'card:1'}]);
 expect(s.random.dice).toEqual([6]);conserved(s);
});
it('6-BA 二：先检查原费用，再掷；正费用豁免，旧绝对锁伤与封技保留',()=>{
 let s=fixture(),card='basic-006#01';s.random.dice=[2,6];give(s,0,card);s.players[0].ap=0;
 go(s,{type:'play',card,targets:[1],sixBA:true},false);expect(s.random.dice).toEqual([2,6]);
 s.players[0].ap=2;s=go(s,{type:'play',card,targets:[1],sixBA:true});
 expect(s.players[0].ap).toBe(2);expect(s.random.dice).toEqual([]);
 conserved(s);
});
it('6-BA 三：持久化选择仅一格、零额外 AP；放弃后原牌结算',()=>{
 let s=fixture();s.random.dice=[3,6];s=play(s,'basic-006#01',[1],{sixBA:true});
 expect(s.choice?.kind).toBe('g3-six-move');expect(s.resolving).toEqual(['basic-006#01']);
 expect(publicView(s,1).choice?.cells).toBeUndefined();expect(s.choice!.deadline-s.time).toBe(30000);
 const paid=s.players[0].ap;s=choose(JSON.parse(JSON.stringify(s)));
 expect(s.players[0].ap).toBe(paid);expect(s.players[0].cell).toBe(spots[0]);conserved(s);
});
it('6-BA 四：咖啡两份、支付一次、仅一次实体；装备不生成影装备',()=>{
 let s=fixture();s.random.dice=[4];s=play(s,'basic-015#01',[],{sixBA:true});
 expect(s.players[0].ap).toBeGreaterThan(28);expect(s.discard.filter(c=>c==='basic-015#01')).toEqual(['basic-015#01']);
 expect(s.cardStack!.serial).toBe(2);conserved(s);
 s=fixture();give(s,0,'basic-052#01');s.random.dice=[3,4];s=go(s,{type:'skill',kind:'quote-cost',card:'basic-052#01'});s=go(s,{type:'play',card:'basic-052#01',targets:[],sixBA:true});expect(s.stage3!.equipment[0]).toEqual(['basic-052#01']);conserved(s);
});
it('6-BA 五、六：原提交后摸牌和抬上限分别结算，不借装备回满',()=>{
 let s=fixture();s.random.dice=[5];s=play(s,'basic-015#01',[],{sixBA:true});expect(s.players[0].hand.length).toBe(1);conserved(s);
 s=fixture();s.random.dice=[6];s.players[0].hp=.5;s.stage3!.f!.wounds[0]=2;equip(s,0,'basic-072#01');
 s=play(s,'basic-015#01',[],{sixBA:true});expect(s.players[0]).toMatchObject({hp:1.5,maxHp:4});conserved(s);
});
it('始祖：首球零费，不读素材，阶层强制仍消耗普通护盾；首球只一次',()=>{
 let s=fixture(['god-012','character-013','character-025','character-048']);s.random.dice=[2];s.players[0].ap=0;s.players[1].shield=2;
 expect(g3CardActions(s,0).firstBall).toBe(true);
 s=play(s,'basic-048#01',[1],{as:'g3-ball',highest:true});
 expect(s.players[1].shield).toBe(1);expect(s.players[0].ap).toBe(0);expect(s.random.dice).toEqual([2]);expect(s.p4!.g3!.dodgeFirst[0]).toBe(s.stage3!.turn);conserved(s);
 give(s,0,'basic-009#01');go(s,{type:'play',card:'basic-009#01',targets:[1],highest:true},false);
 go(s,{type:'play',card:'basic-009#01',targets:[1]},false);s.players[0].ap=1;
 s=go(s,{type:'play',card:'basic-009#01',targets:[1]});expect(s.players[0].ap).toBe(0);expect(s.players[1].shield).toBe(1);expect(s.random.dice).toEqual([]);conserved(s);
});
it('始祖：实球待发和 AP 投球互不复制，保存/拒绝/未发归弃',()=>{
 let s=fixture(['character-013','god-012','character-025','character-048']);
 s.players[1].hp=1;s.players[1].ap=2;s.random.dice=[6,6,6,6];give(s,1,'basic-045#01');give(s,1,'basic-046#01');equip(s,1,'basic-052#01');
 s=play(s,'basic-006#01',[1]);
 expect(s.choice).toMatchObject({kind:'g3-barrage',actor:1});expect(s.players[1].hp).toBe(0);
 expect(s.p4!.g3!.barrage[0]).toMatchObject({ap:2,cards:['basic-045#01','basic-046#01']});
 expect(s.discard).toContain('basic-052#01');expect(publicView(s,0).choice?.targets).toBeUndefined();conserved(s,true);
 go(s,{type:'choose',choice:s.choice!.id,actor:2,targets:[0]},false);
 s=choose(JSON.parse(JSON.stringify(s)),{targets:[]});
 expect(s.discard).toEqual(expect.arrayContaining(['basic-045#01','basic-046#01']));conserved(s);
});

it('6-BA：真牌响应第二份不复制，父牌仍只忽略原目标，守住 191',()=>{
 let s=fixture(['character-013','god-001','character-025','character-048']);
 give(s,1,'basic-001#01');s.random.dice=[4,6];const hp=s.players[1].hp;
 s=play(s,'basic-006#01',[1]);expect(s.choice?.kind).toBe('response');
 s=choose(s,{card:'basic-001#01',sixBA:true});
 expect(s.players[1].hp).toBe(hp);expect(s.discard.filter(c=>c==='basic-001#01')).toEqual(['basic-001#01']);
 expect(s.random.dice).toEqual([6]);expect(s.cardStack!.serial).toBe(3);conserved(s);
});
it('6-BA：第二份与首份共享呆呆的取消与 Strong 记忆根',()=>{
 let s=fixture(['god-001','god-007','god-005','character-048']);
 s.players[2].hp=s.players[2].maxHp=5;s.players[2].ap=0;s.random.dice=[4,1,5,5];
 s=play(s,'basic-004#01',[1,2],{sixBA:true});expect(s.choice?.kind).toBe('g2-echo');s=choose(s,{accept:true});
 expect(s.choice).toBeNull();expect(s.players[1].ap).toBe(20);expect(s.players[2].hp).toBe(1);
 expect(s.p4!.g2!.memory[2]).toEqual([{identity:'card:basic-004',root:'card:1'}]);conserved(s);
});
it('6-BA：最高强制仍不能越过梅、已有 Strong 记忆或 G1 自身无视',()=>{
 let s=fixture(['god-001','character-026','god-005','god-009']);
 s.p4!.g2!.memory[2]=[{identity:'card:basic-004',root:'card:99'}];s.random.dice=[1,6];
 s=play(s,'basic-004#01',[1,2],{sixBA:true});
 expect(s.players[1].ap).toBe(20);expect(s.players[2].ap).toBe(20);expect(s.random.dice).toEqual([6]);conserved(s);
 s=fixture(['god-001','god-009','character-025','character-048']);s.random.dice=[1];
 s=play(s,'basic-009#01',[1],{sixBA:true});expect(s.choice?.kind).toBe('god-reclaim');
 s=choose(s,{accept:true});expect(s.players[1].hand).toEqual(['basic-009#01']);expect(s.players[1].hp).toBe(s.players[1].maxHp);conserved(s);
});
it('6-BA：死亡守护免除可弃资源，但实际缺额仍真伤',()=>{
 let s=fixture(['character-013','god-001','character-025','god-013']);
 s.players[1].hp=1;s.players[2].shield=2;s.random.dice=[6];
 give(s,1,'basic-040#01');give(s,1,'basic-045#01');give(s,2,'basic-046#01');
 s.p4!.g2!.guards[2]=[{source:3,root:1,until:s.p4!.g2!.opportunities[3]+1}];
 const hp=s.players[2].hp;
 s=play(s,'basic-006#01',[1]);
 while(s.choice?.kind==='g3-abandon')s=go(s,{type:'tick'},true,s.choice.deadline);
 expect(s.players[2].hand).toEqual(['basic-046#01']);expect(s.players[2].hp).toBe(hp-1);expect(s.players[2].shield).toBe(2);conserved(s);
});
it('始祖：实际三枚陨落球使用真牌后再虚球，虚球不回收或生成空实体',()=>{
 let s=fixture(['character-013','god-012','god-009','character-048']);
 s.players[1].hp=1;s.players[1].ap=1;s.random.dice=[6,6,6,6];
 give(s,1,'basic-045#01');give(s,1,'basic-046#01');s=play(s,'basic-006#01',[1]);
 s=choose(s,{targets:[2]});expect(s.choice?.kind).toBe('god-reclaim');expect(s.resolving).toContain('basic-045#01');
 s=choose(s,{accept:true});expect(s.players[2].hand).toEqual(['basic-045#01']);expect(s.choice?.kind).toBe('god-reclaim');
 s=choose(s,{accept:true});expect(s.players[2].hand).toEqual(['basic-045#01','basic-046#01']);expect(s.choice?.kind).toBe('god-reclaim');
 expect(s.resolving).not.toContain('');s=choose(s,{accept:true});expect(s.players[2].hand).toEqual(['basic-045#01','basic-046#01']);conserved(s);
});
it('始祖：高 AP 每八枚暂停；若敌人先失效则余真牌归弃，永不塞满 pump',()=>{
 let s=fixture(['character-013','god-012','character-025','character-048']);
 s.players[1].hp=1;s.players[1].ap=50;s.random.dice=[6,...Array(16).fill(1)];
 s=play(s,'basic-006#01',[1]);s=choose(s,{targets:[2]});
 expect(s.choice?.kind).toBe('g3-barrage-continue');expect(s.p4!.g3!.barrage[0].sent).toBe(8);conserved(s,true);
 s=go(JSON.parse(JSON.stringify(s)),{type:'tick'},true,s.choice!.deadline);
 expect(s.choice?.kind).toBe('g3-barrage-continue');expect(s.p4!.g3!.barrage[0].sent).toBe(16);
 s=choose(s,{accept:false});expect(s.choice).toBeNull();conserved(s);
 s=fixture(['character-013','god-012','character-025','character-048']);s.players[1].hp=1;s.players[1].ap=8;s.players[2].hp=1;s.random.dice=[6,6];
 give(s,1,'basic-045#01');give(s,1,'basic-046#01');s=play(s,'basic-006#01',[1]);s=choose(s,{targets:[2]});
 expect(s.players[2].hp).toBe(0);expect(s.discard).toEqual(expect.arrayContaining(['basic-045#01','basic-046#01']));conserved(s);
});

it('始祖：完整两步路径同向复制且不再次触发携带或基础移动',()=>{
 let s=fixture(['god-012','character-013','character-025','character-048'],['r1c2','r2c2','r1c7','r1c8']);
 s.random.dice=[4];s=go(s,{type:'move'});s=go(s,{type:'step',path:['r1c3','r1c4']});
 expect(s.choice?.kind).toBe('g3-swing');expect(s.choice?.targets).toContain(1);
 const ap=s.players[1].ap;s=choose(s,{targets:[1]});
 expect(s.players[0].cell).toBe('r1c4');expect(s.players[1].cell).toBe('r2c4');expect(s.players[1].ap).toBe(ap);expect(s.stage3!.basicUsed[1]).toBe(0);
 expect(s.choice).toBeNull();expect(s.p4!.g3!.swingRoots.length).toBe(1);conserved(s);
});
it('6-BA：已有权威骰时插队只预留实体，旧骰完成才判并收费一次',()=>{
 let s=fixture(['character-042','god-001','character-025','character-048']);give(s,1,'basic-017#01');s.random.dice=[4,2];
 s=go(s,{type:'move'});expect(s.choice?.kind).toBe('g-math');const ap=s.players[1].ap;
 s=go(s,{type:'play',actor:1,card:'basic-017#01',targets:[],sixBA:true});
 expect(s.choice?.kind).toBe('g-math');expect(s.players[1].ap).toBe(ap);expect(s.stage4!.interrupts).toHaveLength(1);expect(s.resolving).toContain('basic-017#01');
 s=choose(JSON.parse(JSON.stringify(s)));
 expect(s.stage4!.interrupts).toEqual([]);expect(s.players[1].ap).toBeGreaterThanOrEqual(ap);expect(s.discard.filter(x=>x==='basic-017#01')).toEqual(['basic-017#01']);conserved(s);
});

it('6-BA：单格重验射程，不再判命中也不追回已付原价',()=>{
 let s=fixture();s.random.dice=[3,6];s=play(s,'basic-006#01',[1],{sixBA:true});
 const board=mapForVersion(s.version).map,cell=s.choice!.cells!.find(c=>board[c].region!==board[s.players[1].cell].region)!;
 const hp=s.players[1].hp,paid=s.players[0].ap;
 s=choose(s,{cell});
 expect(s.players[0].cell).toBe(cell);expect(s.players[1].hp).toBe(hp);expect(s.players[0].ap).toBe(paid);
 expect(s.random.dice).toEqual([6]);conserved(s);
});
it('始祖：已学躲避球的 Strong 从下一根起失效，按最初优先名单换下个敌人',()=>{
 let s=fixture(['character-013','god-012','god-005','character-048']);s.players[1].hp=1;s.players[1].ap=0;
 give(s,1,'basic-045#01');give(s,1,'basic-046#01');s.random.dice=[6,6,5,6];
 const hp=s.players[3].hp;
 s=play(s,'basic-006#01',[1]);s=choose(s,{targets:[2,3]});
 expect(s.players[2].hp).toBe(2);expect(s.p4!.g2!.memory[2][0]?.identity).toBe('card:basic-009');
 expect(s.players[3].hp).toBe(hp-1);conserved(s);
});

it('始祖：盖浇加一只计一次，最高并不能绕普通盾',()=>{
 let s=fixture(['god-012','character-013','character-025','character-048']);s.random.dice=[5];
 s.stage4!.dodge[0]=true;s.players[1].shield=1;const hp=s.players[1].hp;
 s=play(s,'basic-009#01',[1],{highest:true});
 expect(s.players[1].hp).toBe(hp-1);expect(s.players[1].shield).toBe(0);expect(s.stage4!.dodge[0]).toBe(false);expect(s.random.dice).toEqual([5]);conserved(s);
});
it('6-BA：封技不许开骰，但仍可正常打原牌；禁外星不能用素材伪装球',()=>{
 let s=fixture();s.p4!.g2!.silence[0]=[{source:1,root:1,until:null}];s.random.dice=[6];
 give(s,0,'basic-015#01');go(s,{type:'play',card:'basic-015#01',targets:[],sixBA:true},false);
 s=go(s,{type:'play',card:'basic-015#01',targets:[]});expect(s.random.dice).toEqual([6]);conserved(s);
 s=fixture(['god-012','character-013','character-025','character-048']);
 s.p4!.g2!.silence[0]=[{source:1,root:1,until:null}];give(s,0,'basic-048#01');
 s=go(s,{type:'play',card:'basic-048#01',as:'g3-ball',targets:[1],highest:true});expect(s.discard).toContain('basic-048#01');
 s.p4!.g1!.banned[0]=['外星'];give(s,0,'basic-049#01');
 go(s,{type:'play',card:'basic-049#01',as:'g3-ball',targets:[1]},false);conserved(s);
});

it('始祖：原生 009 作为转换素材确实零费；拒绝选最高也消耗首球机会',()=>{
 let s=fixture(['god-012','character-013','character-025','character-048']);s.players[0].ap=0;s.random.dice=[1];
 s=play(s,'basic-009#01',[1],{as:'g3-ball',highest:false});
 expect(s.players[0].ap).toBe(0);expect(s.p4!.g3!.dodgeFirst[0]).toBe(s.stage3!.turn);
 give(s,0,'basic-009#02');go(s,{type:'play',card:'basic-009#02',targets:[1],as:'g3-ball',highest:true},false);
 expect(s.discard.filter(c=>c==='basic-009#01')).toEqual(['basic-009#01']);conserved(s);
});
