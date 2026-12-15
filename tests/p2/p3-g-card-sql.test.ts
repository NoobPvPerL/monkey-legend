import {afterAll,beforeAll,expect,it} from 'vitest';
import {readFile} from 'node:fs/promises';
import {database} from './database';
import {gFixture,gRun} from './p3-g-fixture';
import {give} from './p3-fixture';
import {ports,die,command,unusedInitial,clean} from './p3-g-dice-fixture';
import {gCardTask,gCardChoose,gSubmissionTasks,gWhiteEyeTargets} from '../../packages/game-core/src/p3-g-card-rules';
import {gFreeQuote} from '../../packages/game-core/src/p3-g-cards';
import {gDog,gDogTargets} from '../../packages/game-core/src/p3-g-skills';
import {gDispatch} from '../../packages/game-core/src/p3-g-dice';
import {runtimeForVersion} from '../../packages/game-data/src/index';
import {rememberExerciseOwner} from '../../packages/game-core/src/exercise';
import type {GameState,Command,DispatchResult,Task} from '../../packages/game-core/src/types';
import type {Stage3Ports} from '../../packages/game-core/src/stage3-engine';
const db=await database(undefined,28);afterAll(()=>db.close());let serial=0;
const p={...ports,select:(s:GameState,kind:any,a:number,at:number,extra:any)=>{ports.select(s,kind,a,at,extra);if(kind==='g-discard')s.choice!.deadline=at+20000;},die:(s:GameState,reason:string,owner:number|null= null)=>die(s,owner,reason),draw:(s:GameState,a:number,count:number)=>{let actual=0;for(let i=0;i<count&&s.deck.length;i++){const card=s.deck.shift()!;rememberExerciseOwner(s,a,card);s.players[a].hand.push(card);actual++;}ports.emit(s,'draw',`S${a+1} ${runtimeForVersion(s.version).characters[s.players[a].character].name} 摸${actual}张`,{actor:a,count:actual});}} as Stage3Ports;
beforeAll(async()=>{
 const original=(await db.query<{sql:string}>("select pg_get_functiondef('ml_private.int(jsonb,integer)'::regprocedure) sql")).rows[0].sql;await db.exec(original.replace(/FUNCTION ml_private\.(?:"int"|int)\(/i,'FUNCTION ml_private.int_before_p3g('));await db.exec(await readFile('database/engine/p3-g.sql','utf8'));
 // Explicit development-only catalog, not a migration or room activation.
 const profile=(await db.query<{v:any}>("select value v from ml_private.catalog where key='ruleset:web-v0.1.17'")).rows[0].v;profile.runtimeData=runtimeForVersion('web-v0.1.18');profile.manifest={...profile.manifest,version:'web-v0.1.18',status:'development'};await db.query("insert into ml_private.catalog(key,value) values('ruleset:web-v0.1.18',$1::jsonb)",[JSON.stringify(profile)]);
 for(const name of ['exercise_remember','exercise_discard']){const body=(await db.query<{sql:string}>(`select pg_get_functiondef('ml_private.${name}(jsonb,${name==='exercise_remember'?'integer,text':'jsonb'})'::regprocedure) sql`)).rows[0].sql;await db.exec(body.replaceAll("'web-v0.1.17'","'web-v0.1.17','web-v0.1.18'"));}
 const name=(await db.query<{sql:string}>("select pg_get_functiondef('ml_private.name(jsonb,integer)'::regprocedure) sql")).rows[0].sql;await db.exec(name.replace('FUNCTION ml_private.name(','FUNCTION ml_private.name_before_gcard_test('));
 await db.exec(`create or replace function ml_private.name(s jsonb,a integer) returns text language sql stable set search_path=pg_catalog,ml_private as $$select case when ml_private.p3g_enabled(s) then 'S'||(a+1)||' '||(ml_private.version_catalog(s->>'version')#>>array['runtimeData','characters',s#>>array['players',a::text,'character'],'name']) else ml_private.name_before_gcard_test(s,a) end$$;
 create or replace function ml_private.select_choice(s jsonb,kind text,a integer,at double precision,extra jsonb default '{}') returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$begin s:=ml_private.pause(s,at);s:=s||jsonb_build_object('phase','choice','choiceSerial',(s->>'choiceSerial')::int+1,'choice',jsonb_build_object('id',(s->>'choiceSerial')::int+1,'kind',kind,'actor',a,'deadline',at+case when kind='g-discard' then 20000 else 30000 end,'paused',true)||extra);return ml_private.emit(s,'choice','S'||(a+1)||' 等待选择：'||kind);end $$;
 create or replace function ml_private.p3g_dispatch_core(s jsonb,cmd jsonb,at double precision) returns jsonb language plpgsql volatile set search_path=pg_catalog,ml_private as $$begin perform ml_private.need(cmd->'actor'=s#>'{choice,actor}','请交给待选择的座位操作');s:=ml_private.p3g_card_choose(s,cmd,at,false);perform ml_private.need(s->>'_gCardHandled'='true','missing G choice');s:=s-'_gCardHandled';s:=s||jsonb_build_object('choice',null,'phase','action','seen',(s->'seen')||jsonb_build_array(cmd->'id'),'revision',(s->>'revision')::int+1,'time',at);return jsonb_build_object('state',s,'ok',true);end $$;`);
});
const core=(s:GameState,cmd:Command,at:number):DispatchResult=>{if(cmd.actor!==s.choice?.actor)return {state:s,ok:false,error:'请交给待选择的座位操作'};gCardChoose(s,cmd as any,at,p,false);s.choice=null;s.phase='action';s.seen.push(cmd.id);s.revision++;s.time=at;return {state:s,ok:true};};
async function run(s:GameState,body:Record<string,unknown>,ok=true){const cmd=command(s,{type:'choose',actor:s.choice!.actor,choice:s.choice!.id,...body} as any,`g-card-sql-${++serial}`),at=s.time+1,ts=gDispatch(s,cmd,at,core,unusedInitial,p),sql=(await db.query<{v:DispatchResult}>('select ml_private.p3g_dispatch($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(s),JSON.stringify(cmd),at])).rows[0].v;expect(ts.ok,ts.error).toBe(ok);expect(sql.ok,sql.error).toBe(ok);expect(sql).toEqual(ts);return ts.state;}
function pending(ids=['character-048','character-033','character-009','character-031']){let s=gFixture(ids);give(s,0,'basic-039#01');s=gRun(s,{type:'play',card:'basic-039#01',targets:[]});expect(s.choice?.kind).toBe('g-counter');return s;}

it('role discounts preserve whole cost lineage and signed/X prices identically in TS/SQL',async()=>{
 for(const [role,def] of [['character-022','basic-019'],['character-033','basic-009'],['character-049','basic-039']]){const s=gFixture([role,'character-048','character-025','character-031']);for(const cost of [-1,0,4])for(const variable of [false,true]){const effect={origin:'card' as const,actor:0,faction:s.players[0].faction,roleModifiers:[]},expected=gFreeQuote(s as any,0,def,{cost,effect},variable),sql=(await db.query<{v:any}>('select ml_private.p3g_free_quote($1::jsonb,0,$2,$3,$4::jsonb,$5) v',[JSON.stringify(s),def,cost,JSON.stringify(effect),variable])).rows[0].v;expect(sql).toEqual(expected);}}
});
it('logical submission tasks and their serial guards match TS/SQL before easy',async()=>{
 let s=gFixture(['character-021','character-022','character-049','character-002']);give(s,0,'basic-039#01');give(s,2,'basic-001#01');s=gRun(s,{type:'play',card:'basic-039#01',targets:[]});const c=s.cardStack!.stack.at(-1)!;
 expect((await db.query<{v:any}>('select ml_private.p3g_submission_tasks($1::jsonb,$2::jsonb) v',[JSON.stringify(s),JSON.stringify(c)])).rows[0].v).toEqual(gSubmissionTasks(s,c));
 delete c.gSubmitted;s.choice=null;s.queue=[];s.phase='resolving';const compare=async(t:Task)=>{const before=structuredClone(s),handled=gCardTask(s,t,s.time+1,p),sql=(await db.query<{v:any}>('select ml_private.p3g_card_task($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(before),JSON.stringify(t),s.time+1])).rows[0].v;expect(sql._gCardHandled).toBe(handled);delete sql._gCardHandled;expect(sql).toEqual(s);};
 await compare({kind:'stage3',action:'counter',serial:c.serial});await compare({kind:'stage3',action:'g-store-discard',actor:2,serial:c.serial});expect(s.choice!.deadline-s.time-1).toBe(20000);s.choice=null;await compare({kind:'stage3',action:'g-submit-resume',serial:c.serial});await compare({kind:'stage3',action:'counter',serial:c.serial+1});
});
it('Jianmin submission draw updates original exercise ownership and complete events in TS/SQL',async()=>{
 let s=gFixture(['character-048','character-022','character-025','character-031']);give(s,0,'basic-019#01');s=gRun(s,{type:'play',card:'basic-019#01',targets:[1]});give(s,3,'basic-003#01');s.players[3].hand=[];s.deck.unshift('basic-003#01');delete s.exercise?.owners['basic-003#01'];const c={serial:99,actor:0,card:'basic-019#01',definition:'basic-019',targets:[1],effect:{origin:'card',actor:0,faction:s.players[0].faction,roleModifiers:[]},cancelled:[],elbows:[],countered:false,counter:null,responseTo:null,responseActor:null};s.cardStack!.stack=[c as any];s.queue=[];const before=structuredClone(s),t:Task={kind:'stage3',action:'g-jianmin',actor:1,serial:99};expect(gCardTask(s,t,s.time+1,p)).toBe(true);const sql=(await db.query<{v:any}>('select ml_private.p3g_card_task($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(before),JSON.stringify(t),s.time+1])).rows[0].v;delete sql._gCardHandled;expect(sql).toEqual(s);expect(s.exercise!.owners['basic-003#01']).toBe(1);
});
it('store chosen discard and timeout preserve original discard income identically in TS/SQL',async()=>{
 for(const timeout of [false,true]){const s=gFixture(['character-048','character-049','character-025','character-031']);give(s,1,'basic-003#01');rememberExerciseOwner(s,1,'basic-003#01');s.choice={id:++s.choiceSerial,kind:'g-discard',actor:1,count:1,cards:['basic-003#01'],deadline:s.time+20000,paused:true};const before=structuredClone(s),cmd=command(s,{type:'choose',actor:1,choice:s.choice.id,cards:['basic-003#01']} as any);expect(gCardChoose(s,cmd as any,s.time+1,p,timeout)).toBe(true);const sql=(await db.query<{v:any}>('select ml_private.p3g_card_choose($1::jsonb,$2::jsonb,$3,$4) v',[JSON.stringify(before),JSON.stringify(cmd),s.time+1,timeout])).rows[0].v;delete sql._gCardHandled;expect(sql).toEqual(s);expect(s.players[1].ap).toBe(21);}
});
it('role counter waits for programming and resumes its one paid attempt once in TS/SQL',async()=>{
 let s=pending();s.random.dice=[5,2];s=await run(s,{accept:true});expect(s.choice).toMatchObject({kind:'g-program',actor:1});expect(s.stage3!.g!.counterUsed[2]).toBe(true);s=JSON.parse(JSON.stringify(s));s=await run(s,{accept:true});clean(s);expect(s.cardStack!.stack.at(-1)?.countered).toBe(true);expect(s.players[2].ap).toBe(19);expect(s.random.dice).toEqual([]);expect(s.events.filter(e=>e.text==='S3 好奇怪哦支付1AP，本份逻辑牌失效')).toHaveLength(1);
});
it('declining the counter keeps the attempt and invalid requests roll back the whole G ledger in TS/SQL',async()=>{
 let s=pending();const prior=s.stage3!.g!.counterUsed.slice();await run(s,{actor:0,accept:true},false);s=await run(s,{accept:false});expect(s.stage3!.g!.counterUsed).toEqual(prior);expect(s.players[2].ap).toBe(20);
});
it('white-eye target filters and its no-card-stack start window match TS/SQL including teams and immunity',async()=>{
 const s=gFixture(['character-009','character-048','character-026','character-031']);s.mode='team';s.players.forEach((q,a)=>q.team=a%2?'B':'A');give(s,1,'basic-039#01');give(s,2,'basic-040#01');give(s,3,'basic-001#01');expect((await db.query<{v:any}>('select ml_private.p3g_white_targets($1::jsonb,0) v',[JSON.stringify(s)])).rows[0].v).toEqual(gWhiteEyeTargets(s,0));
 const before=structuredClone(s),t:Task={kind:'stage3',action:'g-white-eye',actor:0};expect(gCardTask(s,t,s.time+1,p)).toBe(true);const sql=(await db.query<{v:any}>('select ml_private.p3g_card_task($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(before),JSON.stringify(t),s.time+1])).rows[0].v;delete sql._gCardHandled;expect(sql).toEqual(s);expect(s.choice).toMatchObject({kind:'g-white-eye',targets:[1,3],count:2});
});
it('chosen and timeout white-eye transfers preserve random order, original ownership and whole state in TS/SQL',async()=>{
 for(const timeout of [false,true]){const s=gFixture(['character-009','character-048','character-025','character-031']);give(s,1,'basic-039#01');give(s,1,'basic-040#01');give(s,2,'basic-003#01');rememberExerciseOwner(s,2,'basic-003#01');give(s,3,'basic-001#01');s.choice={id:++s.choiceSerial,kind:'g-white-eye',actor:0,targets:[1,2,3],count:2,deadline:s.time+30000,paused:true};const before=structuredClone(s),cmd=command(s,{type:'choose',actor:0,choice:s.choice.id,targets:[2,1]} as any);expect(gCardChoose(s,cmd as any,s.time+1,p,timeout)).toBe(true);const sql=(await db.query<{v:any}>('select ml_private.p3g_card_choose($1::jsonb,$2::jsonb,$3,$4) v',[JSON.stringify(before),JSON.stringify(cmd),s.time+1,timeout])).rows[0].v;delete sql._gCardHandled;expect(sql).toEqual(s);expect(s.players[0].hand).toHaveLength(2);expect(s.deck).toEqual(before.deck);expect(s.exercise).toEqual(before.exercise);}
});
it('white-eye authority still rejects selecting all three legal opponents without changing state',async()=>{
 const s=gFixture(['character-009','character-048','character-025','character-031']);
 give(s,1,'basic-039#01');give(s,2,'basic-003#01');give(s,3,'basic-001#01');
 expect(gWhiteEyeTargets(s,0)).toEqual([1,2,3]);
 s.choice={id:++s.choiceSerial,kind:'g-white-eye',actor:0,targets:[1,2,3],count:2,deadline:s.time+30000,paused:true};
 const before=structuredClone(s);
 expect(await run(s,{targets:[1,2,3]},false)).toEqual(before);
 expect(gRun(s,{type:'choose',choice:s.choice.id,targets:[1,2,3]},false)).toEqual(before);
});
it('dog target protections, fee and queued direction preserve the full TS/SQL state',async()=>{
 const s=gFixture(['character-022','character-010','character-026','character-031']);s.mode='team';s.players.forEach((q,a)=>q.team=a===0||a===3?'A':'B');expect((await db.query<{v:any}>('select ml_private.p3g_dog_targets($1::jsonb,0) v',[JSON.stringify(s)])).rows[0].v).toEqual(gDogTargets(s,0));const before=structuredClone(s);gDog(s,0,3,'left',p);expect((await db.query<{v:any}>('select ml_private.p3g_dog($1::jsonb,0,3,$2) v',[JSON.stringify(before),'left'])).rows[0].v).toEqual(s);expect(s.queue).toEqual([{kind:'stage3',action:'g-dog-move',actor:0,target:3,data:{direction:'left'}}]);
});
