import {expect,it} from 'vitest';
import {enabledGodIdsForVersion} from '../../packages/game-data/src/p4-gods';
import {commandSchema} from '../../packages/online/src/protocol';
import {database} from '../p2/database';

const ids=Array.from({length:16},(_,i)=>`god-${String(i+1).padStart(3,'0')}`);
const g4=['god-004','god-008','god-011','god-016'] as const;
const base={op:'draft-pick',requestId:'draft-g4',matchId:'1580d587-7f17-4c78-bffd-fba502be7d56',revision:0,offer:1};

it('generic draft wire accepts all sixteen exact god IDs without changing ordinary or course syntax',()=>{
 expect([...enabledGodIdsForVersion('web-v0.1.29')].sort()).toEqual(ids);
 for(const character of [...ids,'character-001','course-008','none'])
  expect(commandSchema.safeParse({...base,character}).success,character).toBe(true);
});

it('generic draft wire still rejects unknown god IDs, malformed types and client-supplied authority fields',()=>{
 for(const character of ['god-000','god-017','god-040','god-04','god-0040','GOD-004','god-004\n',' god-004',4,null])
  expect(commandSchema.safeParse({...base,character}).success,JSON.stringify(character)).toBe(false);
 for(const extra of [{actor:0},{candidates:['god-004']},{catalogVersion:'web-v0.1.29'},{godsEnabled:true}])
  expect(commandSchema.safeParse({...base,character:'god-004',...extra}).success).toBe(false);
});

it('saved v28 SQL authority still rejects wire-valid G4 gods against its actual draft offer',async()=>{
 const db=await database(undefined,39);
 try{
  type Draft={catalogVersion:string;revision:number;offer:{actor:number;id:number;candidates:string[]}};
  const random={seed:42,dice:[],bombs:[],reshuffles:[],sortedReshuffles:false};
  const state=(await db.query<{s:Draft}>("select ml_p4g3.stage4_create_draft('ffa',$1::jsonb,1000) s",[JSON.stringify(random)])).rows[0].s;
  expect(state.catalogVersion).toBe('web-v0.1.28');
  const cmd={id:'g4-wire-authority',type:'pick',actor:state.offer.actor,revision:state.revision,offer:state.offer.id};
  const pick=async(character:string)=>(await db.query<{r:{ok:boolean;state:Draft}}>(
   'select ml_p4g3.dispatch_draft($1::jsonb,$2::jsonb,1001) r',[JSON.stringify(state),JSON.stringify({...cmd,character})])).rows[0].r;
  for(const character of g4){
   expect(state.offer.candidates).not.toContain(character);
   expect(commandSchema.safeParse({...base,character}).success).toBe(true);
   expect(await pick(character)).toMatchObject({ok:false,state});
  }
  expect((await pick(state.offer.candidates[0])).ok).toBe(true);
 }finally{await db.close();}
},45000);
