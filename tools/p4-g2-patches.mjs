export const requiredG2=['g2_initialize(jsonb)','g2_births(jsonb)','g2_begin_opportunity(jsonb,integer)',
 'g2_valid(jsonb)','g2_death_tasks(jsonb,integer)','g2_recipients(jsonb,jsonb,jsonb,jsonb)','g2_choose(jsonb,jsonb,jsonb,double precision,boolean)','g2_xi_task(jsonb,jsonb,double precision)','g2_block(jsonb,integer,numeric)','g2_strong_hurt(jsonb,integer,jsonb)','g2_projection(jsonb)'];
export function patchG2(name,s,r){
 if(name==='create_game'){
  s=r(s,"s:=ml_p4g2.g1_initialize(ml_p4g2.p4a_initialize(s,setup->'courses'));",
   "s:=ml_p4g2.g2_initialize(ml_p4g2.g1_initialize(ml_p4g2.p4a_initialize(s,setup->'courses')));");
 }
 if(['create_game','g1_choose','p3h_birth_choose'].includes(name)){
  const m=s.match(/for ([ia]) in 0\.\.3 loop s:=ml_p4g2\.draw\(s,[ia],4\); *end loop;/ig);
  if(m?.length!==1)throw Error('Missing birth→deal anchor: '+name);
  s=r(s,m[0],'s:=ml_p4g2.g2_births(s); '+m[0]);
 }
 if(name==='pump')s=r(s,"if t#>>'{data,resuming}' is distinct from 'true' then",`if t#>>'{data,resuming}' is distinct from 'true' then
  if not ml_p4g2.stage3_alive(s,a) then s:=ml_p4g2.next_turn(s,at,true);continue;end if;
  s:=ml_p4g2.g2_begin_opportunity(s,a);
  if s->>'_g2Skip'='true' then
   s:=ml_p4g2.next_turn(ml_p4g2.emit(s-'_g2Skip','turn-skip',ml_p4g2.name(s,a)||' 封印时间：跳过整个个人回合'),at,true);
   continue;
  end if;
  s:=s-'_g2Skip';`);
 if(name==='next_turn'){
  s=r(s,'(s jsonb,at double precision)','(s jsonb,at double precision,skipped boolean default false)');
  s=r(s,' a integer; begin',' a integer; begin\n if not skipped then');
  s=r(s,"s:=ml_p4g2.stage3_turn_end(s,(s->>'active')::int);",
   "s:=ml_p4g2.g2_end_opportunity(ml_p4g2.stage3_turn_end(s,(s->>'active')::int),(s->>'active')::int);");
  s=r(s,' s:=ml_p4g2.p3h_return_extra(s);',' end if;\n s:=ml_p4g2.pause(s,at);s:=ml_p4g2.p3h_return_extra(s);');
 }
 if(name==='p3f_damage_frame'){
  s=r(s," while idx<jsonb_array_length(d->'hits') loop",` if d ? 'strongPending' then
  s:=ml_p4g2.g2_strong_hurt(s,(d#>>'{strongPending,target}')::int,d#>'{strongPending,source}');
  d:=d-'strongPending';
 end if;
 while idx<jsonb_array_length(d->'hits') loop`);
  s=r(s,"blocked:=case when h->>'trueDamage'='true' then 0 else least((p->>'shield')::numeric,(h->>'amount')::numeric) end;remaining:=(h->>'amount')::numeric-blocked;s:=jsonb_set(s,array['players',a::text,'shield'],to_jsonb((p->>'shield')::numeric-blocked));",`blocked:=0;
   if h->>'trueDamage' is distinct from 'true' then
    s:=ml_p4g2.g2_block(s,a,(h->>'amount')::numeric); blocked:=(s->>'_g2Blocked')::numeric; s:=s-'_g2Blocked';
   end if;
   remaining:=(h->>'amount')::numeric-blocked;`);
  s=r(s,"end if;s:=ml_p4g2.p4b_lifesteal(s,h,loss);idx:=idx+1;if (s#>>array['players',a::text,'hp'])::numeric=0 then",`end if;s:=ml_p4g2.p4b_lifesteal(s,h,loss);idx:=idx+1;
   if loss>0 and p->>'character'='god-005' then
    if (p->>'hp')::numeric>0 then s:=ml_p4g2.g2_strong_hurt(s,a,h->'g2Source');
    else d:=d||jsonb_build_object('strongPending',jsonb_strip_nulls(jsonb_build_object('target',a,'source',h->'g2Source')));end if;
   end if;
   if (s#>>array['players',a::text,'hp'])::numeric=0 then`);
  s=r(s,"s:=s-'_cRescueStarted';end if;","s:=s-'_cRescueStarted';d:=d-'strongPending';end if;");
 }
 if(name==='classic_environment')s=r(s,"-(p->>'shield')::numeric","-ml_p4g2.g2_shield(s,a)");
 if(name==='p4c_task')s=s.replaceAll("-(p->>'shield')::numeric","-ml_p4g2.g2_shield(s,a)");
 if(name==='p3h_active_allowed')s=r(s,'select ml_p4g2.p3h_active_blocker(s,a) is null','select ml_p4g2.p3h_active_blocker(s,a) is null and not ml_p4g2.g2_silenced(s,a)');
 if(name==='p4d_bath')s=r(s,"s:=jsonb_set(s,array['p4','g1','banned',a::text],'[]');","s:=ml_p4g2.g2_bath(jsonb_set(s,array['p4','g1','banned',a::text],'[]'),a);");
 if(name==='g1_fall'){
  s=r(s,"s:=ml_p4g2.g0_before_death(s,a);","s:=ml_p4g2.g0_before_death(s,a);");
  s=r(s,"and not v ? tag","and not v ? tag and not ml_p4g2.g2_protected(s,b,a)");
 }
 if(name==='validate')s=r(s,"'G1神角色状态无效');","'G1神角色状态无效');perform ml_p4g2.need(ml_p4g2.g2_valid(s),'G2对局字段无效');");
 if(name==='g0_before_death')s=r(s,"shot:=jsonb_build_object('id',id,","shot:=jsonb_build_object('fallShield',s#>array['p4','g2','fallShield',a::text],'id',id,");
 if(name==='p3f_complete_damage'){
  s=r(s,"homes jsonb;begin","homes jsonb;recent jsonb:='[]';death_jobs jsonb:='[]';begin");
  s=r(s,"s:=ml_p4g2.g1_fall(s,a);","s:=ml_p4g2.g2_dying(s,a);");
  s=r(s,"s:=ml_p4g2.exercise_discard(s,p->'hand');","recent:=recent||to_jsonb(a);s:=ml_p4g2.g2_death_cleanup(ml_p4g2.exercise_discard(s,p->'hand'),a);");
  s=r(s," return s||jsonb_build_object('_triggers',triggers||",` for a in select value::int from jsonb_array_elements_text(s->'order') loop
   if recent @> jsonb_build_array(a) then s:=ml_p4g2.g2_death_tasks(s,a);death_jobs:=death_jobs||(s->'_g2DeathTasks');s:=s-'_g2DeathTasks';end if;
  end loop;
  return s||jsonb_build_object('_triggers',death_jobs||triggers||`);
 }
 if(name==='end_turn')s=r(s,"(s->'queue')||ml_p4g2.p3e_end_tasks(s)","(s->'queue')||ml_p4g2.g2_end_tasks(s,a)||ml_p4g2.p3e_end_tasks(s)");
 if(name==='select_choice')s=r(s,'if ml_p4g2.p3h_active_choice(kind) and',"if (ml_p4g2.p3h_active_choice(kind) or kind in ('course-refresh','g2-echo')) and");
 if(name==='choose')s=r(s,"if c->>'kind' in ('god-birth','god-reclaim')",`
  if c->>'kind' in ('g2-echo','g2-echo-move','g2-xi-return') then return ml_p4g2.g2_choose(s,c,cmd,at,timeout);end if;
  if c->>'kind' in ('god-birth','god-reclaim')`);
 if(name==='p3h_choice_label')s=r(s,"case kind when 'god-birth'","case kind when 'g2-echo' then '你说' when 'g2-echo-move' then '你说：选择两步路线' when 'g2-xi-return' then '曦：选择回到出生格的对手' when 'god-birth'");
 if(name==='playtest_role_choice')s=r(s,"in ('god-birth','god-reclaim'","in ('g2-echo','g2-echo-move','g2-xi-return','god-birth','god-reclaim'");
 if(name==='p3g_dispatch_core'){
  s=r(s,"'revival-quote','imagine'","'revival-quote','imagine','g2-seal','g2-guard','g2-xi-contest'");
  s=r(s,"elsif typ='skill' and cmd->>'kind'='imagine'","elsif typ='skill' and cmd->>'kind' in ('g2-seal','g2-guard','g2-xi-contest') then s:=ml_p4g2.g2_skill(s,cmd);elsif typ='skill' and cmd->>'kind'='imagine'");
 }
 if(name==='stage3_handle_task')s=r(s,"if t->>'action'='g1-start'",`
 if t->>'action'='g2-strong-fall' then return ml_p4g2.g2_strong_fall(s,t);end if;
 if t->>'action'='g2-silence-fall' then return ml_p4g2.g2_silence_fall(s,t);end if;
 if t->>'action'='g2-freezer-apply' then return ml_p4g2.g2_freezer_apply(s,t);end if;
 if t->>'action' in ('g2-echo','g2-echo-step') then return ml_p4g2.g2_recipient_task(s,t,at);end if;
 if t->>'action' in ('g2-xi-contest','g2-xi-melancholy','g2-xi-return','g2-xi-relocate') then return ml_p4g2.g2_xi_task(s,t,at);end if;
 if t->>'action'='g1-start'`);
 if(name==='stage3_begin_card')s=r(s,"if g1_power is not null then pending:=pending||",`
 pending:=pending||jsonb_build_object('g2',jsonb_build_object('source',
  jsonb_build_object('identity','card:'||definition,'root','card:'||(pending->>'serial'),'source',a,'active',false),'checked',false)
  ||case when response_to is not null and definition in ('basic-002','basic-028') then jsonb_build_object('responseTarget',parent->'actor') else '{}'::jsonb end);
 if g1_power is not null then pending:=pending||`);
 if(name==='p3g_dual_task'){
  s=r(s,"s:=ml_p4g2.g1_close(s,firstn);","s:=ml_p4g2.g2_card_close(ml_p4g2.g1_close(s,firstn),firstn,true);");
  s=r(s,"c:=jsonb_set(c,'{g,copy}','2');","c:=jsonb_set(c,'{g,copy}','2');c:=jsonb_set(c,'{g2,source}',firstn#>'{g2,source}');");
 }
 if(name==='stage3_handle_task_before_stage4'){
  s=r(s,"s:=s-'_cStarted';pending:=s#>'{cardStack,stack,-1}';",`s:=ml_p4g2.g2_card_scan(s-'_cStarted',t);
  if s->>'_g2CardQueued'='true' then return s-'_g2CardQueued';end if;
  s:=ml_p4g2.g2_recheck_card(s-'_g2CardQueued');pending:=s#>'{cardStack,stack,-1}';`);
  s=r(s,"s:=ml_p4g2.g1_close(s,closed);","s:=ml_p4g2.g2_card_close(ml_p4g2.g1_close(s,closed),closed);");
 }
 if(name==='stage4_counter_task'){
  s=r(s,"if c->>'countered'<>'true' and not c->'cancelled' @> jsonb_build_array(parent->'actor') and ml_p4g2.stage3_card_allowed",`s:=ml_p4g2.g2_card_scan(s,t);
  if s->>'_g2CardQueued'='true' then return (s-'_g2CardQueued')||jsonb_build_object('_stage4Handled',true);end if;
  s:=s-'_g2CardQueued';c:=s#>'{cardStack,stack,-1}';
  if c->>'countered'<>'true' and (not c->'cancelled' @> jsonb_build_array(parent->'actor') or coalesce(c#>'{g2,denied}','[]') @> jsonb_build_array(parent->'actor')) and ml_p4g2.stage3_card_allowed`);
  s=r(s,"if c->>'definition'='basic-028' then","if c->>'definition'='basic-028' and not coalesce(c#>'{g2,denied}','[]') @> jsonb_build_array(parent->'actor') then");
 }
 if(name==='stage4_interrupt_task')s=r(s,"s:=ml_p4g2.g1_close(s,closed);","s:=ml_p4g2.g2_card_close(ml_p4g2.g1_close(s,closed),closed);");
 if(name==='p4d_card_hits')s=r(s,"h||jsonb_build_object('cardSerial'",`h||case when not h ? 'g2Source' and c#>'{g2,source}' is not null and h->'source'=c->'actor' then jsonb_build_object('g2Source',c#>'{g2,source}') else '{}'::jsonb end||jsonb_build_object('cardSerial'`);
 if(name==='stage4_prepare_hit')s=r(s,"if not ml_p4g2.p4d_damage_allowed(s,h) then","if not ml_p4g2.p4d_damage_allowed(s,h) or h ? 'g2Source' and not ml_p4g2.g2_allowed(s,a,h->'g2Source') then");
 if(name==='public_view'){
  s=r(s,"ml_p4g2.stage4_actions(s,viewer)||ml_p4g2.g1_actions(s,viewer)","ml_p4g2.stage4_actions(s,viewer)||ml_p4g2.g1_actions(s,viewer)||ml_p4g2.g2_actions(s,viewer)");
  s=r(s,"v:=v||jsonb_build_object('g1',","if s#>>'{choice,kind}' in ('g2-echo','g2-echo-move','g2-xi-return') and viewer<>(s#>>'{choice,actor}')::int then v:=jsonb_set(v,'{choice}',(v->'choice')-array['source','data','options','targets']);end if;v:=v||jsonb_build_object('g2',ml_p4g2.g2_projection(s),'g1',");
 }
 if(name==='watch_view')s=r(s,"'west-carry','god-birth','god-reclaim'","'west-carry','god-birth','god-reclaim','g2-echo','g2-echo-move','g2-xi-return'");

 if(name==='public_view_before_stage3')s=r(s,"(p-'hand'-'godState'-'godBirth')","ml_p4g2.g2_player(s,p-'hand'-'godState'-'godBirth')");
 if(name==='watch_view')s=r(s,"(p-'hand'-'godState'-'godBirth')","ml_p4g2.g2_player(r.game,p-'hand'-'godState'-'godBirth')");
 if(name==='stage3_handle_task'){
  s=r(s,"to_jsonb((s#>>array['players',target::text,'ap'])::int-paid)","to_jsonb((s#>>array['players',target::text,'ap'])::int-case when ml_p4g2.g2_protected(s,target,(c->>'actor')::int) then 0 else paid end)");
  for(const id of ['basic-018','basic-019','basic-022']) s=r(s,"elsif definition='"+id+"' then","elsif definition='"+id+"' then if ml_p4g2.g2_protected(s,target,(c->>'actor')::int) then continue;end if;");
  s=r(s,"elsif definition in ('basic-029','basic-030','basic-035','basic-036') then","elsif definition in ('basic-029','basic-030','basic-035','basic-036') then if ml_p4g2.g2_protected(s,target,(c->>'actor')::int) then continue;end if;");
 }
 if(name==='stage3_handle_task_before_stage4'){
  s=r(s,'paid integer;','paid integer;absorbed integer;');
  s=r(s,"if d ? 'power' then paid:=least((s#>>array['players',target::text,'ap'])::int,(d->>'power')::int);",
   "if d ? 'power' then absorbed:=least((s#>>array['players',target::text,'ap'])::int,(d->>'power')::int);paid:=case when ml_p4g2.g2_protected(s,target,a) then 0 else absorbed end;");
  s=r(s,"if paid<(d->>'power')::int then hits:=hits||jsonb_build_array(jsonb_build_object('target',target,'amount',(d->>'power')::int-paid",
   "if absorbed<(d->>'power')::int then hits:=hits||jsonb_build_array(jsonb_build_object('target',target,'amount',(d->>'power')::int-absorbed");
  s=r(s,"else s:=jsonb_set(s,array['players',target::text,'ap'],'0');","elsif not ml_p4g2.g2_protected(s,target,a) then s:=jsonb_set(s,array['players',target::text,'ap'],'0');");
  s=r(s,"'source',target,'category','response'));else amount:=least(2,amount);","'source',target,'category','response','g2Source',pending#>array['g2Elbows',target::text]));elsif not ml_p4g2.g2_protected(s,a,target) then amount:=least(2,amount);");
  s=r(s,"if pending->'cancelled' @> jsonb_build_array(a) or not ml_p4g2.stage3_card_allowed",
   "if pending->'cancelled' @> jsonb_build_array(a) or not ml_p4g2.stage3_card_allowed");
 }
 if(name==='stage4_equipment_task')s=r(s,"if target is not null then\n   if c#>>'{stage4,take}'","if target is not null and not ml_p4g2.g2_protected(s,target,a) then\n   if c#>>'{stage4,take}'");
 if(name==='p3g_equipment_task')s=r(s,"if target is not null and s#>array['stage3','equipment',target::text]","if target is not null and not ml_p4g2.g2_protected(s,target,a) and s#>array['stage3','equipment',target::text]");
 if(name==='p3f_damage_frame')s=r(s,"and src is not null and s#>>array['players',src::text,'character']='character-017'","and src is not null and not ml_p4g2.g2_protected(s,a,src) and s#>>array['players',src::text,'character']='character-017'");
 if(name==='p3g_after_damage')s=r(s,"if ml_p4g2.stage4_gear_permitted(s,a,target,gear) then s:=jsonb_set(s,array['stage4','tongPending'","if not ml_p4g2.g2_protected(s,target,a) and ml_p4g2.stage4_gear_permitted(s,a,target,gear) then s:=jsonb_set(s,array['stage4','tongPending'");
 if(name==='stage3_skill_before_stage4'){
  s=s.replaceAll("if not ml_p4g2.stage3_card_allowed(s,target,'basic-054',effect)", "if ml_p4g2.g2_protected(s,target,a) or not ml_p4g2.stage3_card_allowed(s,target,'basic-054',effect)");
 }
 if(name==='stage3_relocate')s=r(s,"e_root:=coalesce(s#>>'{_eCause,root}',ml_p4g2.p3e_root(s));",
  "e_root:=coalesce(s#>>'{_eCause,root}',ml_p4g2.p3e_root(s));if not voluntary and not h_placement and s ? '_eCause' and ml_p4g2.g2_protected(s,a,e_source,coalesce(s#>>'{_eCause,course}','false')='true') then return (s-'_eCause'-'_fPlacement')||jsonb_build_object('_relocationTasks',tasks);end if;");
 if(name==='p3g_close_card'){
  s=r(s,"if c->>'countered'<>'true' and not c->'cancelled' @> jsonb_build_array(parent->'actor') then",
   "if c->>'countered'<>'true' and (not c->'cancelled' @> jsonb_build_array(parent->'actor') or c->>'definition' in ('basic-002','basic-028') and coalesce(c#>'{g2,denied}','[]') @> jsonb_build_array(parent->'actor')) then");
  s=r(s,"if c->>'definition'='basic-002' then cards:=jsonb_set(cards,array[idx,'elbows'],(parent->'elbows')||jsonb_build_array(actor));end if;",
   "if c->>'definition'='basic-002' and not c->'cancelled' @> jsonb_build_array(parent->'actor') then cards:=jsonb_set(cards,array[idx,'elbows'],(parent->'elbows')||jsonb_build_array(actor));cards:=jsonb_set(cards,array[idx,'g2Elbows'],coalesce(parent->'g2Elbows','{}')||jsonb_build_object(actor::text,c#>'{g2,source}'));end if;");
 }
 if(name==='finish')s=r(s,"begin","begin\n if s#>>'{choice,kind}'='g2-xi-return' or exists(select 1 from ml_p4g2.arr(s->'queue') v where v->>'action' in ('g2-strong-fall','g2-silence-fall','g2-xi-return','g2-xi-relocate')) then return s;end if;");
 if(name==='stage3_handle_task')s=r(s,"if t->>'action'='g2-strong-fall'", `
 if t->>'action' in ('g2-clear-recipients','g2-cooperate-offer','g2-freeze-legacy','g2-mayi-heal','g2-clan-grant','g2-legacy-skill-hit') then
  return ml_p4g2.g2_legacy_task(s,t,at);
 end if;
 if t->>'action'='g2-strong-fall'`);
 if(name==='p3h_freeze'){s=r(s,"s:=jsonb_set(s,array['stage3','h','frozenBy',target::text],to_jsonb(a));",
  "s:=ml_p4g2.g2_active_jobs(s,a,'freeze',jsonb_build_array(target),jsonb_build_array(ml_p4g2.stage3_task('g2-freeze-legacy',jsonb_build_object('actor',a,'target',target))));");
  s=r(s,"return ml_p4g2.emit(s,'skill','S'||(a+1)||' 冰封之力支付2AP，S'||(target+1)||'下次个人回合跳过自由行动');","return s;");
 }
 if(name==='stage3_close_card_before_stage4'){
  s=r(s,"if pending->>'countered'<>'true' and not pending->'cancelled' @> jsonb_build_array(parent->'actor') then",
    "if pending->>'countered'<>'true' and (not pending->'cancelled' @> jsonb_build_array(parent->'actor') or pending->>'definition' in ('basic-002','basic-028') and coalesce(pending#>'{g2,denied}','[]') @> jsonb_build_array(parent->'actor')) then");
  s=r(s,"if pending->>'definition'='basic-002' then parent:=jsonb_set(parent,'{elbows}',(parent->'elbows')||jsonb_build_array(a));end if;",
    "if pending->>'definition'='basic-002' and not pending->'cancelled' @> jsonb_build_array(parent->'actor') then parent:=jsonb_set(parent,'{elbows}',(parent->'elbows')||jsonb_build_array(a));parent:=jsonb_set(parent,'{g2Elbows}',coalesce(parent->'g2Elbows','{}')||jsonb_build_object(a#>>'{}',pending#>'{g2,source}'));end if;");
 }
 if(name==='p3h_cooperate_skill')s=r(s,"s:=ml_p4g2.emit(s,'skill','S'||(a+1)||' 南南合作：与S'||(target+1)||'交换'||(offer->>'count')||'张手牌，等待对方选牌');return ml_p4g2.select_choice(s,'h-cooperate',target,at,offer);",
  "return ml_p4g2.g2_active_jobs(s,a,'cooperate',jsonb_build_array(target),jsonb_build_array(ml_p4g2.stage3_task('g2-cooperate-offer',jsonb_build_object('actor',a,'target',target))));");
 if(name==='p3_mayi_skill')s=r(s,"for target in select (x#>>'{}')::int from ml_p4g2.arr(targets) x loop s:=ml_p4g2.heal(s,target,1,false);end loop;return s;",
  "return ml_p4g2.g2_active_jobs(s,a,'mayi',targets,(select jsonb_agg(ml_p4g2.stage3_task('g2-mayi-heal',jsonb_build_object('actor',a,'target',v)) order by n) from jsonb_array_elements(targets) with ordinality q(v,n)));");
 if(name==='p3d_clan')s=r(s,"for t in select (v#>>'{}')::int from ml_p4g2.arr(ml_p4g2.p3d_clan_targets(s,a,true)) v loop s:=ml_p4g2.stage3_gain_ap(s,t,2);s:=s-'_gain';end loop;",
  "s:=ml_p4g2.g2_active_jobs(s,a,'clan',ml_p4g2.p3d_clan_targets(s,a,true),(select coalesce(jsonb_agg(ml_p4g2.stage3_task('g2-clan-grant',jsonb_build_object('actor',a,'target',v)) order by n),'[]') from jsonb_array_elements(ml_p4g2.p3d_clan_targets(s,a,true)) with ordinality q(v,n)));");
 if(name==='p3h_ren_skill')s=r(s,"return jsonb_set(s,'{queue}',(s->'queue')||jsonb_build_array(ml_p4g2.stage3_task('h-ren-duel',jsonb_build_object('actor',a,'target',target))));",
  "return ml_p4g2.g2_active_jobs(s,a,'ren',jsonb_build_array(target),jsonb_build_array(ml_p4g2.stage3_task('h-ren-duel',jsonb_build_object('actor',a,'target',target))));");
 if(name==='p3h_ren_task')s=r(s,"if action='h-ren-duel' then","if action='h-ren-duel' then if not ml_p4g2.stage4_on_board(s,a) or not ml_p4g2.stage4_on_board(s,target) or not ml_p4g2.g2_allowed(s,target,d->'src') then return jsonb_set(s,'{stage3,h,ren,duel}','null')||jsonb_build_object('_hHandled',true);end if;");
 if(name==='p3g_dog'){
  s=r(s,"as $$begin","as $$declare cell text;begin");
  s=r(s,"s:=jsonb_set(s,'{queue}',(s->'queue')||jsonb_build_array(ml_p4g2.stage3_task('g-dog-move',jsonb_build_object('actor',a,'target',target,'data',jsonb_build_object('direction',direction)))));",
   "cell:=ml_p4g2.stage3_direction_cell(s->'players'->target->>'cell',direction);s:=ml_p4g2.g2_active_jobs(s,a,'dog',case when cell is not null and ml_p4g2.stage4_board_empty(s,target,cell,jsonb_build_array(target)) then jsonb_build_array(target) else '[]'::jsonb end,jsonb_build_array(ml_p4g2.stage3_task('g-dog-move',jsonb_build_object('actor',a,'target',target,'data',jsonb_build_object('direction',direction)))));");
 }
 if(name==='p3g_card_task')s=r(s,"if ml_p4g2.p3g_dog_targets(s,a) @> jsonb_build_array(target) then",
  "if ml_p4g2.g2_allowed(s,target,t#>'{data,src}') and not ml_p4g2.g2_protected(s,target,a) and ml_p4g2.p3g_dog_targets(s,a) @> jsonb_build_array(target) then");
 if(name==='p3e_task')s=r(s,"if action='e-swap' then if not","if action='e-swap' then if ml_p4g2.g2_protected(s,target,a) then return s;end if;if not");
 if(name==='p4a_execute'){
  s=r(s,'cost integer;begin','cost integer;src jsonb;begin');
  const keep=s.slice(0,s.indexOf("s:=jsonb_set(s,'{batch}'"));
  if(!keep.endsWith(';'))throw Error('Missing G2 execute anchor');
  s=keep+`s:=ml_p4g2.g2_skill_source(s,a,'course-001-execute');src:=s->'_g2Source';s:=s-'_g2Source';
  return ml_p4g2.p4a_append(jsonb_set(s,'{phase}','"resolving"'),
  ml_p4g2.g2_recipients(s,src,jsonb_build_array(t),jsonb_build_array(ml_p4g2.stage3_task('p4a-g2-execute',
   jsonb_build_object('actor',a,'target',t,'data',src)),ml_p4g2.stage3_task('p4a-refresh',jsonb_build_object('actor',a)),
   jsonb_build_object('kind','cleanup'))));end$$;`;
 }
 if(name==='p4c_medicine'){
  s=r(s,"healed jsonb:='[]';begin","healed jsonb:='[]';src jsonb;begin");
  const keep=s.slice(0,s.indexOf("s:=jsonb_set(s,'{p4,c,rescueTarget}'"));
  if(!keep.endsWith(';'))throw Error('Missing G2 medicine anchor');
  s=keep+`s:=ml_p4g2.g2_skill_source(s,a,'course-006-medicine');src:=s->'_g2Source';s:=s-'_g2Source';
  return ml_p4g2.stage3_prepend(s,ml_p4g2.g2_recipients(s,src,targets,jsonb_build_array(ml_p4g2.stage3_task('p4c-g2-medicine',
   jsonb_build_object('actor',a,'data',jsonb_build_object('src',src,'targets',targets,'extra',extra,'dying',dying,'cost',r->'cost'))))));end$$;`;
 }
 if(name==='p4c_choose'){
  const keep=s.slice(0,s.indexOf("s:=ml_p4g2.p4c_medicine(s,a,extra,(rescue->>'target')::int);end if;"));
  if(!keep.endsWith(';'))throw Error('Missing G2 rescue continuation anchor');
  s=keep+"return ml_p4g2.p4c_medicine(s,a,extra,(rescue->>'target')::int);end if;return ml_p4g2.g2_finish_rescue(s);end$$;";
 }
 if(name==='p4c_task')s=r(s,"if t->>'action'='p4c-env-settle'","if t->>'action'='p4c-g2-medicine' then return ml_p4g2.g2_medicine(s,t);end if;if t->>'action'='p4c-env-settle'");
 if(name==='stage3_handle_task')s=r(s,"if t->>'action'='g2-strong-fall'","if t->>'action'='p4a-g2-execute' then return ml_p4g2.g2_course_execute(s,t);end if;if t->>'action'='g2-strong-fall'");
 if(name==='stage4_counter_task')s=r(s,"if jsonb_array_length(cards)>0 then s:=ml_p4g2.select_choice(s,'forced-card'","if jsonb_array_length(cards)>0 and ml_p4g2.g2_protected(s,a,(c->>'actor')::int) then return s||jsonb_build_object('_stage4Handled',true);end if;if jsonb_array_length(cards)>0 then s:=ml_p4g2.select_choice(s,'forced-card'");
 if(name==='p3f_skill'){
  s=r(s,"hits jsonb;region text;begin","hits jsonb;region text;src jsonb;targets jsonb;begin");
  const mid=s.indexOf("s:=ml_p4g2.damage(s,hits);");
  if(mid<0)throw Error('Missing G2 magma anchor');
  const after=s.indexOf("end if;",mid);
  s=s.slice(0,mid)+`select coalesce(jsonb_agg(v->'target' order by n),'[]') into targets from jsonb_array_elements(hits) with ordinality q(v,n);
  s:=ml_p4g2.g2_skill_source(s,a,'f-magma');src:=s->'_g2Source';s:=s-'_g2Source';
  s:=ml_p4g2.p4a_append(jsonb_set(s,'{phase}','"resolving"'),ml_p4g2.g2_recipients(s,src,targets,
   jsonb_build_array(ml_p4g2.stage3_task('f-g2-magma',jsonb_build_object('actor',a,'data',jsonb_build_object('src',src,'targets',targets))),
    ml_p4g2.stage3_task('f-boundary','{}'))));
  return ml_p4g2.emit(s,'skill','S'||(a+1)||' 岩浆之力，支付2AP');`+s.slice(after);
  const cut=s.indexOf("s:=ml_p4g2.p3g_owned_die(s,'斩杀',a);");
  if(cut<0)throw Error('Missing G2 role execution anchor');
  s=s.slice(0,cut)+`s:=ml_p4g2.g2_skill_source(s,a,'f-execute');src:=s->'_g2Source';s:=s-'_g2Source';
  return ml_p4g2.p4a_append(jsonb_set(s,'{phase}','"resolving"'),
   ml_p4g2.g2_recipients(s,src,jsonb_build_array(target),jsonb_build_array(ml_p4g2.stage3_task('f-g2-execute',
     jsonb_build_object('actor',a,'target',target,'data',src)),ml_p4g2.stage3_task('f-boundary','{}'))));
  end$$;`;
 }
 if(name==='p3f_task'){
  s=r(s,"if action='f-damage'","if action in ('f-g2-execute','f-g2-magma','f-g2-sting','f-g2-harm','f-g2-bccb') then return ml_p4g2.g2_f_task(s,t);end if;if action='f-damage'");
  s=r(s,"if action='f-discard' then","if action='f-discard' then if ml_p4g2.g2_protected(s,target,a) then return s;end if;");
 }
 if(name==='p3f_choose'){
  s=r(s,"jobs jsonb:='[]';begin","jobs jsonb:='[]';src jsonb;begin");
  s=r(s,"'自虐伤害目标不合法');s:=ml_p4g2.damage(s,jsonb_build_array(jsonb_build_object('target',target,'amount',1,'source',a,'category','response')));return ml_p4g2.stage3_prepend(s,s->'_triggers')-'_triggers';end if;",
   "'自虐伤害目标不合法');return ml_p4g2.g2_active_jobs(s,a,'f-self-harm',jsonb_build_array(target),jsonb_build_array(ml_p4g2.stage3_task('f-g2-harm',jsonb_build_object('actor',a,'target',target,'data','{\"discard\":false}'::jsonb))),true);end if;");
  const targetApply=s.indexOf("  if rolln<=5 then for target");
  const targetElse=s.indexOf("  else targets:=ml_p4g2.p3f_targets",targetApply);
  if(targetApply<0||targetElse<0)throw Error('Missing G2 self-harm anchor');
  s=s.slice(0,targetApply)+` if rolln<=5 then
   select coalesce(jsonb_agg(v order by n),'[]') into targets from jsonb_array_elements(s->'order') with ordinality q(v,n)
   where (v#>>'{}')::int<>a and s#>array['players',v#>>'{}','team']<>s#>array['players',a::text,'team'] and ml_p4g2.p3f_allowed(s,a,(v#>>'{}')::int,true);
   select coalesce(jsonb_agg(ml_p4g2.stage3_task('f-g2-harm',jsonb_build_object('actor',a,'target',v,'data','{"discard":true}'::jsonb)) order by n),'[]')
   into jobs from jsonb_array_elements(targets) with ordinality q(v,n);
   return ml_p4g2.g2_active_jobs(s,a,'f-self-harm',targets,jobs,true);
`+s.slice(targetElse);
  const last=s.indexOf(" if k='f-sting' then if rolln<=3");
  if(last<0)throw Error('Missing G2 sting/bccb anchor');
  s=s.slice(0,last)+` if k='f-sting' then
   if rolln>5 then return s;end if;
   return ml_p4g2.g2_active_jobs(s,a,'f-sting',jsonb_build_array(target),jsonb_build_array(ml_p4g2.stage3_task('f-g2-sting',
   jsonb_build_object('actor',a,'target',target,'data',jsonb_build_object('discard',rolln<=3)))),true);
  end if;
  s:=ml_p4g2.g2_skill_source(s,a,'f-bccb',false);src:=s->'_g2Source';s:=s-'_g2Source';
  return ml_p4g2.stage3_prepend(s,jsonb_build_array(ml_p4g2.stage3_task('f-g2-bccb',jsonb_build_object('actor',a,'target',target,'data',jsonb_build_object('src',src,'roll',rolln)))));
  end$$;`;
 }
 if(name==='choose_before_stage4'){
  s=r(s,"s:=ml_p4g2.stage3_damage(s,jsonb_build_array(jsonb_build_object('target',target,'amount',1,'source',a,'category','response')),false,true);s:=ml_p4g2.stage3_prepend(s,s->'_triggers');s:=s-'_triggers';",
   "s:=ml_p4g2.g2_active_jobs(s,a,'qb-pursuit',case when ml_p4g2.p4d_damage_allowed(s,jsonb_build_object('target',target,'amount',1,'source',a,'category','response')) then jsonb_build_array(target) else '[]'::jsonb end,jsonb_build_array(ml_p4g2.stage3_task('g2-legacy-skill-hit',jsonb_build_object('actor',a,'target',target,'data','{\"suppressPursuit\":true}'::jsonb))),true);");
  s=r(s,"'阎王薄目标不合法');s:=ml_p4g2.damage(s,jsonb_build_array(jsonb_build_object('target',target,'amount',1,'source',a,'category','response')));s:=ml_p4g2.stage3_prepend(s,s->'_triggers');s:=s-'_triggers';",
   "'阎王薄目标不合法');s:=ml_p4g2.g2_active_jobs(s,a,'xie-ledger',case when ml_p4g2.p4d_damage_allowed(s,jsonb_build_object('target',target,'amount',1,'source',a,'category','response')) then jsonb_build_array(target) else '[]'::jsonb end,jsonb_build_array(ml_p4g2.stage3_task('g2-legacy-skill-hit',jsonb_build_object('actor',a,'target',target))),true);");
 }
 if(name==='p3g_card_task'){
  s=r(s,"elsif t->>'action'='g-store-discard' then if ml_p4g2.stage4_on_board(s,a)",
   "elsif t->>'action'='g-store-discard' then if not ml_p4g2.g2_protected(s,a,(c->>'actor')::int) and ml_p4g2.stage4_on_board(s,a)");
 }
 if(name==='p3g_cube_injury')s=r(s,"and ml_p4g2.p3g_cube_face(s,src)=5","and not ml_p4g2.g2_protected(s,target,src) and ml_p4g2.p3g_cube_face(s,src)=5");
 if(name==='p3g_after_damage'){
  s=r(s,"if not ml_p4g2.stage4_gear_permitted(s,owner,victim,gear)","if ml_p4g2.g2_protected(s,victim,owner) or not ml_p4g2.stage4_gear_permitted(s,owner,victim,gear)");
  s=r(s,"if ml_p4g2.stage4_gear_permitted(s,a,target,gear) and coalesce(h->>'extra','false')<>'true'",
   "if not ml_p4g2.g2_protected(s,target,a) and ml_p4g2.stage4_gear_permitted(s,a,target,gear) and coalesce(h->>'extra','false')<>'true'");
 }
 if(name==='stage4_pay'){
  s=r(s,"pay_root integer default null)","pay_root integer default null,src jsonb default null)");
  s=r(s,"declare missing boolean:=false;","declare missing boolean:=false;protected_portion boolean:=mode<>'desert' and ml_p4g2.g2_protected(s,a,owner);");
  s=r(s,";s:=jsonb_set(s,array['players',a::text,'ap'],", ";if not protected_portion then s:=jsonb_set(s,array['players',a::text,'ap'],");
  s=r(s,"end if;missing:=amount<1;","end if;end if;missing:=amount<1;");
  s=r(s,"s:=jsonb_set(s,array['players',a::text,'hand'],","if not protected_portion then s:=jsonb_set(s,array['players',a::text,'hand'],");
  s=r(s,"else s:=ml_p4g2.exercise_discard(s,jsonb_build_array(card));end if;","else s:=ml_p4g2.exercise_discard(s,jsonb_build_array(card));end if;end if;");
  s=r(s,"'directHp',true)||case when pay_root","'directHp',true)||case when src is null then '{}'::jsonb else jsonb_build_object('g2Source',src) end||case when pay_root");
 }
 if(name==='stage4_map_task'){
  s=r(s,"if ml_p4g2.stage4_on_board(s,a) and not ml_p4g2.p4d_loss_cleared(s,a,pay_root) then",
   "if ml_p4g2.stage4_on_board(s,a) and not ml_p4g2.p4d_loss_cleared(s,a,pay_root) then if ml_p4g2.g2_protected(s,a,(t->>'source')::int) then return ml_p4g2.stage4_pay(s,a,(t->>'source')::int,t#>>'{data,mode}',s->'players'->a->'hand'->>0,false,pay_root,t#>'{data,src}')||jsonb_build_object('_boardHandled',true);end if;");
  s=r(s,"'cardSerial',pay_root))","'cardSerial',pay_root,'src',t#>'{data,src}'))");
  s=r(s,"t#>>'{data,mode}',null,false,pay_root)","t#>>'{data,mode}',null,false,pay_root,t#>'{data,src}')");
  for(const mode of ['lmm','tribute']) s=r(s,"'mode','"+mode+"','cardSerial',coalesce(c#>'{p4d,root}',c->'serial')",
   "'mode','"+mode+"','cardSerial',coalesce(c#>'{p4d,root}',c->'serial'),'src',c#>'{g2,source}'");
 }
 if(name==='stage4_map_choose')s=r(s,"mode,card,ap,pay_root)","mode,card,ap,pay_root,choice#>'{data,src}')");
 if(name==='p3e_task'){
  s=r(s,"if action='e-force' then if not ml_p4g2.stage4_on_board(s,a)","if action='e-force' then if ml_p4g2.g2_protected(s,target,a) or data ? 'src' and not ml_p4g2.g2_allowed(s,target,data->'src') or not ml_p4g2.stage4_on_board(s,a)");
  s=r(s,"if action='e-elbow' then","if action='e-elbow' then if ml_p4g2.g2_protected(s,target,a) then return s;end if;");
 }
 if(name==='p3e_skill'){
  s=r(s,"data jsonb;t integer;tasks","data jsonb;targets jsonb:='[]';src jsonb;t integer;tasks");
  s=r(s," for t in select"," s:=ml_p4g2.g2_skill_source(s,a,kind);src:=s->'_g2Source';s:=s-'_g2Source';data:=data||jsonb_build_object('src',src);\n for t in select");
  s=r(s,"loop tasks:=tasks||","loop if jsonb_array_length(ml_p4g2.p3e_force_cells(s,t,data))>0 then targets:=targets||to_jsonb(t);end if;tasks:=tasks||");
  s=r(s,"s:=jsonb_set(s,'{queue}',(s->'queue')||tasks);","s:=ml_p4g2.p4a_append(s,ml_p4g2.g2_recipients(s,src,targets,tasks||jsonb_build_array(ml_p4g2.stage3_task('g2-clear-recipients',jsonb_build_object('data',src)))));");
 }
 if(name==='p3e_task'){
  const start=s.indexOf(" if action='e-escape-hit'");
  const end=s.indexOf(" if action='e-off-map'",start);
  if(start<0||end<0)throw Error('Missing G2 escape damage anchor');
  s=s.slice(0,start)+` if action='e-escape-hit' then
   if not ml_p4g2.stage4_on_board(s,a) then return s;end if;
   if data ? 'src' and not data ? 'g2Targets' then
    select max(ml_p4g2.stage4_region_distance(s,(v#>>'{}')::int,data->>'region')) into max_distance from ml_p4g2.arr(s->'order') v
     where (v#>>'{}')::int<>a and ml_p4g2.stage4_on_board(s,(v#>>'{}')::int);
    select coalesce(jsonb_agg(v order by ord),'[]') into targets from jsonb_array_elements(s->'order') with ordinality q(v,ord)
     where (v#>>'{}')::int<>a and ml_p4g2.stage4_on_board(s,(v#>>'{}')::int)
     and ml_p4g2.stage4_region_distance(s,(v#>>'{}')::int,data->>'region')=max_distance and ml_p4g2.p3e_group_allowed(s,a,(v#>>'{}')::int)
     and ml_p4g2.p4d_damage_allowed(s,jsonb_build_object('target',v,'amount',1,'source',a,'category','response','group',true));
    return ml_p4g2.stage3_prepend(s,ml_p4g2.g2_recipients(s,data->'src',targets,jsonb_build_array(t||jsonb_build_object('data',data||jsonb_build_object('g2Targets',targets)))));
   end if;
   select coalesce(jsonb_agg(jsonb_build_object('target',v,'amount',1,'source',a,'category','response','group',true,'g2Source',data->'src') order by ord),'[]')
   into tasks from jsonb_array_elements(coalesce(data->'g2Targets','[]')) with ordinality q(v,ord)
   where ml_p4g2.stage4_on_board(s,(v#>>'{}')::int) and ml_p4g2.p3e_group_allowed(s,a,(v#>>'{}')::int) and ml_p4g2.g2_allowed(s,(v#>>'{}')::int,data->'src');
   s:=ml_p4g2.damage(s,tasks);return ml_p4g2.stage3_prepend(s,s->'_triggers')-'_triggers';
  end if;
`+s.slice(end);
  s=r(s,"max_distance integer;","max_distance integer;targets jsonb;");
  s=r(s,"if action='e-off-map' then if not","if action='e-off-map' then if ml_p4g2.g2_protected(s,target,a) then return s;end if;if not");
 }
 if(name==='p3d_choose')s=r(s,"s:=ml_p4g2.stage3_prepend(s,jsonb_build_array(ml_p4g2.stage3_task('encourage-discard',jsonb_build_object('actor',a,'data',jsonb_build_object('source',src)))));",
  "s:=ml_p4g2.g2_active_jobs(s,a,'encourage',case when ml_p4g2.stage4_on_board(s,src) and jsonb_array_length(s->'players'->src->'hand')>0 and ml_p4g2.character_effect_allowed(jsonb_build_object('origin','role-active','actor',a,'roleModifiers','[]'::jsonb),src,s->'players'->src->>'character') then jsonb_build_array(src) else '[]'::jsonb end,jsonb_build_array(ml_p4g2.stage3_task('encourage-discard',jsonb_build_object('actor',a,'data',jsonb_build_object('source',src)))),true);");
 if(name==='p3d_task')s=r(s,"t->>'action'='encourage-discard' then if","t->>'action'='encourage-discard' then if not ml_p4g2.g2_protected(s,src,a) and ml_p4g2.g2_allowed(s,src,t#>'{data,src}') and");
 if(name==='choose_before_stage4'){
  const east=s.indexOf(" when 'east-start'");const eastEnd=s.indexOf("\n when ",east+3);
  if(east<0||eastEnd<0)throw Error('Missing east choice anchor');
  s=s.slice(0,east)+` when 'east-start' then
   if cmd ? 'action' then
    perform ml_p4g2.need(ml_p4g2.stage3_east_targets(s,a,cmd->>'action') @> jsonb_build_array(target),'领袖风范目标不合法');
    if cmd->>'action'='draw' then s:=ml_p4g2.draw(s,a,1);end if;
    s:=ml_p4g2.g2_active_jobs(s,a,'east-start',jsonb_build_array(target),jsonb_build_array(ml_p4g2.stage3_task('g2-east-receive',jsonb_build_object('actor',a,'target',target,'data',jsonb_build_object('action',cmd->'action')))),true);
   end if;
`+s.slice(eastEnd);
  const lemon=s.indexOf(" when 'lemon-support'");const lemonEnd=s.indexOf("\n else s:=ml_p4g2.choose_before_stage3",lemon+3);
  if(lemon<0||lemonEnd<0)throw Error('Missing lemon choice anchor');
  s=r(s,"tasks jsonb:='[]';old text;","tasks jsonb:='[]';old text;src jsonb;targets jsonb;");
  const nextLemon=s.indexOf(" when 'lemon-support'"),nextEnd=s.indexOf("\n else s:=ml_p4g2.choose_before_stage3",nextLemon+3);
  s=s.slice(0,nextLemon)+` when 'lemon-support' then
   if cmd->>'accept'='true' then
    perform ml_p4g2.need((s->'players'->a->>'ap')::int>=1 and s->'players'->a->>'skillUsed'='false','支援不可用');
    s:=jsonb_set(s,array['players',a::text],(s->'players'->a)||jsonb_build_object('ap',(s->'players'->a->>'ap')::int-1,'skillUsed',true));
    s:=ml_p4g2.g2_skill_source(s,a,'lemon-support');src:=s->'_g2Source';s:=s-'_g2Source';
    select coalesce(jsonb_agg(v order by n),'[]') into targets from jsonb_array_elements(s->'order') with ordinality q(v,n)
    where ml_p4g2.stage3_alive(s,(v#>>'{}')::int) and (v=to_jsonb(a) or s->>'mode'='team' and s->'players'->((v#>>'{}')::int)->'team'=s->'players'->a->'team')
    and ml_p4g2.g2_actual(s,(v#>>'{}')::int,src);
    s:=ml_p4g2.stage3_prepend(s,ml_p4g2.g2_recipients(s,src,targets,jsonb_build_array(ml_p4g2.stage3_task('g2-lemon-support',jsonb_build_object('actor',a,'data',jsonb_build_object('src',src,'targets',targets))))));
   end if;
`+s.slice(nextEnd);
 }
 if(name==='stage3_handle_task')s=r(s,"'g2-mayi-heal','g2-clan-grant','g2-legacy-skill-hit'","'g2-mayi-heal','g2-clan-grant','g2-legacy-skill-hit','g2-east-receive','g2-lemon-support'");
 if(name==='p3h_ren_settle'){
  s=r(s,"r:=jsonb_set(r,array['won',a::text,target::text],'true');","r:=jsonb_set(r,array['won',a::text,target::text],'true');if not ml_p4g2.g2_protected(s,target,a) then");
  s=r(s,"s:=jsonb_set(s,array['players',target::text,'hand'],'[]');","s:=jsonb_set(s,array['players',target::text,'hand'],'[]');end if;");
 }
 if(name==='p3h_ren_task'){
  s=r(s,"'h-ren-back','h-ren-expel') then return","'h-ren-back','h-ren-expel','g2-ren-expel') then return");
  s=r(s,"if action='h-ren-gear' then","if action='g2-ren-expel' then if ml_p4g2.g2_allowed(s,target,d->'src') and ml_p4g2.p3h_ren_expel_cells(s,a,target) ? (d->>'cell') then s:=ml_p4g2.stage3_relocate(s||jsonb_build_object('_eCause',jsonb_build_object('source',a,'root',d->'root')),target,d->>'cell',false,false,'teleport');s:=ml_p4g2.stage3_prepend(s,s->'_relocationTasks')-'_relocationTasks';end if;return s||jsonb_build_object('_hHandled',true);end if;if action='h-ren-gear' then");
  s=r(s,"if jsonb_array_length(cells)>0 then gate:=","if jsonb_array_length(cells)>0 and not ml_p4g2.g2_protected(s,target,a) then gate:=");
 }
 if(name==='p3h_ren_choose')s=r(s,"'后退或厌蠢落点已失效');s:=jsonb_set",
  "'后退或厌蠢落点已失效');if kind='h-ren-expel' then return ml_p4g2.g2_active_jobs(s,a,'h-ren-expel',jsonb_build_array(target),jsonb_build_array(ml_p4g2.stage3_task('g2-ren-expel',jsonb_build_object('actor',a,'target',target,'data',jsonb_build_object('cell',cell,'root',d->'root')))),true)||jsonb_build_object('_hHandled',true);end if;s:=jsonb_set");
 if(name==='stage3_overflow')s=r(s,"and (a#>>'{}')::int<>collector and n>0","and (a#>>'{}')::int<>collector and not ml_p4g2.g2_protected(s,(a#>>'{}')::int,collector) and n>0");
 if(name==='p3h_attract_cells')s=r(s,"or a=target or","or a=target or ml_p4g2.g2_protected(s,target,a) or");
 if(name==='stage4_movement_task')s=r(s,"if ml_p4g2.p3dw_strong(s,target,a) or target=a","if ml_p4g2.p3dw_strong(s,target,a) or ml_p4g2.g2_protected(s,target,a) or target=a");
 if(name==='stage4_map_task'){
  s=r(s,"if action='board-force' then","if action='board-force' then if ml_p4g2.g2_protected(s,a,(c->>'actor')::int) then return s||jsonb_build_object('_boardHandled',true);end if;");
  s=r(s,"target:=(t->>'target')::int;if ml_p4g2.stage4_on_board(s,target) and ml_p4g2.stage4_on_board(s,(c->>'actor')::int)","target:=(t->>'target')::int;if not ml_p4g2.g2_protected(s,target,(c->>'actor')::int) and ml_p4g2.stage4_on_board(s,target) and ml_p4g2.stage4_on_board(s,(c->>'actor')::int)");
 }
 if(name==='p3g_card_choose')s=r(s,"target:=(picked#>>'{}')::int;hand:=s#>array['players',target::text,'hand'];",
   "target:=(picked#>>'{}')::int;if ml_p4g2.g2_protected(s,target,a) then continue;end if;hand:=s#>array['players',target::text,'hand'];");
 return s;
}
