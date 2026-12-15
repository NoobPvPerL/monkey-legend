begin read only;
do $$
declare n integer; d jsonb;
begin
 if (public.ml_health() @> '{"ok":true,"engineRevision":40,"ruleVersion":"web-v0.1.29"}'::jsonb) is not true
  or to_regprocedure('ml_private.friends_ffa_room_v1(jsonb)') is null
  or to_regprocedure('ml_p4g0.stage4_create_draft(text,jsonb,double precision,integer)') is null
  or position('ml_private.friends_ffa_room_v1' in pg_get_functiondef('public.ml_room(jsonb)'::regprocedure))=0
  or position('ml_private.friends_ffa_snapshot' in pg_get_functiondef('public.ml_watch(jsonb)'::regprocedure))=0
 then raise exception 'Friends small FFA not installed'; end if;
 foreach n in array array[2,3] loop
  d:=ml_p4g0.stage4_create_draft('ffa','{"seed":43,"dice":[],"bombs":[],"reshuffles":[],"sortedReshuffles":false}',0,n);
  if jsonb_array_length(d->'order')<>n or jsonb_array_length(d->'selected')<>n
   or jsonb_array_length(d#>'{offer,candidates}')<>3 or d->>'catalogVersion'<>'web-v0.1.25'
  then raise exception 'Friends small FFA draft verification failed for %', n; end if;
 end loop;
end $$;
commit;
