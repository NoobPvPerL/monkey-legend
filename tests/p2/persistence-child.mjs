// Dedicated test process; never packaged with the database migrations.
import {PGlite} from '@electric-sql/pglite';
import {readFile,readdir} from 'node:fs/promises';
const [stage,path]=process.argv.slice(2);const db=new PGlite(path);await db.waitReady;
const name=i=>'持久测试'+i,token=i=>String(i+1).repeat(64);
const call=async request=>(await db.query('select public.ml_room($1::jsonb) v',[JSON.stringify(request)])).rows[0].v;
if(stage==='init'){
 await db.exec('create role anon; create role authenticated;');for(const f of (await readdir('database/migrations')).filter(x=>x.endsWith('.sql')).sort())await db.exec(await readFile('database/migrations/'+f,'utf8'));
 await db.exec('create or replace function ml_private.now_ms() returns bigint language sql as $$ select 1000000::bigint $$;');
 // Dedicated seeded replay for the custom-birth regression only. The original case still uses secure UUID entropy.
 if(process.argv[4]==='birth'){
  const {v}= (await db.query("select (public.ml_health()->>'engineRevision')::int v")).rows[0];
  // Newer application health does not migrate ordinary room drafts from v25.
  const ns=v===36||v===37||v===38||v===39||v===40?'ml_p4g0':v===35?'ml_p4d':null;
  if(!ns)throw Error('No seeded persistence fixture for engine revision '+v);
  // Persist test-generator state through all three Node processes without replacing the game's deck, random ledger or phase.
  await db.exec(`create table ml_private.persistence_test_entropy(seed bigint not null);
   insert into ml_private.persistence_test_entropy values (1);
   create or replace function ${ns}.entropy(n bigint) returns bigint language plpgsql volatile set search_path=pg_catalog as $$
   declare seed bigint; v bigint;
   begin
    if n<1 or n>4294967296 then raise exception '随机范围无效'; end if;
    loop
     update ml_private.persistence_test_entropy e set seed=(e.seed*1664525+1013904223)%4294967296 returning e.seed into seed;
     v:=('x'||substr(md5(seed::text),1,8))::bit(32)::bigint;
     exit when v<floor(4294967296::numeric/n)*n;
    end loop;
    return v%n;
   end $$;`);
 }
 let first=await call({op:'create',name:name(0),token:token(0),requestId:'create'});if(!first.ok)throw Error(first.error);const roomId=first.snapshot.roomId;
 for(let i=1;i<4;i++){const r=await call({op:'join',name:name(i),token:token(i),requestId:'join',code:first.snapshot.code});if(!r.ok)throw Error(r.error);}
 const base=i=>({name:name(i),token:token(i),roomId,epoch:1});
 for(let i=0;i<4;i++){const s=(await call({...base(i),op:'view'})).snapshot;const r=await call({...base(i),op:'ready',requestId:'ready',roomRevision:s.roomRevision,ready:true});if(!r.ok)throw Error(r.error);}
 const s=(await call({...base(0),op:'view'})).snapshot;first=await call({...base(0),op:'start',requestId:'start',roomRevision:s.roomRevision});if(!first.ok)throw Error(first.error);
 // Current P4 draft has four role picks then four explicit course choices.
 for(let i=0;first.snapshot.draft&&i<8;i++){const a=first.snapshot.draft.offer.actor,v=(await call({...base(a),op:'view'})).snapshot;first=await call({...base(a),op:'draft-pick',requestId:'pick-'+i,matchId:v.matchId,revision:v.draft.revision,offer:v.draft.offer.id,character:v.draft.status==='courses'?'none':v.draft.offer.candidates[0]});if(!first.ok)throw Error(first.error);}
 if(!first.snapshot.game)throw Error('Role/course draft failed to enter game');
 // Use the real birth choice before relocating players. An empty pending-birth cell is an engine invariant.
 const pending=(await db.query('select game from ml_private.rooms where id=$1',[roomId])).rows[0].game;
 const birth=pending.choice?.kind==='h-birth'?pending.choice:null;
 if(process.argv[4]==='birth'&&!birth)throw Error('Seeded fixture did not open a custom birth');
 if(birth){
  if(pending.players[birth.actor].cell!==''||pending.players[birth.actor].character!=='character-035')throw Error('Expected the ordinary custom-birth role off the board');
  const r=await call({...base(birth.actor),op:'game',requestId:'birth-before-relocation',matchId:first.snapshot.matchId,
   revision:pending.revision,intent:{type:'choose',choice:birth.id,cell:birth.cells[0]}});
  if(!r.ok)throw Error(r.error);
  const placed=(await db.query('select game from ml_private.rooms where id=$1',[roomId])).rows[0].game;
  if(placed.choice?.kind==='h-birth'||placed.players[birth.actor].cell!==birth.cells[0])throw Error('Custom birth was not resolved');
 }
 // Keep natural termination deterministic: protected areas can now remain safe for many rounds.
 const row=(await db.query('select game from ml_private.rooms where id=$1',[roomId])).rows[0];row.game.players.forEach((p,i)=>p.cell=['r3c1','r3c2','r4c1','r4c2'][i]);await db.query('update ml_private.rooms set game=$2::jsonb where id=$1',[roomId,JSON.stringify(row.game)]);
 first=await call({...base(0),op:'view'});
 const digest=(await db.query("select encode(sha256(convert_to(game::text,'UTF8')),'hex') digest from ml_private.rooms where id=$1",[roomId])).rows[0].digest;
 console.log(JSON.stringify({snapshot:first.snapshot,digest}));
}else{
 const at=stage==='late'?4600000:1005000;
 await db.exec(`create or replace function ml_private.now_ms() returns bigint language sql as $$ select ${at}::bigint $$;`);
 const roomId=(await db.query("select id from ml_private.rooms where status<>'closed' limit 1")).rows[0].id;
 const r=await call({op:'resume',name:name(0),token:token(0),roomId});if(!r.ok)throw Error(r.error);
 const digest=(await db.query("select encode(sha256(convert_to(game::text,'UTF8')),'hex') digest from ml_private.rooms where id=$1",[roomId])).rows[0].digest;
 console.log(JSON.stringify({snapshot:r.snapshot,digest}));
}
await db.close();
