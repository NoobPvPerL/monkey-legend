import {afterAll,expect,it} from 'vitest';
import {createGame,dispatch,publicView,validateState} from '../../packages/game-core/src/index';
import {g4BoardPublic} from '../../packages/game-core/src/p4-g4-board';
import {g4ManAction} from '../../packages/game-core/src/p4-g4-man';
import {g3BarrageOwned,g3Enabled} from '../../packages/game-core/src/p4-g3-cards';
import {gPhysicalEquipment} from '../../packages/game-core/src/p3-g-equipment';
import type {Command,GameState,Setup} from '../../packages/game-core/src/types';
import {equip,give} from '../p2/p3-fixture';

import {database,scalar,literal} from '../p2/database';
const db=await database(undefined,40);
afterAll(()=>db.close());
let serial=0;
function go(s:GameState,body:Record<string,unknown>,ok=true,now=s.time+1){
 const cmd={actor:s.choice?.actor??s.active,revision:s.revision,id:'g4-board-'+ ++serial,...body} as Command;
 const r=dispatch(s,cmd,now);
 const sql=scalar<ReturnType<typeof dispatch>>(db,`select ml_private.dispatch(${literal(s)},${literal(cmd)},${now})`);
 const normalized=JSON.parse(JSON.stringify(r.state));
 function delta(x:any,y:any,path='$'):string[]{
  if(x===y)return [];
  if(x==null||y==null||typeof x!=='object'||typeof y!=='object'||Array.isArray(x)!==Array.isArray(y))return [`${path}: ts=${JSON.stringify(x)?.slice(0,200)} sql=${JSON.stringify(y)?.slice(0,200)}`];
  return [...new Set([...Object.keys(x),...Object.keys(y)])].flatMap(k=>delta(x[k],y[k],path+'.'+k));
 }
 const mismatch=delta(normalized,sql.state);
 if(sql.ok!==r.ok||mismatch.length)throw Error(JSON.stringify(body)+' ts='+r.ok+' / '+r.error+' ; sql='+sql.ok+' / '+sql.error+' ; diff '+mismatch.length+'\n'+mismatch.slice(0,15).join('\n'));
 expect(r.ok,r.error+' '+JSON.stringify(body)).toBe(ok);
 if(ok){validateState(r.state);conserved(r.state);}else expect(r.state).toBe(s);
 return r.state;
}
function pick(s:GameState,body:Record<string,unknown>={}){return go(s,{type:'choose',choice:s.choice!.id,...body});}
function end(s:GameState){return go(s,{type:'end'});}
function play(s:GameState,card:string,targets:number[]=[],extra:Record<string,unknown>={}){
 give(s,s.active,card);return go(s,{type:'play',card,targets,...extra});
}
function conserved(s:GameState){
 const cards=[...s.deck,...s.discard,...s.resolving,...s.players.flatMap(p=>p.hand),...s.stage3!.equipment.flat().filter(c=>!c.includes('~g')),...gPhysicalEquipment(s),...g3BarrageOwned(s)];
 expect(cards.length).toBe(191);expect(new Set(cards).size).toBe(191);
}
function fixture(characters:string[],cells:string[],options:Partial<Setup>={}){
 let s=createGame({mode:'ffa',ruleVersion:'web-v0.1.29',seed:42,seats:[0,1,2,3],first:0,characters:characters as Setup['characters'],...options},1000);
 while(s.choice?.kind==='god-birth'||s.choice?.kind==='h-birth')s=pick(s,{cell:s.choice.cells![0]});
 if(s.choice?.kind==='g4-token-place')s=pick(s);
 for(const q of s.players){s.deck.push(...q.hand);q.hand=[];q.ap=20;q.cell=cells[q.seat];q.maxHp=q.hp=4;}
 s.random.dice=[6,6,6,6,6,6,6,6];s.phase='action';s.choice=null;s.queue=[];s.clock={remaining:60000,since:s.time};validateState(s);
 return s;
}
const boardCast=['character-013','god-011','character-025','character-048'];
const otherBoard=['r1c4','r2c3','r1c6','r2c6'];
const manCast=['god-016','character-013','character-025','character-048'];
const manCells=['r2c3','r1c3','r2c4','r3c4'];
function setTokens(s:GameState,cells:string[]){
 const tokens=s.p4!.g4!.board.tokens;
 cells.forEach((cell,i)=>Object.assign(tokens[i],{cell,generation:1,stage:'board',turn:-1}));
 validateState(s);return s;
}
it('生活委员：真实回合放置、其他回合逐枚移动、区域碰撞、奖励和三枚实体与牌账分离',()=>{
 let s=fixture(boardCast,otherBoard);
 s.players[1].hp=1;
 s=end(s);
 expect(s.choice).toMatchObject({kind:'g4-token-place',actor:1});
 expect(s.choice!.deadline-s.time).toBe(30000);expect(publicView(s,0).choice?.cells).toBeUndefined();
 go(s,{type:'choose',choice:s.choice!.id,actor:0,cell:'r2c4'},false);
 go(s,{type:'choose',choice:s.choice!.id,cell:'r4c4'},false);
 s=pick(s,{cell:'r2c4'});expect(g4BoardPublic(s).tokens).toEqual([{actor:1,id:1,generation:1,cell:'r2c4'}]);
 s=end(s);expect(s.choice).toMatchObject({kind:'g4-token-move',actor:1});
 s=pick(JSON.parse(JSON.stringify(s)),{cell:'r2c5'});expect(s.active).toBe(2);expect(s.choice).toBeNull();
 s=end(s);expect(s.choice).toMatchObject({kind:'g4-token-move',actor:1});
 s=pick(s,{cell:'r2c6'});
 expect(s.choice).toMatchObject({kind:'g4-token-replace',actor:1});
 expect(s.players[0].hp).toBe(3);expect(s.players[1].hp).toBe(2);expect(s.players[2].hp).toBe(4);expect(s.players[3].hp).toBe(3);
 expect(g4BoardPublic(s).tokens).toEqual([]);
 s=pick(s,{cell:'r2c4'});
 expect(g4BoardPublic(s).tokens).toEqual([{actor:1,id:1,generation:2,cell:'r2c4'}]);
 expect(s.p4!.g4!.board.tokens).toHaveLength(3);expect(s.choice).toBeNull();conserved(s);
});
it('生活委员：真实步行同根经两枚棋子，只给一次替换，不把棋子当占位角色',()=>{
 let s=setTokens(fixture(['god-011','character-013','character-025','character-048'],['r1c4','r2c2','r1c6','r2c6']),['r1c3','r1c2']);
 s.players[0].hp=1;s.random.dice=[4];
 s=go(s,{type:'move'});s=go(s,{type:'step',path:['r1c3','r1c2']});
 expect(s.choice?.kind).toBe('g4-token-replace');
 s=pick(s,{accept:false});
 expect(s.choice).toBeNull();expect(s.players[0].cell).toBe('r1c2');
 expect(s.players[0].hp).toBe(3);expect(s.players[1].hp).toBe(2);
 expect(s.p4!.g4!.board.replacements).toHaveLength(1);expect(g4BoardPublic(s).tokens).toEqual([]);
 conserved(s);
});
it('生活委员：盟友接触仍消耗棋子并治疗；伤害仅敌席；超时不复发',()=>{
 let s=fixture(boardCast,['r1c4','r2c3','r2c5','r2c2'],{mode:'team',teams:['B','A','A','B']});
 s=setTokens(s,['r2c4']);s.players[1].hp=1;
 // 由合法个人开始开的棋子移动窗，将棋子移到队友；敌方同区仍按区域规则。
 s=end(s);if(s.choice?.kind==='g4-token-place')s=pick(s);
 s=end(s);expect(s.choice?.kind).toBe('g4-token-move');
 s=pick(s,{cell:'r2c5'});expect(s.choice?.kind).toBe('g4-token-replace');
 expect(s.players[1].hp).toBe(2);expect(s.players[2].hp).toBe(4);expect(s.players[0].hp).toBe(3);
 const deadline=s.choice!.deadline;s=go(s,{type:'tick'},true,deadline);
 expect(g4BoardPublic(s).tokens).toEqual([]);expect(s.choice).toBeNull();conserved(s);
});
it('生活委员：水域及一格岸边去重、对角不算；无棋子/回复/替换，且全水仍受群体学府免疫',()=>{
 let s=fixture(boardCast,['r3c4','r3c3','r2c4','r4c6']);
 s.players[1].hp=1;s=end(s);expect(s.choice?.cells).toEqual(['r3c3']);
 s=pick(s,{cell:'r3c3'});
 expect(s.players.map(q=>q.hp)).toEqual([3,1,4,3]);expect(g4BoardPublic(s).tokens).toEqual([]);
 expect(s.choice).toBeNull();expect(s.p4!.g4!.board.tokens[0]).toMatchObject({stage:'ready',generation:1});
 s=fixture(boardCast,['r1c4','r2c3','r2c4','r4c8'],{courses:[null,null,null,'course-007']});
 s.p4!.g3!.flooded=true;s=end(s);expect(s.choice?.cells).toEqual(['r2c3']);s=pick(s,{cell:'r2c3'});
 expect(s.players.map(q=>q.hp)).toEqual([3,4,3,4]);conserved(s);
});
it('生活委员：确认死亡后仅现有代数顺序结算，每枚回备用且无补发或死者回复',()=>{
 let s=setTokens(fixture(boardCast,['r2c2','r2c3','r1c3','r2c6']),['r1c2','r1c3'].slice(0,1));
 // 让第二枚棋子也落在该区域空格；两个现有代数在一次死亡中各伤害一次。
 s.players[2].cell='r1c5';s=setTokens(s,['r1c2','r1c3']);s.players[1].hp=1;
 s=play(s,'basic-006#01',[1]);
 expect(s.players[1]).toMatchObject({hp:0,hand:[],ap:0});
 expect(s.players[0].hp).toBe(3);expect(s.players[2].hp).toBe(4);expect(s.players[3].hp).toBe(4);
 expect(s.events.filter(e=>e.type==='damage'&&(e.data as {source?:number;target?:number})?.source===1&&(e.data as {source?:number;target?:number})?.target===0)).toHaveLength(2);
 expect(s.p4!.g4!.board.tokens.every(t=>t.stage==='ready'&&t.cell===null)).toBe(true);
 expect(s.events.filter(e=>e.text.includes('生活委员棋子：陨落'))).toHaveLength(2);expect(s.choice).toBeNull();conserved(s);
});
it('生活委员：水域既有伤害量 +1、仍由普通盾先承受；梅/免疫不制造伤害',()=>{
 let s=fixture(['god-016','god-011','character-026','character-048'],['r3c4','r3c3','r2c3','r2c6']);
 s.players[1].shield=1;give(s,0,'basic-045#01');
 expect(g4ManAction(s,0).targets).not.toContain(2);
 s=go(s,{type:'skill',kind:'g4-man',target:1});
 expect(s.players[1]).toMatchObject({hp:3,shield:0});
 if(s.choice?.kind==='g4-elbow-push')s=pick(s);conserved(s);
});
it('真正的man：只付一次全部真实 AP/手牌，合法三次撞位且不同席，回 HP 与自然溢盾',()=>{
 let s=fixture(manCast,manCells);s.players[0].hp=.5;s.players[0].maxHp=2;
 give(s,0,'basic-040#01');give(s,0,'basic-045#01');equip(s,0,'basic-052#01');
 s=go(s,{type:'skill',kind:'g4-man',target:1});
 expect(s.choice).toMatchObject({kind:'g4-elbow-push',actor:0,source:1});
 expect(s.players[0]).toMatchObject({ap:0,hand:[],hp:1.5,shield:0});
 expect(s.discard.filter(x=>x==='basic-040#01'||x==='basic-045#01')).toHaveLength(2);
 expect(s.stage3!.equipment[0]).toEqual(['basic-052#01']);
 s=pick(s,{cell:'r1c4'});expect(s.choice).toMatchObject({kind:'g4-elbow-next',targets:[2,3]});
 go(s,{type:'choose',choice:s.choice!.id,target:1},false);
 s=pick(s,{target:2});s=pick(s,{cell:'r2c5'});
 expect(s.players[0]).toMatchObject({hp:2,shield:.5});
 s=pick(s,{target:3});s=pick(s,{cell:'r4c4'});
 expect(s.players[0]).toMatchObject({hp:2,shield:1.5});expect(s.players.slice(1).map(q=>q.hp)).toEqual([3,3,3]);
 expect(s.p4!.g4!.man.chains).toEqual([]);expect(s.choice).toBeNull();conserved(s);
});
it('真正的man：盾阻止正失血，仍可普通撞位，但不治疗、不续击；锁伤不提供假溢盾',()=>{
 let s=fixture(manCast,manCells);s.players[0].hp=2;s.players[1].shield=1;give(s,0,'basic-045#01');
 s=go(s,{type:'skill',kind:'g4-man',target:1});
 expect(s.choice?.kind).toBe('g4-elbow-push');s=pick(s,{cell:'r1c4'});
 expect(s.players[1]).toMatchObject({shield:0,hp:4,cell:'r1c4'});expect(s.players[0]).toMatchObject({hp:2,shield:0});
 expect(s.choice).toBeNull();expect(s.p4!.g4!.man.chains).toEqual([]);
 s=fixture(manCast,manCells);s.players[0].hp=1;s.players[0].maxHp=2;s.stage3!.f!.wounds[0]=1;give(s,0,'basic-045#01');
 s=go(s,{type:'skill',kind:'g4-man',target:1});s=pick(s,{accept:false});
 expect(s.players[0]).toMatchObject({hp:1,shield:0});conserved(s);
});
it('真正的man：达到学府单伤范围不绕过离开同意，拒绝后不续；守护免撞位保留正伤',()=>{
 let s=fixture(manCast,['r4c6','r4c8','r3c6','r2c6'],{courses:[null,'course-007',null,null]});give(s,0,'basic-045#01');
 s=go(s,{type:'skill',kind:'g4-man',target:1});
 expect(s.players[1].hp).toBe(3);expect(s.choice?.kind).toBe('g4-elbow-push');
 s=pick(s,{cell:'r3c8'});expect(s.choice).toMatchObject({kind:'course-leave',actor:1});s=pick(s,{accept:false});
 expect(s.players[1].cell).toBe('r4c8');expect(s.p4!.g4!.man.chains).toEqual([]);expect(s.choice).toBeNull();
 s=fixture(['god-016','character-013','character-025','god-013'],manCells);give(s,0,'basic-045#01');
 s.p4!.g2!.guards[1]=[{source:3,root:1,until:s.p4!.g2!.opportunities[3]+1}];
 s=go(s,{type:'skill',kind:'g4-man',target:1});
 expect(s.players[1]).toMatchObject({hp:3,cell:'r1c3'});expect(s.choice).toBeNull();conserved(s);
});
it('真正的man：无手牌、无AP或已用次数不能提交；错误来源/旧修订无副作用',()=>{
 let s=fixture(manCast,manCells);
 go(s,{type:'skill',kind:'g4-man',target:1},false);
 give(s,0,'basic-045#01');s.players[0].ap=0;
 go(s,{type:'skill',kind:'g4-man',target:1},false);
 s.players[0].ap=1;
 go(s,{type:'skill',kind:'g4-man',target:1,actor:1},false);
 go(s,{type:'skill',kind:'g4-man',target:1,revision:s.revision-1},false);
 s=go(s,{type:'skill',kind:'g4-man',target:1});s=pick(s,{accept:false});
 s.players[0].ap=2;give(s,0,'basic-045#01');go(s,{type:'skill',kind:'g4-man',target:2},false);conserved(s);
});
it('真正的man：首次归零可在0HP用当下资源，子击打死其他席仍先完成其事务，自己实损后恢复',()=>{
 let s=fixture(['character-013','god-016','character-025','character-048'],['r1c3','r2c3','r2c4','r3c4']);
 s.players[1].hp=1;s.players[2].hp=1;
 give(s,1,'basic-045#01');s=play(s,'basic-006#01',[1]);
 expect(s.choice).toMatchObject({kind:'g4-elbow-first',actor:1});expect(s.players[1].hp).toBe(0);
 expect(s.players[1].eliminated).toBeNull();expect(publicView(s,2).choice?.targets).toBeUndefined();
 s=pick(JSON.parse(JSON.stringify(s)),{target:2});
 expect(s.players[1]).toMatchObject({hp:1,ap:0,eliminated:null,hand:[]});expect(s.players[2].hp).toBe(0);expect(s.players[2].eliminated).not.toBeNull();
 expect(s.players[0].kills).toBe(0);expect(s.players[1].kills).toBe(1);
 expect(s.p4!.g4!.zeros).toEqual([]);expect(s.p4!.g4!.man.chains).toEqual([]);expect(s.choice).toBeNull();conserved(s);
});
it('真正的man：医生优先，救回仍许可独立牢，普通名额用过不拦；0HP被盾挡则不复活',()=>{
 const cast=['character-013','god-016','character-025','character-048'],cells=['r1c3','r2c3','r2c4','r3c4'];
 let s=fixture(cast,cells,{mode:'team',teams:['A','B','A','B'],courses:[null,null,null,'course-006']});
 s.players[1].hp=1;s.p4!.g4!.man.used[1]=s.stage3!.turn;give(s,1,'basic-045#01');
 s=play(s,'basic-006#01',[1]);expect(s.choice).toMatchObject({kind:'course-rescue',actor:3});
 s=pick(s,{accept:true,target:1});
 expect(s.choice).toMatchObject({kind:'g4-elbow-first',actor:1});expect(s.players[1].hp).toBeGreaterThan(0);
 s=pick(s,{target:2});expect(s.choice?.kind).toBe('g4-elbow-push');s=pick(s,{accept:false});
 expect(s.players[2].hp).toBe(3);expect(s.players[1].eliminated).toBeNull();
 s=fixture(cast,cells);s.players[1].hp=1;s.players[2].shield=2;give(s,1,'basic-045#01');
 s=play(s,'basic-006#01',[1]);expect(s.choice?.kind).toBe('g4-elbow-first');s=pick(s,{target:2});
 expect(s.players[2]).toMatchObject({shield:1,hp:4});expect(s.players[1].hp).toBe(0);expect(s.players[1].eliminated).not.toBeNull();
 expect(s.players[0].kills).toBe(1);expect(s.choice).toBeNull();conserved(s);
});
it('v28 老存档不出现 G4 账本、活动或投影，v29 继承既有 G3 真的卡行为',()=>{
 let s=fixture(['god-012','character-013','character-025','character-048'],['r2c4','r3c4','r1c7','r1c8']);
 expect(g3Enabled(s)).toBe(true);s=play(s,'basic-045#01',[1],{as:'g3-ball',highest:true});
 expect(s.players[0].ap).toBe(20);expect(s.players[1].hp).toBeLessThan(4);
 s=fixture(['god-012','character-013','character-025','character-048'],manCells,{ruleVersion:'web-v0.1.28'});
 expect(s.p4!.g4).toBeUndefined();expect(publicView(s,0)).not.toHaveProperty('g4');
 go(s,{type:'skill',kind:'g4-man',target:1},false);
});
it('生活委员：跳过回合没有棋子机会；后一真实回合仅出现一次，旧窗口不能二次移动',()=>{
 let s=setTokens(fixture(['god-011','character-013','character-025','god-013'],['r1c4','r2c3','r1c6','r2c6']),['r2c4']);
 s.p4!.g2!.skip[1]={source:3,root:1,at:s.p4!.g2!.opportunities[1]+1};
 const turn=s.stage3!.turn;s=end(s);expect(s.active).toBe(2);expect(s.stage3!.turn).toBe(turn+1);
 expect(s.choice).toMatchObject({kind:'g4-token-move',actor:0});const old=s.choice!.id;
 s=pick(s,{accept:false});
 expect(g4BoardPublic(s).tokens[0].cell).toBe('r2c4');expect(s.choice).toBeNull();
 go(s,{type:'choose',choice:old,actor:0,cell:'r2c5'},false);
 expect(s.p4!.g4!.board.tokens[0].turn).toBe(turn+1);
});
it('真正的man：两次归零帧同时待处理时，Q博自己的窗不提前清理父层man',()=>{
 let s=fixture(['character-013','god-016','god-004','character-048'],['r1c3','r2c3','r2c4','r3c4']);
 s.players[1].hp=1;s.players[2].hp=1;give(s,1,'basic-045#01');
 s=play(s,'basic-006#01',[1]);expect(s.choice?.kind).toBe('g4-elbow-first');
 s=pick(s,{target:2});expect(s.choice).toMatchObject({kind:'g4-awaken',actor:2});
 expect(s.p4!.g4!.zeros.map(z=>z.actor)).toEqual([1,2]);
 expect(s.players[1]).toMatchObject({hp:0,eliminated:null});
 expect(s.players[2]).toMatchObject({hp:0,eliminated:null});
 s=pick(JSON.parse(JSON.stringify(s)),{accept:false});
 expect(s.players[1]).toMatchObject({hp:1,eliminated:null});expect(s.players[2].eliminated).not.toBeNull();
 expect(s.p4!.g4!.zeros).toEqual([]);expect(s.p4!.g4!.man.chains).toEqual([]);
});
it('真正的man：Q博真实插回个人回合后，不恢复原man已用名额',()=>{
 let s=fixture(['god-016','god-004','character-025','character-048'],manCells);
 const used=s.stage3!.turn;s.players[1].hp=1;give(s,0,'basic-045#01');
 s=go(s,{type:'skill',kind:'g4-man',target:1});expect(s.choice?.kind).toBe('g4-awaken');
 s=pick(s,{accept:true});expect(s.choice?.kind).toBe('g4-reload');
 s=pick(s,{accept:true});
 if(s.choice?.kind==='g4-elbow-push')s=pick(s,{accept:false});
 expect(s.active).toBe(1);expect(s.p4!.g4!.man.used[0]).toBe(used);
 s=end(s);while(s.choice?.kind==='discard')s=pick(s,{cards:s.choice.cards!.slice(0,s.choice.count!)});
 expect(s.active).toBe(0);expect(s.stage3!.turn).toBeGreaterThan(used);
 expect(s.p4!.g4!.actionTurn).toBe(used);
 s.players[0].ap=2;give(s,0,'basic-046#01');go(s,{type:'skill',kind:'g4-man',target:2},false);
});
it('生活委员：Strong 对一次实际棋子伤害正常学习，随后同技能的新棋子根免疫且不加裸伤',()=>{
 let s=setTokens(fixture(['god-011','god-005','character-025','character-048'],['r1c4','r2c2','r1c6','r2c6']),['r1c3','r1c2']);
 s.random.dice=[4,6];
 const serial=s.p4!.g2!.serial;
 s=go(s,{type:'move'});s=go(s,{type:'step',path:['r1c3','r1c2']});
 expect(s.choice?.kind).toBe('g4-token-replace');s=pick(s,{accept:false});
 expect(s.players[1].hp).toBe(3);
 expect(s.p4!.g2!.memory[1]).toEqual([{identity:'skill:g4-token',root:serial+1}]);
 expect(s.p4!.g2!.serial).toBe(serial+2);conserved(s);
});
it('真正的man：花的是支付前真实AP；真实搏击操弃牌返还不再次支付或重开',()=>{
 let s=fixture(manCast,manCells);const id='basic-004#01';
 // Record an authentic exercise owner without spending the card's own attack.
 give(s,0,id);s.exercise!.owners[id]=0;
 s.players[0].ap=2;
 s=go(s,{type:'skill',kind:'g4-man',target:1});s=pick(s,{accept:false});
 expect(s.discard).toContain(id);expect(s.players[0].ap).toBe(1);expect(g4ManAction(s,0).available).toBe(false);
});
it('真正的man：章鱼改向仍是真实第三方落格，不刷新man；拒绝改向保留原撞位并续击',()=>{
 const cast=['god-016','character-013','character-025','god-015'];
 for(const redirect of [true,false]){
  let s=fixture(cast,manCells);s.players[0].hp=.5;s.players[0].ap=3;give(s,0,'basic-045#01');
  s=go(s,{type:'skill',kind:'g4-man',target:1});
  expect(s.players[0]).toMatchObject({hp:1.5,ap:0,hand:[]});
  s=pick(s,{cell:'r1c4'});expect(s.choice).toMatchObject({kind:'g3-octopus',actor:3});
  expect(s.choice!.options?.r1c2).toEqual(['r1c2']);
  s=pick(s,redirect?{option:'r1c2'}:{});
  expect(s.players[1]).toMatchObject({hp:3,cell:redirect?'r1c2':'r1c4'});
  expect(s.discard.filter(id=>id==='basic-045#01')).toHaveLength(1);
  if(redirect)expect(s.choice).toBeNull();
  else {expect(s.choice?.kind).toBe('g4-elbow-next');s=pick(s,{accept:false});}
  expect(s.p4!.g4!.man.chains).toEqual([]);conserved(s);
 }
});
it('真正的man：从旧离院窗口恢复时，原落点若已不是相邻合法格则不强制传送或刷新',()=>{
 let s=fixture(manCast,['r4c6','r4c8','r3c6','r2c6'],{courses:[null,'course-007',null,null]});give(s,0,'basic-045#01');
 s=go(s,{type:'skill',kind:'g4-man',target:1});s=pick(s,{cell:'r3c8'});
 expect(s.choice).toMatchObject({kind:'course-leave',actor:1});
 // Saved-state fixture with an already changed target position: the old
 // permission may be accepted, but its old landing must be revalidated.
 s=JSON.parse(JSON.stringify(s));s.players[1].cell='r1c8';validateState(s);
 s=pick(s,{accept:true});expect(s.players[1]).toMatchObject({hp:3,cell:'r1c8'});
 expect(s.p4!.g4!.man.chains).toEqual([]);expect(s.choice).toBeNull();
});
