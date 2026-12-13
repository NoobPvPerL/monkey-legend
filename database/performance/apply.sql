-- Standalone P3.9 patch after 030. Run as the migration owner.
begin;
lock table ml_private.catalog in share row exclusive mode;
do $$ begin
 if (public.ml_health()->>'engineRevision')::int is distinct from 30 then
  raise exception 'Requires engine 30';
 end if;
end $$;
-- Avoid decompressing the entire version catalog for each card or map lookup.
create table ml_private.latency_runtime(name text primary key,data jsonb not null);
revoke all on ml_private.latency_runtime from public,anon,authenticated;
insert into ml_private.latency_runtime
 select e.key,e.value from ml_private.catalog c cross join lateral jsonb_each(c.value->'runtimeData') e
 where c.key='ruleset:web-v0.1.19' and c.value#>>'{manifest,status}' in ('playable','development');
-- Any catalog write invalidates this optional accelerator. Fall back to live rules.
create function ml_private.invalidate_latency_runtime() returns trigger language plpgsql
 set search_path=pg_catalog,ml_private as $$ begin delete from ml_private.latency_runtime; return null; end $$;
revoke all on function ml_private.invalidate_latency_runtime() from public,anon,authenticated;
create trigger latency_catalog_change after insert or update or delete or truncate on ml_private.catalog
 for each statement execute function ml_private.invalidate_latency_runtime();
CREATE OR REPLACE FUNCTION ml_private.runtime_data(v text, k text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'ml_private'
AS $function$ declare profile jsonb; result jsonb; begin
 if v='web-v0.1.19' then
  select data into result from ml_private.latency_runtime where name=k;
  if found then return result; end if;
 end if;
 profile:=ml_private.version_catalog(v);
 perform ml_private.need((profile#>>'{manifest,status}'='playable' or (v in ('web-v0.1.6','web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19') and profile#>>'{manifest,status}'='development')),'经典图仅完成数据基础，后续规则未启用');
 result:=profile->'runtimeData'->k; perform ml_private.need(result is not null,'未知版本数据键'); return result;
end $function$;
CREATE OR REPLACE FUNCTION ml_private.stage4_from_base(s jsonb, a integer, base jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'ml_private'
AS $function$
declare p jsonb:=s->'players'->a;r jsonb:=s->'stage4';free boolean:=ml_private.stage4_on_board(s,a) and (s->>'active')::int=a and s->>'phase'='action' and s->'choice'='null'::jsonb;
 blocked boolean:=ml_private.stage3_mount_blocked(s,a);normal integer:=ml_private.stage3_fixed_cost(s,a,ml_private.stage4_location_move_cost(s,a));card text;definition text;d jsonb;info jsonb;tea boolean;exercise boolean;targeted boolean;targets jsonb;elbow boolean;pushes jsonb;target integer;cells jsonb;direction text;cell text;options jsonb;cards jsonb:='{}';copies jsonb;steal jsonb;watch text;record jsonb;watch_cell text;flight jsonb:='[]';gift jsonb:='[]';interrupt text;reserve integer;can_interrupt boolean;begin
 for card in select v#>>'{}' from ml_private.arr(p->'hand') v loop
  definition:=split_part(card,'#',1);d:=ml_private.stage4_content()#>array['cards',definition];info:=base#>array['cards',card];tea:=definition='basic-002' and r#>>array['tea',a::text]='true';exercise:=definition in ('basic-003','basic-004','basic-005') and r#>>array['exerciseFree',a::text]='true';
  targeted:=tea or d->>'type'='attack' or definition in ('basic-016','basic-037','basic-018','basic-019','basic-021','basic-022','basic-024','basic-029','basic-030','basic-035','basic-036') or definition='basic-002' and p->>'character'='character-023';
  targets:=case when tea then ml_private.stage4_tea_targets(s,a) when d->>'inherited'='true' then info->'targets' when targeted then ml_private.stage4_targets(s,a,card) else '[]'::jsonb end;
  elbow:=tea or definition='basic-002' and p->>'character'='character-023';pushes:='{}';
  if elbow then for target in select (v#>>'{}')::int from ml_private.arr(targets) v loop cells:=ml_private.stage3_elbow_cells(ml_private.stage3_board(s),a,target);options:='{}';foreach direction in array array['up','right','down','left'] loop cell:=ml_private.stage3_direction_cell(s#>>array['players',target::text,'cell'],direction);if cell is not null and cells ? cell then options:=options||jsonb_build_object(direction,cell);end if;end loop;pushes:=pushes||jsonb_build_object(target::text,options);end loop;end if;
  cards:=cards||jsonb_build_object(card,info||jsonb_build_object('cost',case when tea or exercise then case when ml_private.p3h_prime_active(s,a) then '1'::jsonb else '0'::jsonb end when d#>>'{cost,kind}'='variable' then 'null'::jsonb else info->'cost' end,
   'needsQuote',not tea and not exercise and (info->>'needsQuote')::boolean,'costKind',d#>'{cost,kind}','printedCost',case when s->>'version' in ('web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19') and ml_private.exercise_rank(card)>0 then to_jsonb(ml_private.rule_card(s,card)->>'cost') else d->'printedCost' end,'targeted',targeted,'targets',targets,'tea',tea,'elbow',elbow,'pushes',pushes,
   'playable',(d->>'type'<>'response' or elbow) and definition not in ('basic-027','basic-028','basic-038'),'allowed',ml_private.stage4_location_card(s,a,definition) and not(ml_private.p3g_cube_face(s,a)=1 and (d->>'type'='attack' or elbow)),'region',definition in ('basic-023','basic-032','basic-033'),'counter',definition in ('basic-027','basic-028','basic-038')));
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('owner',q->'seat','card',v) order by player_ord,gear_ord),'[]') into copies from jsonb_array_elements(s->'players') with ordinality t(q,player_ord) cross join lateral jsonb_array_elements(s#>array['stage3','equipment',q->>'seat']) with ordinality g(v,gear_ord) where (q->>'seat')::int<>a and ml_private.stage4_on_board(s,(q->>'seat')::int) and split_part(v#>>'{}','#',1)<>'basic-073' and ml_private.rule_card(s,v#>>'{}')->>'slot'='mount';
 select jsonb_object_agg(q->>'seat',coalesce((select jsonb_object_agg(v#>>'{}',ml_private.stage3_equipment_options(s,a,v#>>'{}')) from ml_private.arr(s#>array['stage3','equipment',q->>'seat']) v),'{}')) into steal from ml_private.arr(s->'players') q;
 watch:=ml_private.stage4_combat_gear(s,a,'basic-060');record:=ml_private.p3h_gear_watch(s,a,watch);
 if free and not blocked and record->>'previous' is not null and record->'usedTurn' is distinct from s#>'{stage3,turn}' and record->>'previous'<>p->>'cell' and ml_private.stage4_board_empty(s,a,record->>'previous',jsonb_build_array(a)) then watch_cell:=record->>'previous';end if;
 if free and not blocked and p->>'moved'<>'true' and ml_private.stage4_combat_gear(s,a,'basic-074') is not null and (p->>'ap')::int>=normal+1 then select coalesce(jsonb_agg(v->'id' order by ord),'[]') into flight from jsonb_array_elements(ml_private.game_data(s,'cells')) with ordinality q(v,ord) where v->>'id'<>p->>'cell' and ml_private.stage4_board_empty(s,a,v->>'id',jsonb_build_array(a));end if;
 if free and ml_private.stage4_combat_gear(s,a,'basic-075') is not null then select coalesce(jsonb_agg(v->'seat' order by ord),'[]') into gift from jsonb_array_elements(s->'players') with ordinality q(v,ord) where (v->>'seat')::int<>a and ml_private.stage4_on_board(s,(v->>'seat')::int);end if;
 select v#>>'{}' into interrupt from ml_private.arr(p->'hand') v where split_part(v#>>'{}','#',1)='basic-017' limit 1;reserve:=case when (s->>'active')::int=a and s#>>'{movement,costDue}'='true' and jsonb_array_length(s#>'{movement,path}')>1 then 1 else 0 end;
 can_interrupt:=coalesce(interrupt is not null and ml_private.stage4_on_board(s,a) and p->>'character'<>'character-005' and ((s->>'active')::int<>a or s#>>array['stage3','breadBlocked',a::text]<>'true') and (p->>'ap')::int>=(ml_private.stage3_card_cost(s,a,interrupt)->>'cost')::int+reserve,false);
 return jsonb_build_object('cards',cards,'regions',(select jsonb_agg(key order by key) from jsonb_object_keys(ml_private.version_catalog(s->>'version')#>'{mapDefinition,regions}') key),
  'copyMounts',copies,'stealEquipment',steal,'watchCell',watch_cell,'flightCells',flight,'flightCost',normal+1,'giftTargets',gift,'canInterrupt',can_interrupt,'terrainSelectable',ml_private.stage4_on_board(s,a) and ml_private.stage4_combat_gear(s,a,'basic-069') is not null)||ml_private.p3g_equipment_actions(s,a,free,blocked);
end $function$;
revoke all on function ml_private.stage4_from_base(jsonb,integer,jsonb) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION ml_private.public_view(s jsonb, viewer integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'ml_private'
AS $function$ declare v jsonb:=ml_private.public_view_before_stage4(s,viewer);begin
 if s->>'version' not in ('web-v0.1.7','web-v0.1.8','web-v0.1.9','web-v0.1.10','web-v0.1.11','web-v0.1.12','web-v0.1.13','web-v0.1.14','web-v0.1.15','web-v0.1.16','web-v0.1.17','web-v0.1.18','web-v0.1.19') then return v;end if;
 if ml_private.p3e_enabled(s) then v:=jsonb_set(v,'{stage3,e}',jsonb_build_object('escapeUsed',s#>'{stage3,e,escapeUsed}'));end if;if ml_private.p3d_enabled(s) then v:=jsonb_set(v,'{stage3,d}',s#>'{stage3,d}');end if;if ml_private.p3c_enabled(s) then v:=jsonb_set(v,'{stage3,c}',s#>'{stage3,c}');end if;if ml_private.p3f_enabled(s) then v:=jsonb_set(v,'{stage3,f}',jsonb_build_object('firstDeath',s#>'{stage3,f,firstDeath}','wounds',s#>'{stage3,f,wounds}','unlimitedCeil',s#>'{stage3,f,unlimitedCeil}','home',s#>'{stage3,f,home}','executeUsed',s#>'{stage3,f,executeUsed}'));v:=jsonb_set(v,'{players}',(select jsonb_agg(case when member->>'character'='character-019' then member||jsonb_build_object('uncappedHp',true) else member end order by ord) from jsonb_array_elements(v->'players') with ordinality q(member,ord)));end if;v:=v||jsonb_build_object('stage4',ml_private.stage4_public_state(s));if ml_private.p3g_enabled(s) then if ml_private.p3h_enabled(s) then v:=jsonb_set(v,'{stage3,h}',jsonb_build_object('frozenBy',s#>'{stage3,h,frozenBy}','freezeReadyAt',s#>'{stage3,h,freezeReadyAt}','circles',s#>'{stage3,h,circles}','circleUsed',s#>'{stage3,h,circleUsed}','ren',ml_private.p3h_ren_public(s),'cooperation',ml_private.p3h_cooperate_public(s))||case when s#>'{stage3,h}' ? 'birth' then jsonb_build_object('birth',s#>'{stage3,h,birth}') else '{}'::jsonb end);end if;v:=jsonb_set(v-'exercise','{stage3,g}',ml_private.p3g_public_state(s,viewer));end if;return jsonb_set(v,'{actions,stage4}',ml_private.stage4_from_base(s,viewer,v#>'{actions,stage3}'));
end $function$;
CREATE OR REPLACE FUNCTION ml_private.room_v1(p_request jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'ml_private'
AS $function$
declare at bigint:=ml_private.now_ms(); op text:=p_request->>'op'; token text:=p_request->>'token'; hash text; req_id text:=p_request->>'requestId'; payload jsonb:=p_request-'token'-'epoch'; r ml_private.rooms; before_r ml_private.rooms; prior ml_private.intakes; receipt ml_private.receipts; a integer; m jsonb; mid uuid; pname text:=btrim(p_request->>'name'); keyname text; next_code text; attempt integer; found_room boolean:=false; outcome jsonb; reply jsonb; command jsonb; res jsonb; changed boolean:=false;
begin
 perform ml_private.need(jsonb_typeof(p_request)='object' and octet_length(p_request::text)<=16384,'请求格式无效或过大');
 perform ml_private.need(jsonb_typeof(p_request->'op')='string' and jsonb_typeof(p_request->'token')='string' and jsonb_typeof(p_request->'name')='string','身份字段必须为字符串');
 perform ml_private.need(op in ('create','join','resume','view','heartbeat','offline','ready','mode','start','leave','game','draft-pick'),'未知房间操作');
 perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in ('op','token','requestId','name','code','roomId','epoch','ready','mode','roomRevision','matchId','revision','intent','offer','character')),'请求含不允许的字段');
 perform ml_private.need(token ~ '^[a-f0-9]{64}$','恢复凭据无效'); hash:=ml_private.token_hash(token);
 perform ml_private.need(length(pname) between 1 and 24 and pname !~ '[[:cntrl:]]','玩家名须为1至24个可见字符'); keyname:=lower(pname);
 if op in ('create','join','ready','mode','start','leave','game','draft-pick') then perform ml_private.need(jsonb_typeof(p_request->'requestId')='string' and req_id ~ '^[A-Za-z0-9_-]{1,100}$','请求编号无效'); end if;
 if op in ('create','join') then
  -- Serializes identical uncertain intake retries before assigning any seat/code.
  perform pg_advisory_xact_lock(('x'||substr(hash,1,16))::bit(64)::bigint);
  select * into prior from ml_private.intakes i where i.token_hash=hash and i.request_id=req_id;
  if found then
   perform ml_private.need(prior.payload=payload,'同一请求编号不能更换内容');
   select * into r from ml_private.rooms where id=prior.room_id for update;
   perform ml_private.need(r.status<>'closed','原房间已关闭，凭据已失效');
   for a in 0..3 loop if r.members->a->>'id'=prior.member_id::text then
    r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r);
    perform ml_private.need(r.status<>'closed' and r.members->a->>'id'=prior.member_id::text,'原座位已释放');
    return jsonb_build_object('ok',true,'duplicate',true,'snapshot',ml_private.room_view(r,a,at));
   end if; end loop; raise exception '原座位已释放';
  end if;
  perform ml_private.throttle('intake:'||hash,at,30);
  if op='create' then
   perform ml_private.throttle('create:global',at,120);
   for attempt in 1..200 loop
    next_code:=lpad(ml_private.entropy(10000)::text,4,'0');
    begin
     insert into ml_private.rooms(code,created_at,updated_at,members) values(next_code,at,at,'[null,null,null,null]') returning * into r; found_room:=true;
    exception when unique_violation then null; end;
    exit when found_room;
   end loop; perform ml_private.need(found_room,'可用房间码暂不足，请稍后重试'); a:=0;
  else
   perform ml_private.need(jsonb_typeof(p_request->'code')='string' and p_request->>'code' ~ '^[0-9]{4}$','房间码必须是4位数字');
   select * into r from ml_private.rooms where code=p_request->>'code' and status<>'closed' for update;
   perform ml_private.need(found,'房间不存在或已关闭'); r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r);
   perform ml_private.need(r.status in ('lobby','finished'),'对局进行中，不能加入');
   perform ml_private.need(not exists(select 1 from ml_private.arr(r.members) x where x->>'key'=keyname),'该房间已有同名玩家，请使用原凭据恢复或换名');
   a:=null; for attempt in 0..3 loop if r.members->attempt='null'::jsonb then a:=attempt; exit; end if; end loop; perform ml_private.need(a is not null,'房间已满');
  end if;
  mid:=gen_random_uuid(); m:=jsonb_build_object('id',mid,'seat',a,'name',pname,'key',keyname,'tokenHash',hash,'ready',false,'lastSeen',at,'offlineSince',null,'joinedAt',at,'epoch',1);
  r.members:=jsonb_set(ml_private.clear_ready(r.members),array[a::text],m); r.host:=coalesce(r.host,mid); r.empty_since:=null; r.revision:=r.revision+1; r.updated_at:=at; perform ml_private.save_room(r);
  insert into ml_private.intakes values(hash,req_id,payload,r.id,mid,at);
  return jsonb_build_object('ok',true,'snapshot',ml_private.room_view(r,a,at));
 end if;
 perform ml_private.need(jsonb_typeof(p_request->'roomId')='string' and p_request->>'roomId' ~ '^[a-f0-9-]{36}$','房间身份无效');
 select * into r from ml_private.rooms where id=(p_request->>'roomId')::uuid for update;
 perform ml_private.need(found and r.status<>'closed','房间不存在或已关闭');
 -- No transition is due before the authoritative choice or turn deadline.
 if r.status='playing' and r.game->>'version'='web-v0.1.19'
    and r.game->>'phase'<>'over' and at < coalesce(
      (r.game#>>'{choice,deadline}')::double precision,
      (r.game#>>'{clock,since}')::double precision+(r.game#>>'{clock,remaining}')::double precision)
 then before_r:=r;
 else r:=ml_private.refresh_room(r,at); end if;
 a:=null; for attempt in 0..3 loop m:=r.members->attempt; if m->>'tokenHash'=hash and m->>'key'=keyname then a:=attempt; exit; end if; end loop;
 if a is null then
  perform ml_private.save_room(r);
  if op='leave' then
   select q.* into receipt from ml_private.receipts q join ml_private.intakes i on i.room_id=q.room_id and i.member_id=q.member_id where i.token_hash=hash and q.room_id=r.id and q.request_id=req_id limit 1;
   if found and receipt.payload=payload and receipt.outcome->>'left'='true' then return receipt.outcome||jsonb_build_object('duplicate',true); end if;
  end if;
  return jsonb_build_object('ok',false,'error','恢复凭据或玩家名不匹配，座位可能已释放');
 end if;
 m:=r.members->a; mid:=(m->>'id')::uuid;
 perform ml_private.throttle('member:'||mid,at,240);
 if op='resume' then m:=m||jsonb_build_object('epoch',(m->>'epoch')::bigint+1); else perform ml_private.need(jsonb_typeof(p_request->'epoch')='number' and p_request->'epoch'=m->'epoch','连接已被新页面接管，请停止重连'); end if;

 -- Only use this path after checking the member token, epoch and rate limit.
 if op='view' and before_r.id is not null then
  if m->>'offlineSince' is not null or at-(m->>'lastSeen')::bigint >= 10000 then
   r.members:=jsonb_set(r.members,array[a::text],m||jsonb_build_object('lastSeen',at,'offlineSince',null));
   update ml_private.rooms set members=r.members where id=r.id;
  end if;
  if p_request->'roomRevision'=to_jsonb(r.revision) and p_request->>'matchId'=r.match_id::text
     and p_request->'revision'=r.game->'revision' then
   r.game:=null;
   return jsonb_build_object('ok',true,'reuseGame',true,'snapshot',ml_private.room_view(r,a,at));
  end if;
  return jsonb_build_object('ok',true,'snapshot',ml_private.room_view(r,a,at));
 end if;
 if op='offline' then m:=m||jsonb_build_object('offlineSince',at); if r.status in ('lobby','finished') then m:=m||jsonb_build_object('ready',false); r.revision:=r.revision+1; end if;
 else m:=m||jsonb_build_object('lastSeen',at,'offlineSince',null); end if;
 r.members:=jsonb_set(r.members,array[a::text],m);
 if op in ('resume','view','heartbeat','offline') then perform ml_private.save_room(r); return jsonb_build_object('ok',true,'snapshot',ml_private.room_view(r,a,at)); end if;
 select * into receipt from ml_private.receipts q where q.room_id=r.id and q.member_id=mid and q.request_id=req_id;
 if found then
  perform ml_private.save_room(r); if receipt.payload<>payload then return jsonb_build_object('ok',false,'error','同一请求编号不能更换内容','snapshot',ml_private.room_view(r,a,at)); end if;
  return receipt.outcome||jsonb_build_object('duplicate',true,'snapshot',ml_private.room_view(r,a,at));
 end if;
 -- Subtransaction catches rejected commands while preserving elapsed clock work.
 before_r:=r;
 begin
  if op in ('ready','mode','start','leave') then perform ml_private.need(jsonb_typeof(p_request->'roomRevision')='number' and p_request->'roomRevision'=to_jsonb(r.revision),'房间状态已更新，请查看后重试'); end if;
  if op='game' then
   perform ml_private.need(r.status='playing' and p_request->>'matchId'=r.match_id::text,'对局身份已过期');
   command:=p_request->'intent'; perform ml_private.need(jsonb_typeof(command)='object' and command->>'type' in ('play','move','step','stop','end','choose','location','skill'),'操作意图无效');
   perform ml_private.need(not exists(select 1 from jsonb_object_keys(command) k where k not in ('type','card','targets','path','choice','accept','cell','cards','kind','direction','as','replacement','target','action','x','region','take','item','copy','option','guess','northGroup') and not(k='replacements' and ml_private.p3g_enabled(r.game))),'操作含不允许的字段');
   command:=command||jsonb_build_object('actor',a,'revision',p_request->'revision','id',r.match_id::text||':'||mid::text||':'||req_id);
   res:=ml_private.dispatch(r.game,command,at); perform ml_private.need((res->>'ok')::boolean,res->>'error'); r.game:=res->'state'; changed:=true;
   if r.game->>'phase'='over' then r.status:='finished'; r.members:=ml_private.clear_ready(r.members); insert into ml_private.archives values(r.match_id,r.id,r.game,at+86400000) on conflict do nothing; end if;
  elsif op='draft-pick' then
 perform ml_private.need(r.status='drafting' and p_request->>'matchId'=r.match_id::text,'选角对局身份已过期');
 command:=jsonb_build_object('type','pick','actor',a,'revision',p_request->'revision','offer',p_request->'offer','character',p_request->'character','id',ml_private.token_hash(r.match_id::text||':'||mid::text||':'||req_id));
 res:=ml_private.dispatch_draft(r.draft,command,at);perform ml_private.need(res->>'ok'='true',res->>'error');r.draft:=res->'state';r:=ml_private.stage3_complete_draft(r,at);changed:=true;
 elsif op='ready' then
   perform ml_private.need(r.status in ('lobby','finished'),'对局进行中不能修改准备'); perform ml_private.need(jsonb_typeof(p_request->'ready')='boolean','准备状态无效'); r.members:=jsonb_set(r.members,array[a::text,'ready'],p_request->'ready'); changed:=true;
  elsif op='mode' then
   perform ml_private.need(r.host=mid and r.status in ('lobby','finished'),'只有房主可在开局前选择模式'); perform ml_private.need(p_request->>'mode' in ('ffa','team'),'模式无效'); r.mode:=p_request->>'mode'; r.members:=ml_private.clear_ready(r.members); changed:=true;
  elsif op='start' then
   perform ml_private.need(r.host=mid and r.status in ('lobby','finished'),'只有房主可开始新局');
   perform ml_private.need((select count(*) from ml_private.arr(r.members) x where ml_private.online(x,at) and (x->>'ready')::boolean)=4,'需要四人在线且全部准备');
   r.match_id:=gen_random_uuid();r.game:=null;r.draft:=ml_private.stage4_create_draft(r.mode,jsonb_build_object('seed',0,'dice','[]'::jsonb,'bombs','[]'::jsonb,'reshuffles','[]'::jsonb,'sortedReshuffles',false,'secure',true),at);r.status:='drafting';r.members:=ml_private.clear_ready(r.members);changed:=true;
  elsif op='leave' then
   perform ml_private.need(r.status in ('lobby','finished'),'进行中不释放座位；关闭页面后仍按原时限推进'); r.members:=jsonb_set(ml_private.clear_ready(r.members),array[a::text],'null'); r.revision:=r.revision+1; r.updated_at:=at; r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r); reply:=jsonb_build_object('ok',true,'left',true); insert into ml_private.receipts values(r.id,mid,req_id,payload,reply,at); return reply;
  end if;
  if changed then r.revision:=r.revision+1; r.updated_at:=at; end if;
  outcome:=jsonb_build_object('ok',true,'appliedRevision',case when r.status='drafting' then r.draft->'revision' else r.game->'revision' end,'matchId',r.match_id);
 exception when others then r:=before_r; outcome:=jsonb_build_object('ok',false,'error',case when sqlstate='P0001' then sqlerrm else '操作未提交，服务暂不可用' end);
 end;
 perform ml_private.save_room(r); insert into ml_private.receipts values(r.id,mid,req_id,payload,outcome,at);
 return outcome||jsonb_build_object('snapshot',ml_private.room_view(r,a,at));
exception when others then return jsonb_build_object('ok',false,'error',case when sqlstate='P0001' then sqlerrm else '请求无效或服务暂不可用' end);
end $function$;
create or replace function public.ml_health() returns jsonb language sql security definer set search_path=pg_catalog as $$
with readiness as materialized (select coalesce((select
 value#>>'{manifest,status}'='playable' and value#>>'{p3,batchH}'='true' and value#>>'{p3,batchG}'='true' and value#>>'{p3,yinghaoImmune}'='true' and value#>>'{p3,yinghaoImmune}'='true' and value#>>'{p3,yinghaoImmune}'='true' and value#>>'{p3,yinghaoImmune}'='true' and value#>>'{p3,yinghaoImmune}'='true' and value#>>'{p3,potatoTeleport}'='true' and value#>>'{p3,yinghaoImmune}'='true' and value#>>'{p3,yinghaoImmune}'='true'
 and jsonb_array_length(value#>'{runtimeData,allCards}')=191
 and (select count(*)=76 from jsonb_object_keys(value#>'{runtimeData,cards}'))
 and jsonb_array_length(value#>'{runtimeData,characterIds}')=52 and value#>'{p3,characters}'='["character-013","character-025","character-046","character-047","character-020","character-029","character-053","character-014","character-016","character-024","character-038","character-007","character-017","character-018","character-019","character-032","character-036","character-051","character-052","character-009","character-012","character-021","character-022","character-028","character-033","character-042","character-049","character-001","character-011","character-015","character-030","character-034","character-035","character-039","character-041","character-050"]'::jsonb and value#>'{p3,characters}'='["character-013","character-025","character-046","character-047","character-020","character-029","character-053","character-014","character-016","character-024","character-038","character-007","character-017","character-018","character-019","character-032","character-036","character-051","character-052","character-009","character-012","character-021","character-022","character-028","character-033","character-042","character-049","character-001","character-011","character-015","character-030","character-034","character-035","character-039","character-041","character-050"]'::jsonb and value#>'{p3,characters}'='["character-013","character-025","character-046","character-047","character-020","character-029","character-053","character-014","character-016","character-024","character-038","character-007","character-017","character-018","character-019","character-032","character-036","character-051","character-052","character-009","character-012","character-021","character-022","character-028","character-033","character-042","character-049","character-001","character-011","character-015","character-030","character-034","character-035","character-039","character-041","character-050"]'::jsonb
 and value#>>'{characterTraits,character-004,faction}'='帝汶家族'
 and value#>>'{characterTraits,character-004,spawnRegion}'='操场'
 and value#>>'{environment,kind}'='classic-regions-v2'
 and value#>>'{environment,poisonRegionCount}'='11'
 and value#>'{environment,protectedRegions}'='["教学楼","操场","办公室"]'::jsonb
 and value#>>'{environment,caveEveryPersonalEnds}'='3'
 and value#>>'{environment,caveApLoss}'='2'
 and value#>>'{environment,caveDamage}'='1'
 and value#>'{locationPolicy,prohibitedCards,教学楼}'='["basic-009"]'::jsonb
 and value#>'{locationPolicy,prohibitedCards,秀松苑}'='["basic-010"]'::jsonb
 from ml_private.catalog where key='ruleset:web-v0.1.19'),false)
 and exists(select 1 from ml_private.catalog where key='stage4:foundation-v1' and jsonb_array_length(value->'allCards')=191)
 and exists(select 1 from ml_private.catalog where key='stage4:capabilities-v1' and jsonb_array_length(value)=76)
 and exists(select 1 from information_schema.columns where table_schema='ml_private' and table_name='rooms' and column_name='draft')
 and to_regprocedure('ml_private.stage4_actions(jsonb,integer)') is not null
 and to_regprocedure('ml_private.stage4_combat_task(jsonb,jsonb,double precision)') is not null
 and to_regprocedure('ml_private.stage4_movement_task(jsonb,jsonb,double precision)') is not null
 and to_regprocedure('ml_private.stage4_equipment_task(jsonb,jsonb,double precision)') is not null
 and to_regprocedure('ml_private.stage4_equipment_skill(jsonb,jsonb,double precision)') is not null
 and to_regprocedure('ml_private.stage4_create_draft(text,jsonb,double precision)') is not null
 and to_regprocedure('ml_private.stage3_complete_draft(ml_private.rooms,bigint)') is not null
 and to_regprocedure('ml_private.stage4_reserve_interrupt(jsonb,jsonb)') is not null
 and to_regprocedure('ml_private.stage4_cost_quote(jsonb,integer,text,jsonb,integer,bigint)') is not null and to_regprocedure('ml_private.p3g_initial(jsonb,double precision)') is not null
 and to_regprocedure('ml_private.p3g_initial_core(jsonb,double precision)') is not null
 and to_regprocedure('ml_private.p3g_dispatch(jsonb,jsonb,double precision)') is not null
 and to_regprocedure('ml_private.p3g_dispatch_core(jsonb,jsonb,double precision)') is not null
 and to_regprocedure('ml_private.p3g_int(jsonb,integer)') is not null
 and to_regprocedure('ml_private.p3g_dual_task(jsonb,jsonb,double precision)') is not null
 and to_regprocedure('ml_private.p3g_equipment_valid(jsonb)') is not null
 and to_regprocedure('ml_private.p3g_public_state(jsonb,integer)') is not null and to_regprocedure('ml_private.p3h_initial_state()') is not null
 and to_regprocedure('ml_private.p3h_birth_begin(jsonb,double precision)') is not null
 and to_regprocedure('ml_private.p3h_birth_choose(jsonb,jsonb,double precision,boolean)') is not null
 and to_regprocedure('ml_private.p3h_cooperate_begin(jsonb,integer,integer,jsonb)') is not null
 and to_regprocedure('ml_private.p3h_ren_begin(jsonb,integer,integer)') is not null
 and to_regprocedure('ml_private.p3h_small(jsonb,integer)') is not null
 and to_regprocedure('ml_private.p3h_gear_cards(jsonb,integer)') is not null
 and to_regprocedure('ml_private.p3h_gear_public(jsonb)') is not null as ready)
select jsonb_build_object('ok',true,'schemaVersion',2,'engineRevision',30,'ruleVersion','web-v0.1.19',
 'legacyRuleVersions',jsonb_build_array('web-v0.1.1','web-v0.1.2','web-v0.1.3','web-v0.1.4','web-v0.1.5','web-v0.1.6','web-v0.1.7'),
 'feedbackRulesReady',ready,'versionedDataReady',(select count(*)=19 from ml_private.catalog where key in ('ruleset:web-v0.1.1','ruleset:web-v0.1.2','ruleset:web-v0.1.3','ruleset:web-v0.1.4','ruleset:web-v0.1.5','ruleset:web-v0.1.6','ruleset:web-v0.1.7','ruleset:web-v0.1.8','ruleset:web-v0.1.9','ruleset:web-v0.1.10','ruleset:web-v0.1.11','ruleset:web-v0.1.12','ruleset:web-v0.1.13','ruleset:web-v0.1.14','ruleset:web-v0.1.15','ruleset:web-v0.1.16','ruleset:web-v0.1.17','ruleset:web-v0.1.18','ruleset:web-v0.1.19')),
 'locationDataReady',ready,'locationRulesReady',ready,'waterRulesReady',ready,'environmentRulesReady',ready,'classicPlayable',ready,'classicPatchReady',ready,
 'draftReady',ready,'characterSkillsReady',ready,'stage3Ready',ready,'stage4Ready',ready,'cardDefinitions',76,'cardInstances',191,'classicRuleVersion','web-v0.1.19','potatoRulesReady',ready,'batchCReady',ready,'batchDReady',ready,'batchEReady',ready,'yinghaoRulesReady',ready,'p3CharactersReady',ready,'characterDefinitions',52,'batchFReady',ready,'batchGReady',ready,'batchHReady',ready,'engine','postgresql') from readiness $$;
commit;
