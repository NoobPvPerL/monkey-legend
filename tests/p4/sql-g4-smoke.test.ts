import {expect,it,afterAll} from 'vitest';
import {database} from '../p2/database';

const db=await database(undefined,40);
afterAll(()=>db.close());
const q=async(sql:string,...args:any[])=>{
 try{return (await db.query<{v:any}>('select '+sql+' v',args)).rows[0].v;}
 catch(err:any){throw Error(err.message+' · '+err.where);}
};
const chars=['god-004','god-008','god-011','god-016'];
it('040 isolated internal game factory and public gate',async()=>{
 const h=await q('public.ml_health()');expect(h).toMatchObject({engineRevision:40,p4G3Ready:true,p4G4Ready:true,ok:true,godDefinitions:16});
 let s=await q('ml_private.create_game($1::jsonb,1000)',JSON.stringify({mode:'ffa',ruleVersion:'web-v0.1.29',seed:42,seats:[0,1,2,3],first:0,characters:chars}));
 expect(s.choice.kind).toBe('god-birth');
 for(let n=0;s.choice&&n<22;n++){
  const c=s.choice;const cmd={id:'turn-'+n,actor:c.actor,revision:s.revision,...(c.kind==='god-birth'?{type:'choose',choice:c.id,cell:c.cells[0]}:{type:'tick'})};
  const r=await q('ml_private.dispatch($1::jsonb,$2::jsonb,$3)',JSON.stringify(s),JSON.stringify(cmd),cmd.type==='tick'?c.deadline:s.time+1);
  expect(r.ok,[c.kind,r.error].join(' · ')).toBe(true);s=r.state;
 }
 expect(s.phase).toBe('action');
 expect(await q('ml_p4g4.g4_valid($1::jsonb)',JSON.stringify(s))).toBe(true);
 const v=await q('ml_private.public_view($1::jsonb,0)',JSON.stringify(s));
 expect(v.g4.board.tokens).toEqual([]);
},120000);
