import {afterAll, expect, it} from 'vitest';
import {createGame, dispatch, validateState} from '../../packages/game-core/src/index';
import {p4DActions} from '../../packages/game-core/src/p4-d';
import type {Command, DispatchResult, GameState, Setup} from '../../packages/game-core/src/types';
import {database} from '../p2/database';

// Reachability samples, not a proof over all possible games. No injected cards, queue,
// action phase, timing exceptions or altered saves. Both engines start from a seed.
const db = await database(undefined, 35);
afterAll(() => db.close());
const bath = {type:'course', kind:'bath'} as const;
const saved = (s:GameState):GameState => JSON.parse(JSON.stringify(s));
type Intent<T> = T extends Command ? Omit<T, 'id'|'revision'|'actor'> : never;

async function game(seed:number, holder:number) {
  const setup:Setup = {
    mode:'ffa', ruleVersion:'web-v0.1.24', seed, seats:[0,1,2,3], first:0,
    characters:seed===40 ? ['character-002','character-048','character-025','character-031']
      : ['character-048','character-022','character-025','character-031'],
    courses:holder===0 ? ['course-008','course-005','course-003','course-004']
      : holder===1 ? ['course-005','course-008','course-003','course-004']
      : ['course-005','course-003','course-008','course-004'],
  };
  let ts = createGame(setup,1000);
  let sql = (await db.query<{v:GameState}>('select ml_private.create_game($1::jsonb,1000) v',
    [JSON.stringify(setup)])).rows[0].v;
  validateState(ts);
  expect(sql).toStrictEqual(saved(ts));
  let n = 0;
  async function send(intent:Intent<Command>, actor=ts.choice?.actor??ts.active, ok=true, at=ts.time+1) {
    const cmd:Command = {...intent, actor, revision:ts.revision, id:`d2-time-${seed}-${++n}`};
    const before = saved(ts);
    const t = dispatch(ts,cmd,at);
    const q = (await db.query<{v:DispatchResult}>('select ml_private.dispatch($1::jsonb,$2::jsonb,$3) v',
      [JSON.stringify(sql),JSON.stringify(cmd),at])).rows[0].v;
    expect(t.ok,cmd.id+': TS '+t.error).toBe(ok);
    expect(q.ok,cmd.id+': SQL '+q.error).toBe(ok);
    expect(q.state,cmd.id).toStrictEqual(saved(t.state));
    if (!ok) expect(q.state).toStrictEqual(before);
    // Reload each engine's own output, also at nested and rejected choice boundaries.
    ts = saved(t.state);
    sql = q.state;
    validateState(ts);
    return ts;
  }
  async function blocked() {
    expect(p4DActions(ts,holder).bath).toMatchObject({available:false, reason:'等待自己的自由行动', remaining:0});
    expect(ts.players[holder].ap).toBeGreaterThanOrEqual(2);
    await send(bath,holder,false);
  }
  async function wash() {
    expect(ts).toMatchObject({active:holder, phase:'action', choice:null, queue:[], resolving:[], cardStack:{stack:[]}});
    expect(p4DActions(ts,holder).bath).toMatchObject({available:true, cost:2});
    const before = saved(ts);
    const s = await send(bath,holder);
    expect(s.players.map(p=>[p.hp,p.ap,p.hand])).toEqual(before.players.map(p=>[p.hp,p.ap-(p.seat===holder?2:0),p.hand]));
    expect(p4DActions(s,holder).bath).toMatchObject({available:false, remaining:1});
    return s;
  }
  return {send, blocked, wash, initial:saved(ts)};
}

for (const mode of ['decline','omitted','timeout','retry'] as const) {
  it(`D2 seed 40: own nested elbow counter blocks Bath; ${mode} settles before free action`,async()=>{
    const {send,blocked,wash} = await game(40,0);
    let s = await send({type:'play',card:'basic-008#01',targets:[1]});
    expect(s.choice).toMatchObject({kind:'easy',actor:0});
    s = await send({type:'choose',choice:s.choice!.id,accept:false});
    expect(s.choice).toMatchObject({kind:'response',actor:1});
    await blocked();
    s = await send({type:'choose',choice:s.choice!.id,card:'basic-002#01'});
    expect(s).toMatchObject({active:0,phase:'choice',choice:{kind:'easy',actor:0,paused:true}});
    expect(s.cardStack!.stack.map(c=>c.card)).toEqual(['basic-008#01','basic-002#01']);
    expect(s.cardStack!.stack[1].responseTo).toBe(s.cardStack!.stack[0].serial);
    expect(s.queue.map(t=>t.action)).toEqual(['continue','effect']);
    expect(s.players[0].ap).toBe(4);
    await blocked();
    const choice=s.choice!.id;
    if (mode==='retry') {
      s = await send({type:'choose',choice,accept:true});
      expect(s.choice).toMatchObject({kind:'easy',id:choice,actor:0});
      expect(s.players[0].ap).toBe(3);
      await blocked();
      s = await send({type:'choose',choice,accept:true});
      expect([s.players[0].ap,s.players[1].ap]).toEqual([10,0]);
      await wash();
      return;
    }
    s = mode==='timeout' ? await send({type:'tick'},0,true,s.choice!.deadline)
      : await send({type:'choose',choice,...(mode==='decline'?{accept:false}:{})});
    expect([s.players[0].ap,s.players[1].ap]).toEqual([2,10]);
    s = await wash();
    expect(s.players[0]).toMatchObject({ap:0,hp:4});
    await send({type:'end'});
    s = await send({type:'play',card:'basic-007#02',targets:[0]},1);
    expect(s.players[0].hp).toBe(2);
  });
}

it('D2 seed 19: own forced delivery is a choice, not a free action; no return of a settled card',async()=>{
  const {send,blocked,wash} = await game(19,0);
  const card='basic-011#02';
  await send({type:'skill',kind:'quote-cost',card});
  let s = await send({type:'play',card,targets:[]});
  expect(s.choice?.kind).toBe('card-counter');
  s = await send({type:'choose',choice:s.choice!.id,accept:false});
  expect(s).toMatchObject({active:0,phase:'choice',choice:{kind:'forced-card',actor:0,source:0}});
  expect(s.players[0].hand).toContain('basic-003#04');
  await blocked();
  for (const [seat,item] of ['basic-003#04','basic-009#08','basic-009#11'].entries()) {
    expect(s.choice).toMatchObject({kind:'forced-card',actor:seat});
    s = await send({type:'choose',choice:s.choice!.id,card:item});
    expect(s.players[seat].hand).not.toContain(item);
  }
  expect(s.choice?.kind).toBe('runner-roll');
  await send({type:'choose',choice:s.choice!.id,accept:false});
  s = await wash();
  expect(s.players[0].hand).not.toContain('basic-003#04');
});

for (const [seed,mode,holder,card,payments] of [
  [21,'lmm',1,'basic-026#02',['basic-038#01','basic-041#02','basic-035#02']],
  [6,'tribute',2,'basic-031#01',['basic-009#05','basic-058#02']],
] as const) {
  it(`D2 seed ${seed}: ${mode} payer cannot bathe until after all payments and turn transfer`,async()=>{
    const {send,blocked,wash} = await game(seed,holder);
    await send({type:'skill',kind:'quote-cost',card});
    let s = await send({type:'play',card,targets:[]});
    if (mode==='tribute') {
      expect(s.choice?.kind).toBe('board-path');
      s = await send({type:'choose',choice:s.choice!.id,option:'0'});
    }
    expect(s.active).toBe(0);
    expect(s.choice).toMatchObject({kind:'board-tax',actor:holder,source:0,data:{mode}});
    expect(s.players[holder].ap).toBe(5);
    await blocked();
    for (const [offset,item] of payments.entries()) {
      const seat=holder+offset;
      expect(s.choice).toMatchObject({kind:'board-tax',actor:seat,data:{mode}});
      s = await send({type:'choose',choice:s.choice!.id,card:item});
      expect(s.players[seat].hand).not.toContain(item);
      expect(s.players[0].hand).toContain(item);
    }
    expect(s.players[holder].ap).toBe(mode==='tribute'?4:5);
    expect(s).toMatchObject({phase:'action',active:0,choice:null});
    await blocked();
    await send({type:'end'});
    if (mode==='tribute') {
      s = await send({type:'end'});
      expect(s.choice).toMatchObject({kind:'discard',actor:1});
      await send({type:'choose',choice:s.choice!.id,cards:['basic-051#02']});
    }
    s = await wash();
    expect(s.players[holder].ap).toBe(mode==='tribute'?2:3);
    expect(s.players[0].hand).toEqual(expect.arrayContaining([...payments]));
  });
}

it('D2 seed 78: hand theft settles in the play command and Bath on the following turn does not undo it',async()=>{
  const {send,blocked,wash,initial} = await game(78,1);
  const taken=['basic-009#03','basic-060#02'];
  expect(initial.players[1].hand).toEqual(expect.arrayContaining(taken));
  let s = await send({type:'play',card:'basic-024#02',targets:[1],take:'hand'});
  expect(s).toMatchObject({active:0,phase:'action',choice:null,queue:[],cardStack:{stack:[]}});
  expect(s.players[0].hand).toEqual(expect.arrayContaining(taken));
  for(const item of taken) expect(s.players[1].hand).not.toContain(item);
  await blocked();
  await send({type:'end'});
  s = await wash();
  expect(s.players[0].hand).toEqual(expect.arrayContaining(taken));
});

for (const first of [true,false]) {
  it(`D2 seed 30: Bath ${first?'before':'after'} entering existing desert never suppresses a new entry tax`,async()=>{
    const {send,blocked,wash} = await game(30,1);
    const card='basic-032#02', region='尚德荟';
    await send({type:'skill',kind:'quote-cost',card});
    await send({type:'play',card,region,targets:[]});
    let s = await send({type:'end'});
    expect(s.stage4!.deserts[region]).toMatchObject({owner:0,effect:{origin:'card'}});
    if (first) await wash();
    s = await send({type:'move'});
    expect(s).toMatchObject({active:1,phase:'moving',choice:null});
    if (!first) await blocked();
    s = await send({type:'step',path:['r1c6']});
    expect(s.choice).toMatchObject({kind:'board-tax',source:0,actor:1,data:{mode:'desert'}});
    if (!first) await blocked();
    const before = s.players[1].ap;
    s = await send({type:'choose',choice:s.choice!.id,action:'ap'});
    expect(s.players[1].ap).toBe(before-1);
    expect(s.players[0].ap).toBe(5);
    s = await send({type:'stop'});
    if (!first) s = await wash();
    expect(s.players[1].ap).toBe(1); // 5 - 2 Bath - 1 tax - 1 movement
    expect(s.stage4!.deserts[region].owner).toBe(0);
  });
}
