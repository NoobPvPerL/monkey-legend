-- 029 room_v1 plus the revision 30 overlay fast path, guarded for v19/v20.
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
 -- Match the v19/v20 dispatch tick without bypassing its monotonic clock.
 -- Only use the shortcut for an intact playing room: refresh_room also
 -- repairs host/empty markers besides advancing the authoritative clock.
 if r.status='playing' and r.game->>'version' in ('web-v0.1.19','web-v0.1.20')
    and at>=(r.game->>'time')::double precision
    and r.empty_since is null and r.host is not null
    and exists(select 1 from ml_private.arr(r.members) x where x->>'id'=r.host::text)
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

-- The 029 watcher replaces players and actions after obtaining a seat-0 view.
-- Keep the original choice/event projection and public state from 016/031,
-- but do not build discarded player or action tables for the watcher.
-- This is a pure projection: public.ml_watch still owns auth, tick and locks.
create or replace function ml_private.watch_view(r ml_private.rooms,w ml_private.spectators,at bigint)
returns jsonb language plpgsql stable set search_path=pg_catalog,ml_private as $$
declare s jsonb:=r.game; v jsonb; g jsonb; players jsonb; safe jsonb; c jsonb; events jsonb;
begin
 if s->>'version' in ('web-v0.1.19','web-v0.1.20') then
  r.game:=null;
  v:=ml_private.room_view(r,0,at);
  -- 016 public_view_before_stage3(s,0), without players/actions: both
  -- are overwritten below even when seat zero is active or choosing.
  c:=s->'choice';
  if c<>'null'::jsonb then
   c:=jsonb_strip_nulls(jsonb_build_object('id',c->'id','kind',c->'kind','actor',c->'actor',
    'deadline',c->'deadline','source',c->'source'))||
    case when (c->>'actor')::int=0 then (s->'choice')-'paused'-'id'-'kind'-'actor'-'deadline'-'source' else '{}'::jsonb end;
  end if;
  select coalesce(jsonb_agg((e-'data')||case when e->>'type'='dice' then jsonb_build_object('roll',e->'data')
   else '{}'::jsonb end),'[]') into events from ml_private.arr(s->'events') e;
  g:=s-'players'-'deck'-'random'-'queue'-'seen'-'time'-'cursor'-'choiceSerial'-'eventSerial'-'batch'-'reshuffleCount';
  g:=g||jsonb_build_object('deckCount',jsonb_array_length(s->'deck'),'choice',c,'events',events);
  select jsonb_object_agg(key,value) into safe from jsonb_each(s->'stage3')
   where key in ('turn','equipment','basicUsed','breadBlocked','breadReadyAt','jjFree','jjExposed','horseLocks','combos');
  g:=(g-'cardStack'-'stage3')||jsonb_build_object('stage3',safe,'stage4',ml_private.stage4_public_state(s));
  if ml_private.p3e_enabled(s) then g:=jsonb_set(g,'{stage3,e}',jsonb_build_object('escapeUsed',s#>'{stage3,e,escapeUsed}'));end if;
  if ml_private.p3d_enabled(s) then g:=jsonb_set(g,'{stage3,d}',s#>'{stage3,d}');end if;
  if ml_private.p3c_enabled(s) then g:=jsonb_set(g,'{stage3,c}',s#>'{stage3,c}');end if;
  if ml_private.p3f_enabled(s) then
   g:=jsonb_set(g,'{stage3,f}',jsonb_build_object('firstDeath',s#>'{stage3,f,firstDeath}','wounds',s#>'{stage3,f,wounds}',
    'unlimitedCeil',s#>'{stage3,f,unlimitedCeil}','home',s#>'{stage3,f,home}','executeUsed',s#>'{stage3,f,executeUsed}'));
  end if;
  if ml_private.p3g_enabled(s) then
   g:=g-'exercise';
   if ml_private.p3h_enabled(s) then
    g:=jsonb_set(g,'{stage3,h}',jsonb_build_object('frozenBy',s#>'{stage3,h,frozenBy}',
     'freezeReadyAt',s#>'{stage3,h,freezeReadyAt}','circles',s#>'{stage3,h,circles}',
     'circleUsed',s#>'{stage3,h,circleUsed}','ren',ml_private.p3h_ren_public(s),
     'cooperation',ml_private.p3h_cooperate_public(s))||
     case when s#>'{stage3,h}' ? 'birth' then jsonb_build_object('birth',s#>'{stage3,h,birth}') else '{}'::jsonb end);
   end if;
  end if;
 else
  v:=ml_private.room_view(r,0,at);
  g:=v->'game';
 end if;
 if s is not null then
  if ml_private.p3g_enabled(s) then g:=jsonb_set(g,'{stage3,g}',ml_private.p3g_public_state(s,-1));end if;
  select jsonb_agg((p-'hand')||jsonb_build_object('handCount',jsonb_array_length(p->'hand'),'hand',p->'hand')) into players from ml_private.arr(s->'players') p;
  g:=g||jsonb_build_object('players',players,'actions',jsonb_build_object('targets','{}'::jsonb,'steps','[]'::jsonb));
  if g->'choice'<>'null'::jsonb then g:=jsonb_set(g,'{choice}',(g->'choice')-'cards'-'cells'-'count'); end if;
  v:=jsonb_set(v,'{game}',g);
 end if;
 if r.status='drafting' then v:=jsonb_set(v,'{draft}',ml_private.draft_view(r.draft,null));end if;
 return v||jsonb_build_object('role','spectator','seat',null,'memberId',w.id,'epoch',w.epoch,'spectators',ml_private.watch_list(r.id,at));
end $$;

-- Frozen 006 watcher. Only an intact, pre-deadline view with no room
-- changes can omit the final room tick/write. Preserve presence and locks.
create or replace function public.ml_watch(p_request jsonb) returns jsonb language plpgsql security definer
set search_path=pg_catalog,ml_private as $$
declare at bigint:=ml_private.now_ms(); op text:=p_request->>'op'; pname text:=btrim(p_request->>'name'); lname text:=lower(pname); hash text; req text:=p_request->>'requestId'; r ml_private.rooms; w ml_private.spectators; prior ml_private.watch_intakes; m jsonb; begin
 perform ml_private.need(jsonb_typeof(p_request)='object' and octet_length(p_request::text)<=16384,'观战请求无效或过大');
 perform ml_private.need(not exists(select 1 from jsonb_object_keys(p_request) k where k not in ('op','name','token','requestId','code','roomId','epoch')),'观战请求含不允许的字段');
 perform ml_private.need(op in ('join','resume','view','offline','leave'),'未知观战操作');
 perform ml_private.need(jsonb_typeof(p_request->'name')='string' and length(pname) between 1 and 24 and pname !~ '[[:cntrl:]]' and jsonb_typeof(p_request->'token')='string' and p_request->>'token' ~ '^[a-f0-9]{64}$','观战身份字段无效'); hash:=ml_private.token_hash(p_request->>'token');
 if op='join' then
  perform ml_private.need(jsonb_typeof(p_request->'code')='string' and p_request->>'code' ~ '^\d{4}$' and req ~ '^[A-Za-z0-9_-]{1,100}$','房间码或请求编号无效');
  perform pg_advisory_xact_lock(('x'||substr(hash,1,16))::bit(64)::bigint);
  select * into prior from ml_private.watch_intakes where token_hash=hash and request_id=req;
  if found then
   perform ml_private.need(prior.payload=p_request-'token','同一请求编号不能更换内容');
   select room.* into r from ml_private.rooms room join ml_private.spectators viewer on viewer.room_id=room.id where viewer.id=prior.spectator_id for update of room;
   select * into w from ml_private.spectators where id=prior.spectator_id;
   perform ml_private.need(not ml_private.watch_expired(w,at),'观战凭据已失效');
  else
   select * into r from ml_private.rooms where code=p_request->>'code' and status<>'closed' for update;
   perform ml_private.need(found,'房间不存在或已关闭'); r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r); perform ml_private.need(r.status<>'closed','房间已关闭');
   update ml_private.spectators viewer set active=false where viewer.room_id=r.id and viewer.active and ml_private.watch_expired(viewer,at);
   perform ml_private.need(not exists(select 1 from ml_private.arr(r.members) member where member->>'key'=lname),'玩家或观众中已有同名，请更换名字');
   perform ml_private.need(not exists(select 1 from ml_private.spectators viewer where viewer.room_id=r.id and viewer.active and viewer.keyname=lname),'玩家或观众中已有同名，请更换名字');
   perform ml_private.need((select count(*) from ml_private.spectators where room_id=r.id and active)<32,'观众席已满（32人）');
   perform ml_private.throttle('watch-room:'||r.id,at,120); perform ml_private.throttle('watch-global',at,480);
   insert into ml_private.spectators(room_id,name,keyname,token_hash,last_seen,created_at) values(r.id,pname,lname,hash,at,at) returning * into w;
   insert into ml_private.watch_intakes values(hash,req,p_request-'token',w.id);
  end if;
 else
  select * into r from ml_private.rooms where id=(p_request->>'roomId')::uuid for update; perform ml_private.need(found,'房间不存在或已关闭');
  select * into w from ml_private.spectators viewer where viewer.room_id=r.id and viewer.token_hash=hash and viewer.keyname=lname;
  perform ml_private.need(found,'观战凭据或玩家名不匹配');
  if op='leave' then
   perform ml_private.need(r.status<>'closed','房间已关闭，观战凭据已失效');
   perform ml_private.need(req ~ '^[A-Za-z0-9_-]{1,100}$' and p_request->'epoch'=to_jsonb(w.epoch),'连接已被新页面接管');
   update ml_private.spectators set active=false where id=w.id; return jsonb_build_object('ok',true,'left',true);
  end if;
  perform ml_private.need(not ml_private.watch_expired(w,at),'观战凭据已失效');
  if op='resume' then w.epoch:=w.epoch+1; else perform ml_private.need(p_request->'epoch'=to_jsonb(w.epoch),'连接已被新页面接管，请停止重连'); end if;
 end if;
 if (op='view' and r.status='playing' and r.game->>'version' in ('web-v0.1.19','web-v0.1.20')
    and at>=(r.game->>'time')::double precision
    and r.empty_since is null and r.host is not null
    and exists(select 1 from ml_private.arr(r.members) x where x->>'id'=r.host::text)
    and r.game->>'phase'<>'over' and at < coalesce(
      (r.game#>>'{choice,deadline}')::double precision,
      (r.game#>>'{clock,since}')::double precision+(r.game#>>'{clock,remaining}')::double precision)) is not true then
  r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r);
 end if;
 perform ml_private.need(r.status<>'closed','房间已关闭，观战凭据已失效');
 perform ml_private.throttle('watcher:'||w.id,at,240);
 if op='offline' then w.offline_since:=at; else w.last_seen:=at; w.offline_since:=null; end if;
 update ml_private.spectators set epoch=w.epoch,last_seen=w.last_seen,offline_since=w.offline_since where id=w.id;
 return jsonb_build_object('ok',true,'snapshot',ml_private.watch_view(r,w,at));
exception when others then return jsonb_build_object('ok',false,'error',case when sqlstate='P0001' then sqlerrm else '观战请求无效或服务暂不可用' end);
end $$;
