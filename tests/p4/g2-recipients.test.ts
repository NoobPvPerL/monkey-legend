import {mapForVersion} from '../../packages/game-data/src/index';
import {afterAll,expect,it} from 'vitest';
import {createGame,dispatch,publicView,validateState} from '../../packages/game-core/src/index';
import type {Command,GameState,Setup} from '../../packages/game-core/src/types';
import {g2EchoPaths} from '../../packages/game-core/src/p4-g2-recipient';
import {g2XiRanks,g2XiAction} from '../../packages/game-core/src/p4-g2-xi';
import {gPhysicalEquipment} from '../../packages/game-core/src/p3-g-equipment';
import {give,equip} from '../p2/p3-fixture';
import {database,scalar,literal} from '../p2/database';
const db=await database(undefined,38);
afterAll(()=>db.close());
let serial=0;
const setup=['character-013','god-007','character-025','character-048'];
function go(s:GameState,body:Record<string,unknown>,ok=true,at=s.time+1){
 const cmd={id:'g2-rec-'+ ++serial,actor:s.choice?.actor??s.active,revision:s.revision,...body} as Command;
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
 if(mismatch.length)throw Error(cmd.type+' '+JSON.stringify(body)+' diff count '+mismatch.length+'\n'+mismatch.slice(0,16).join('\n'));
 expect(result.ok,result.error).toBe(ok);
 if(ok)validateState(result.state);else expect(result.state).toEqual(s);
 return result.state;
}
const choose=(s:GameState,fields:Record<string,unknown>={})=>go(s,{type:'choose',choice:s.choice!.id,...fields});
const tick=(s:GameState)=>go(s,{type:'tick'},true,s.choice!.deadline);
function fixture(characters=setup,mode:GameState['mode']='ffa',positions=['r2c4','r1c3','r2c2','r2c6']){
 let s=createGame({mode,seed:42,seats:[0,1,2,3],first:0,ruleVersion:'web-v0.1.27',characters:characters as Setup['characters'],...(mode==='team'?{teams:['A','B','A','B']}: {})},1000);
 while(s.choice?.kind==='god-birth'||s.choice?.kind==='h-birth')s=choose(s,{cell:s.choice.cells![0]});
 for(const q of s.players){s.deck.push(...q.hand);q.hand=[];q.ap=20;q.cell=positions[q.seat];}
 s.phase='action';s.queue=[];s.choice=null;s.clock={remaining:60000,since:s.time};validateState(s);return s;
}
function play(s:GameState,card='basic-004#01',targets=[1,2],extra={}){
 give(s,s.active,card);
 return go(s,{type:'play',card,targets,...extra});
}
function conserved(s:GameState){
 const all=[...s.deck,...s.discard,...s.resolving,...s.players.flatMap(p=>p.hand),
  ...s.stage3!.equipment.flat().filter(c=>!c.includes('~g')),...gPhysicalEquipment(s)];
 expect(all.length).toBe(191);expect(new Set(all).size).toBe(191);expect(s.p4!.g2!.echo).toBeNull();
 expect(s.p4!.g2!.passed).toEqual({});
}
for(const n of [1,2,3,4,5,6])it('呆呆：点数 '+n+' 独立结果、选择身份、物理牌守恒',()=>{
 let s=fixture();s.random.dice=[n];
 if(n===6){s.players[1].hp=1;s.stage3!.f!.wounds[1]=1;equip(s,1,'basic-072#01');}
 s=play(s);
 expect(s.choice).toMatchObject({kind:'g2-echo',actor:1,source:0,paused:true});
 const prior=publicView(s,1).choice!;
 expect(prior.deadline-s.time).toBe(30000);expect(prior.data).toEqual({identity:'card:basic-004'});
 expect(publicView(s,2).choice).not.toHaveProperty('data');
 go(s,{type:'choose',choice:s.choice!.id,actor:2,accept:true},false);
 go(s,{type:'choose',choice:s.choice!.id,accept:true,targets:[2]},false);
 s=choose(JSON.parse(JSON.stringify(s)),{accept:true});
 if(n===4){expect(s.choice?.kind).toBe('g2-echo-move');const [option,path]=Object.entries(s.choice!.options!)[0];s=choose(JSON.parse(JSON.stringify(s)),{option});expect(s.players[1].cell).toBe(path[1]);expect(s.stage3!.basicUsed[1]).toBe(0);}
 expect(s.choice).toBeNull();expect(s.players[1].ap).toBe(n<=2?20:n===5?20:n===4?s.players[1].ap:18);
 expect(s.players[2].ap).toBe(18);
 if(n===3)expect(s.players[1].hand.length).toBe(2);
 if(n===6){expect(s.players[1].hp).toBe(2);expect(s.players[1].maxHp).toBe(4);}
 conserved(s);
});
it('呆呆：超时与黄虫第二份共用根，随机不推进',()=>{
 let s=fixture(['character-021','god-007','character-025','character-048']);s.random.dice=[6];s=play(s);const remain=s.random.dice.length;
 s=tick(s);expect(s.choice).toBeNull();expect(s.players[1].ap).toBe(16);expect(s.players[2].ap).toBe(16);expect(s.random.dice.length).toBe(remain);conserved(s);
});
it('呆呆：禁摸仍继续；已反制、禁主动或 G1 无视不重开',()=>{
 let s=fixture();s.stage4!.drawBlocked[1]=true;s.random.dice=[3];s=choose(play(s),{accept:true});
 expect(s.players[1].hand).toEqual([]);expect(s.players[1].ap).toBe(18);conserved(s);
 s=fixture(['character-013','god-007','character-002','character-048']);s.random.dice=[6];s=play(s,'basic-004#01',[1]);expect(s.choice?.kind).toBe('easy');s=choose(s,{accept:true});
 expect(s.choice).toBeNull();expect(s.players[1].ap).toBe(20);
 s=fixture();s.p4!.g2!.silence[1]=[{source:0,root:1,until:null}];s=play(s);expect(s.choice).toBeNull();expect(s.players[1].ap).toBe(18);conserved(s);
});
it('呆呆：同队也能取消治疗，直接主动非伤害也走受领门',()=>{
 let s=fixture(['character-025','god-007','character-013','character-048'],'team',['r1c4','r2c5','r1c5','r2c6']);
 for(const q of s.players)q.team=q.seat<2?'A':'B';
 s.players[1].hp=1;s.random.dice=[2];s=go(s,{type:'skill',kind:'mayi'});
 expect(s.choice?.data).toEqual({identity:'skill:mayi'});expect(s.players[0].ap).toBe(17);
 s=choose(s,{accept:true});expect(s.players[1].hp).toBe(1);conserved(s);
});
it('呆呆：没有完整的双步合法路径，不创建移动窗口',()=>{
 const s=fixture(setup,'ffa',['r1c2','r1c1','r2c1','r2c2']);expect(g2EchoPaths(s,1)).toEqual({});
 s.random.dice=[4];const next=choose(play(s,'basic-004#01',[1]),{accept:true});expect(next.choice).toBeNull();expect(next.players[1].cell).toBe('r1c1');conserved(next);
});
it('Strong抵消下一根非伤害受领但不影响其他受领；同根不取消',()=>{
 let s=fixture(['character-013','god-005','character-025','character-048']);s.players[1].hp=3;s.players[1].ap=0;s.random.dice=[5];
 s=play(s,'basic-004#01',[1,2]);expect(s.players[1].hp).toBe(1);expect(s.p4!.g2!.memory[1]).toEqual([{identity:'card:basic-004',root:'card:1'}]);
 s.players[1].ap=3;s=play(s,'basic-004#02',[1,2]);expect(s.players[1].ap).toBe(3);expect(s.players[2].ap).toBe(16);conserved(s);
 s=fixture(['character-021','god-005','character-025','character-048']);s.players[1].ap=0;s.players[1].hp=s.players[1].maxHp=5;s.random.dice=[5,5];
 s=play(s,'basic-004#01',[1]);expect(s.players[1].hp).toBe(1);conserved(s);
});
it('曦：平局重新判定不跨组；中间并列不妨碍，三层后停止',()=>{
 let spent=0;expect(g2XiRanks([0,1,2,3],(a,l)=>{spent++;return l===0?[6,6,4,2][a]:[1,2,0,0][a];})).toEqual([[1],[0],[2],[3]]);expect(spent).toBe(6);
 spent=0;expect(g2XiRanks([0,1,2,3],(a,l)=>{spent++;return l===0?[6,4,4,1][a]:5;})).toEqual([[0],[1,2],[3]]);expect(spent).toBe(10);
 spent=0;expect(g2XiRanks([0,1,2,3],()=>{spent++;return 5;})).toEqual([[0,1,2,3]]);expect(spent).toBe(16);
});
it('曦：本人判三取最大，低者全部手牌及AP转移，装备不转',()=>{
 let s=fixture(['god-014','god-007','character-025','character-048']);
 s.random.dice=[1,6,2,2];give(s,2,'basic-004#01');give(s,2,'basic-046#01');equip(s,2,'basic-052#01');
 expect(g2XiAction(s,0)).toMatchObject({available:true,cost:2});
 s=go(s,{type:'skill',kind:'g2-xi-contest',targets:[2]});
 expect(s.players[0].ap).toBe(38);expect(s.players[0].hand).toEqual(['basic-004#01','basic-046#01']);
 expect(s.players[2].ap).toBe(0);expect(s.stage3!.equipment[2]).toEqual(['basic-052#01']);expect(s.random.dice.length).toBe(0);
 go(s,{type:'skill',kind:'g2-xi-contest',targets:[2]},false);conserved(s);
});
it('曦：拼点被呆呆消掉剩单人，正常付费，不偷掷骰/转移',()=>{
 let s=fixture(['god-014','god-007','character-025','character-048']);s.random.dice=[1,6,6,6,1];give(s,1,'basic-004#01');
 s=go(s,{type:'skill',kind:'g2-xi-contest',targets:[1]});expect(s.choice?.kind).toBe('g2-echo');
 s=choose(s,{accept:true});expect(s.players.map(x=>x.ap)).toEqual([18,20,20,20]);
 expect(s.players[1].hand).toEqual(['basic-004#01']);expect(s.random.dice).toEqual([6,6,6,1]);conserved(s);
});
it('曦：忧郁仅在同区、自己非满血、敌人真实个人结束时直接扣血',()=>{
 const m=mapForVersion('web-v0.1.27'),first=m.map['r2c4'];const same=m.cells.find(c=>c.region===first.region&&c.id!==first.id)!.id;
 const positions=[first.id,same,...m.cells.filter(c=>c.terrain==='land'&&c.id!==first.id&&c.id!==same).slice(0,2).map(c=>c.id)];
 let s=fixture(['character-013','god-014','character-025','character-048'],'ffa',positions);
 s.players[0].shield=2;s.players[1].hp=1;
 const before=s.players[0].hp;s=go(s,{type:'end'});expect(s.players[0].hp).toBe(before-1);expect(s.players[0].shield).toBe(2);
 s=fixture(['character-013','god-014','character-025','character-048'],'ffa',positions);
 const full=s.players[0].hp;s=go(s,{type:'end'});expect(s.players[0].hp).toBe(full);
});
it('曦：阵亡窗认证、合法精确出生与占位不挤人',()=>{
 let s=fixture(['character-013','god-014','character-025','character-048']);s.players[1].ap=0;s.players[1].hp=1;
 const to=s.p4!.g2!.births![2];
 const m=mapForVersion(s.version);for(const a of [0,1,2])if(s.players[a].cell===to)s.players[a].cell=m.cells.find(c=>c.terrain==='land'&&c.id!==to&&!s.players.some(q=>q.cell===c.id))!.id;
 s.players[3].cell=to;
 s=play(s,'basic-004#01',[1]);expect(s.choice).toMatchObject({actor:1,kind:'g2-xi-return'});expect(s.players[1].hp).toBe(0);
 expect(publicView(s,0).choice).not.toHaveProperty('targets');go(s,{type:'choose',choice:s.choice!.id,actor:0,targets:[2]},false);
 const orig=s.players[2].cell;s=choose(s,{targets:[2]});expect(s.players[2].cell).toBe(orig);expect(s.players[3].cell).toBe(to);conserved(s);
});

function shielded(){
 const s=fixture(['character-013','character-025','character-048','god-013'],'team');
 s.p4!.g2!.guards[1]=[{source:3,root:1,until:s.p4!.g2!.opportunities[3]+1}];
 return s;
}
it('守护：搏击操仅免即时扣AP，原本不足的部分仍扣血，不清空旧负面',()=>{
 let s=shielded();s.players[1].ap=1;s.stage3!.breadBlocked[1]=true;const hp=s.players[1].hp;
 s=play(s,'basic-004#01',[1]);
 expect(s.players[1].ap).toBe(1);expect(s.players[1].hp).toBe(hp-1);
 expect(s.stage3!.breadBlocked[1]).toBe(true);conserved(s);
});
it('守护：保护禁止新增禁打/禁摸/团队转换，旧状态保持',()=>{
 let s=shielded();s=play(s,'basic-022#01',[1]);expect(s.stage3!.breadPending[1]).toBe(false);conserved(s);
 s=shielded();s=play(s,'basic-018#01',[1]);expect(s.stage4!.downPending[1]).toBe(false);conserved(s);
 s=shielded();s.stage3!.breadPending[1]=true;give(s,0,'basic-029#01');s.random.dice=[2];
 s=go(s,{type:'skill',kind:'quote-cost',card:'basic-029#01'});s=go(s,{type:'play',card:'basic-029#01',targets:[1]});expect(s.stage4!.conversion[1]).toBeNull();
 expect(s.stage3!.breadPending[1]).toBe(true);conserved(s);
});
it('守护：夺取手牌和装备均不成；牌成本与实体结算照旧',()=>{
 let s=shielded();const mat='basic-004#01';give(s,1,mat);equip(s,1,'basic-052#01');
 s=play(s,'basic-024#01',[1],{take:'hand'});expect(s.players[1].hand).toEqual([mat]);expect(s.discard).toContain('basic-024#01');conserved(s);
 s=play(s,'basic-024#02',[1],{take:'equipment',item:'basic-052#01'});expect(s.stage3!.equipment[1]).toEqual(['basic-052#01']);conserved(s);
});
it('守护：原子交换不执行任何半边；有牌不交，无牌仍受原本的生命损失',()=>{
 let s=shielded();const cells=s.players.map(p=>p.cell);
 s=play(s,'basic-016#01',[1]);expect(s.players.map(p=>p.cell)).toEqual(cells);conserved(s);
 s=shielded();give(s,1,'basic-004#01');const hp=s.players[1].hp;
 s=play(s,'basic-011#01',[]);const drain=(s:GameState)=>{for(let i=0;s.choice&&i<12;i++)s=tick(s);return s;};
 s=drain(s);expect(s.players[1].hp).toBe(hp);expect(s.players[1].hand).toEqual(['basic-004#01']);conserved(s);
 s=drain(play(shielded(),'basic-011#01',[]));expect(s.players[1].hp).toBe(hp-1);conserved(s);
});

it('呆呆：响应肘击只取消反击受领，仍保留原防御效果',()=>{
 let s=fixture(['god-007','character-013','character-025','character-048'],'ffa',['r2c4','r2c3','r1c7','r1c8']);
 give(s,1,'basic-002#01');s.random.dice=[1];const before=s.players[1].hp;
 s=play(s,'basic-008#01',[1]);expect(s.choice?.kind).toBe('response');
 s=choose(s,{card:'basic-002#01'});expect(s.choice?.data).toEqual({identity:'card:basic-002'});
 const paid=s.players[0].ap;
 s=choose(s,{accept:true});expect(s.players[1].hp).toBe(before);expect(s.players[0].ap).toBe(paid);conserved(s);
});
it('曦：陨落可把合法对手精确传回其空闲初始出生格',()=>{
 let s=fixture(['character-013','god-014','character-025','character-048']);s.players[1].ap=0;s.players[1].hp=1;
 const m=mapForVersion(s.version),target=[2,3].find(a=>m.map[s.p4!.g2!.births![a]].region!=='云上学府')!,to=s.p4!.g2!.births![target];
 for(const a of [0,1,2,3])if(s.players[a].cell===to)s.players[a].cell=m.cells.find(c=>c.terrain==='land'&&c.id!==to&&!s.players.some(q=>q.cell===c.id))!.id;
 s=play(s,'basic-004#01',[1]);expect(s.choice?.kind).toBe('g2-xi-return');
 s=choose(s,{targets:[target]});expect(s.players[target].cell).toBe(to);expect(s.players[1].hp).toBe(0);conserved(s);
});

it('呆呆：零 AP 可接受冰封技能，取消后费用及冷却仍保留',()=>{
 let s=fixture(['character-039','god-007','character-025','character-048']);s.players[1].ap=0;s.random.dice=[2];const start=s.stage3!.starts[0];
 s=go(s,{type:'skill',kind:'freeze',target:1});expect(s.choice?.data).toEqual({identity:'skill:freeze'});expect(s.players[0].ap).toBe(18);
 s=choose(s,{accept:true});expect(s.stage3!.h!.frozenBy[1]).toBeNull();expect(s.stage3!.h!.freezeReadyAt[0]).toBe(start+2);
 expect(s.players[1].ap).toBe(0);conserved(s);
});
it('呆呆：南南合作等待回应后取消时不转移任何实体',()=>{
 let s=fixture(['character-030','god-007','character-025','character-048']);s.random.dice=[2];
 const send='basic-001#01',receive='basic-004#01';give(s,0,send);give(s,1,receive);
 s=go(s,{type:'skill',kind:'cooperate',target:1,cards:[send]});expect(s.choice?.data).toEqual({identity:'skill:cooperate'});
 expect(JSON.stringify(publicView(s,1))).not.toContain(send);
 s=choose(s,{accept:true});expect(s.stage3!.h!.cooperation!.pending).toBeNull();expect(s.stage3!.h!.cooperation!.used[0]).toBe(true);
 expect(s.players[0].hand).toEqual([send]);expect(s.players[1].hand).toEqual([receive]);conserved(s);
});
