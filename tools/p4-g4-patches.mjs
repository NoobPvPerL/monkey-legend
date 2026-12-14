export const requiredG4=['g4_initialize(jsonb)','g4_valid(jsonb)','g4_pre_damage(jsonb,jsonb)','g4_zero_begin(jsonb,integer,jsonb,double precision)',
 'g4_choice(jsonb,jsonb,jsonb,double precision,boolean)','g4_job(jsonb,jsonb,double precision)','g4_projection(jsonb)',
 'g4_board_valid(jsonb)','g4_man_valid(jsonb)','g4_board_task(jsonb,jsonb,double precision)','g4_man_task(jsonb,jsonb,double precision)',
 'g4_board_arrival(jsonb,integer,text)','g4_board_death(jsonb,integer,integer)','g4_man_loss(jsonb,jsonb,numeric)',
 'g4_extra_insert(jsonb,double precision)','g4_extra_return(jsonb)','g4_release_frame(jsonb,integer)',
 'g4_man_allows_move(jsonb,integer,text,text,integer,text)','g4_any_uncapped(jsonb,integer)'];

export function patchG4(name,s,r){
 if(name==='create_game')s=r(s,"s:=ml_p4g4.g3_initialize(ml_p4g4.g2_initialize(ml_p4g4.g1_initialize(ml_p4g4.p4a_initialize(s,setup->'courses'))));",
  "s:=ml_p4g4.g4_initialize(ml_p4g4.g3_initialize(ml_p4g4.g2_initialize(ml_p4g4.g1_initialize(ml_p4g4.p4a_initialize(s,setup->'courses')))));");
 if(name==='validate')s=r(s,"perform ml_p4g4.need(ml_p4g4.g3_valid(s),'G3对局字段无效');",
  "perform ml_p4g4.need(ml_p4g4.g3_valid(s),'G3对局字段无效');perform ml_p4g4.need(ml_p4g4.g4_valid(s),'G4生命结算状态无效');");
 if(['validate','validate_before_stage3'].includes(name))s=r(s,
  "then (p->>'maxHp')::numeric=2 else (p->>'hp')::numeric<=(p->>'maxHp')::numeric end",
  "then (p->>'maxHp')::numeric=2 else ml_p4g4.g4_uncapped(s,(p->>'seat')::int) or (p->>'hp')::numeric<=(p->>'maxHp')::numeric end");
 if(name==='validate')s=r(s,"and not ml_p4g4.p4c_dying(s,a) then perform","and not ml_p4g4.p4c_dying(s,a) and not ml_p4g4.g4_zero_pending(s,a) then perform");
 if(name==='validate_before_stage3')s=r(s,"if (p->>'hp')::numeric=0 then perform","if (p->>'hp')::numeric=0 and not ml_p4g4.g4_zero_pending(s,(p->>'seat')::int) then perform");
 if(name==='g1_valid')s=r(s,"and j->'awakenings'='0'::jsonb","and (id='god-004' and ml_p4g4.g4_int(j->'awakenings',0,2) or id<>'god-004' and j->'awakenings'='0'::jsonb)");
 if(name==='g2_dying')s=r(s,"'god-012','god-015') then","'god-012','god-015','god-004','god-008','god-011','god-016') then");
 if(name==='p3h_cooperate_cleanup')s=r(s,"(s#>>array['players',v->>'actor','hp'])::numeric>0 and (s#>>array['players',v->>'target','hp'])::numeric>0",
  "((s#>>array['players',v->>'actor','hp'])::numeric>0 or ml_p4g4.g4_zero_pending(s,(v->>'actor')::int)) and ((s#>>array['players',v->>'target','hp'])::numeric>0 or ml_p4g4.g4_zero_pending(s,(v->>'target')::int))");
 if(name==='location_food_heal'){
  s=r(s,"p jsonb,amount numeric)","p jsonb,amount numeric,uncapped boolean default false)");
  s=r(s,"else least(case when v in (","else least(case when uncapped or v in (");
 }
 if(name==='stage4_location_food')s=r(s,"ml_p4g4.location_food_heal(s->>'version',s->'players'->a,amount)","ml_p4g4.location_food_heal(s->>'version',s->'players'->a,amount,ml_p4g4.g4_uncapped(s,a))");
 if(name==='g0_awaken')s=r(s,"new_hp<=(p->>'maxHp')::numeric and new_hp*2=",
  "(new_hp<=(p->>'maxHp')::numeric or p->>'character'='god-004' and (p->>'maxHp')::numeric>0 and new_hp=1) and new_hp*2=");
 if(['p3f_healing','stage3_handle_task','p3g_food_apply','stage4_location_food','p3f_damage_frame'].includes(name))
  s=s.replaceAll('ml_p4g4.p3f_uncapped(','ml_p4g4.g4_any_uncapped(');
 if(name==='p3f_damage_frame'){
  s=r(s,"prior numeric;wound numeric;", "prior numeric;wound numeric;first_zero boolean;zid integer;");
  s=r(s," if d ? 'strongPending' then"," if d ? 'g4Resume' then return ml_p4g4.g4_zero_begin(s,(d->>'g4Resume')::int,d-'g4Resume',at);end if;\n if d ? 'strongPending' then");
  s=r(s,"prior:=(p->>'hp')::numeric;","prior:=(p->>'hp')::numeric;first_zero:=coalesce(p#>>'{godState,firstZero}'='false',false);");
  s=r(s,"s:=ml_p4g4.p4b_lifesteal(s,h,loss);idx:=idx+1;","s:=ml_p4g4.p4b_lifesteal(s,h,loss);s:=ml_p4g4.g4_man_loss(s,h,loss);s:=ml_p4g4.g4_loss(s,h,loss,(d->>'token')::int,idx,first_zero);zid:=(s->>'_g4Zero')::int;s:=s-'_g4Zero';idx:=idx+1;");
  s=r(s,"if (s#>>array['players',a::text,'hp'])::numeric=0 then s:=ml_p4g4.p4c_rescue_begin(s,a,jsonb_set(d,'{index}',to_jsonb(idx)),at);if s->>'_cRescueStarted'='true' then return s-'_cRescueStarted';end if;s:=s-'_cRescueStarted';d:=d-'strongPending';end if;",`if (s#>>array['players',a::text,'hp'])::numeric=0 then
    d:=jsonb_set(d,'{index}',to_jsonb(idx));if zid is not null then d:=d||jsonb_build_object('g4Resume',zid);end if;
    s:=ml_p4g4.p4c_rescue_begin(s,a,d,at);
    if s->>'_cRescueStarted'='true' then return s-'_cRescueStarted';end if;
    s:=s-'_cRescueStarted';
    if zid is not null then return ml_p4g4.g4_zero_begin(s,zid,d-'g4Resume',at);end if;
    d:=d-'strongPending';
   end if;`);
  s=r(s,"s:=ml_p4g4.p3f_complete_damage(s,d->'injured',environment,","s:=ml_p4g4.p3f_complete_damage(ml_p4g4.g4_release_frame(s,(d->>'token')::int),d->'injured',environment,");

 }
 if(name==='p3f_complete_damage'){
  s=r(s,"if s->'players'->a ? 'godState' then","if s->'players'->a ? 'godState' and not ml_p4g4.g4_zero_pending(s,a) then");
  s=r(s,"if (p->>'hp')::numeric=0 and p->'eliminated'='null'::jsonb then","if (p->>'hp')::numeric=0 and p->'eliminated'='null'::jsonb and not ml_p4g4.g4_zero_pending(s,a) then");
  s=r(s,"g3_jobs:=jsonb_set(g3_jobs,array[a::text],s->'_g3DeathTasks');s:=s-'_g3DeathTasks';p:=s->'players'->a;",
   "s:=ml_p4g4.g4_death(s,a);g3_jobs:=jsonb_set(g3_jobs,array[a::text],(s->'_g3DeathTasks')||(s->'_g4BoardTasks'));s:=s-'_g3DeathTasks'-'_g4BoardTasks';p:=s->'players'->a;");
  s=r(s,"s:=jsonb_set(s,'{stage3,f,wounds}','[0,0,0,0]');s:=jsonb_set(s,'{stage3,f,unlimitedCeil}','[null,null,null,null]');",
   "s:=ml_p4g4.g4_clear_wounds_after_death(s);");
 }
 if(name==='p4a_targets')s=r(s,"s#>>array['players',v#>>'{}','character']<>'character-019'","not ml_p4g4.g4_any_uncapped(s,(v#>>'{}')::int)");
 if(name==='p4c_rescue_begin')s=r(s,"(s#>>array['players',target::text,'maxHp'])::numeric<=0 or",
  "((s#>>array['players',target::text,'maxHp'])::numeric<=0 and not ml_p4g4.g4_uncapped(s,target)) or");
 if(name==='p4c_finalize_kills')s=r(s,"for target in 0..3 loop src:=","for target in 0..3 loop if ml_p4g4.g4_zero_pending(s,target) then continue;end if;src:=");
 if(name==='p4a_deaths')s=r(s,"loop if (s#>>array['players',a::text,'hp'])::numeric=0 and","loop if not ml_p4g4.g4_zero_pending(s,a) and (s#>>array['players',a::text,'hp'])::numeric=0 and");
 if(name==='stage3_death')s=r(s,"r:=jsonb_set(r,array['deathTurns',a::text],r->'turn');",
  "r:=jsonb_set(r,array['deathTurns',a::text],case when r#>>array['deathTurns',a::text]='-1' or (s->'players'->a->>'maxHp')::numeric=0 then '-1'::jsonb else r->'turn' end);");
 if(name==='stage3_revive')s=r(s,"s:=ml_p4g4.p4a_restore(s,a);return ml_p4g4.p3h_gear_refresh(jsonb_set(s,array['stage3','deathTurns',a::text],'null'));",
  "s:=ml_p4g4.p4a_restore(s,a);s:=ml_p4g4.p3h_gear_refresh(jsonb_set(s,array['stage3','deathTurns',a::text],'null'));s:=ml_p4g4.g4_board_arrival(s,a,'g4-revive:'||(s->>'eventSerial'));return ml_p4g4.stage3_prepend(s-'_g4BoardTasks',s->'_g4BoardTasks');");
 if(name==='stage4_prepare_hit')s=r(s,"return s||jsonb_build_object('_hit',h||jsonb_build_object('amount',ml_p4g4.p4b_amount(s,h,ml_p4g4.p4b_weakened(s,h))));",
  "return s||jsonb_build_object('_hit',h||jsonb_build_object('amount',ml_p4g4.p4b_amount(s,h,ml_p4g4.p4b_weakened(s,h))));").replace("s:=ml_p4g4.p3g_cube_boost(s,h);","h:=ml_p4g4.g4_pre_damage(s,h);s:=ml_p4g4.p3g_cube_boost(s,h);");
 if(name==='stage3_play')s=r(s,"s:=ml_p4g4.emit(s,'play','S'||(a+1)||' 使用'||(d->>'name')",
  "s:=ml_p4g4.g4_food(s,a,d->>'id');s:=ml_p4g4.emit(s,'play','S'||(a+1)||' 使用'||(d->>'name')");
 if(name==='stage3_play_before_stage4')s=r(s,"s:=ml_p4g4.emit(s,'play','S'||(a+1)||' 使用'||case when elbow",
  "if not elbow and not coalesce(dodge,false) and not coalesce(ancestor,false) then s:=ml_p4g4.g4_food(s,a,d->>'id');end if;s:=ml_p4g4.emit(s,'play','S'||(a+1)||' 使用'||case when elbow");
 if(name==='stage3_handle_task')s=r(s,"if t->>'action' in ('g3-abandon','g3-abandon-hit','g3-barrage')",
  "if t->>'action' like 'g4-%' then return ml_p4g4.g4_job(s,t,at);end if;\n if t->>'action' in ('g3-abandon','g3-abandon-hit','g3-barrage')");
 if(name==='p3h_active_allowed')s=r(s,"not ml_p4g4.g2_silenced(s,a)","not ml_p4g4.g2_silenced(s,a) and not ml_p4g4.g4_silenced(s,a)");
 if(name==='p4d_bath')s=r(s,"s:=ml_p4g4.g2_bath(jsonb_set(s,array['p4','g1','banned',a::text],'[]'),a);",
  "s:=ml_p4g4.g4_wash(ml_p4g4.g2_bath(jsonb_set(s,array['p4','g1','banned',a::text],'[]'),a),a);");
 if(name==='g2_end_opportunity'){
  s=r(s,"select jsonb_set(s,array['p4','g2','silence',a::text]","select ml_p4g4.g4_end_opportunity(jsonb_set(s,array['p4','g2','silence',a::text]");
  s=r(s,"ml_p4g4.g2_opportunity(s,a)))","ml_p4g4.g2_opportunity(s,a))),a)");
 }
 if(name==='finish'){
  s=r(s,"if ml_p4g4.g3_death_resolving(s) or","if s#>'{p4,g4,zeros}'<>'[]'::jsonb or ml_p4g4.g4_board_pending(s) or ml_p4g4.g4_man_pending(s) or ml_p4g4.g3_death_resolving(s) or");
 }
 if(name==='finish_before_stage3'){
  s=r(s,"hp:=hp+(p->>'hp')::numeric;","hp:=hp+case when ml_p4g4.g4_uncapped(s,a) then least((p->>'hp')::numeric,(p->>'maxHp')::numeric) else (p->>'hp')::numeric end;");
  s=r(s,"s:=ml_p4g4.pause(s,at);","s:=ml_p4g4.pause(s,at);s:=jsonb_set(jsonb_set(jsonb_set(s,'{p4,g4,extra}','[]'),'{p4,g4,extraReturn}','null'),'{p4,g4,actionTurn}','null');");
 }
 if(name==='p3g_dispatch_core'){
  s=r(s,"'g2-xi-contest','g3-bad-luck')","'g2-xi-contest','g3-bad-luck','g4-howl','g4-howl-heal','g4-man')");
  s=r(s,"elsif typ='skill' and cmd->>'kind'='g3-bad-luck' then",
   "elsif typ='skill' and cmd->>'kind'='g4-man' then s:=ml_p4g4.g4_man_skill(s,cmd,at);elsif typ='skill' and cmd->>'kind' in ('g4-howl','g4-howl-heal') then perform ml_p4g4.g4_howl_validate_cmd(cmd);s:=ml_p4g4.g4_howl_skill(s,cmd);elsif typ='skill' and cmd->>'kind'='g3-bad-luck' then");
 }
 if(name==='choose')s=r(s,"  if c->>'kind' in ('g3-octopus'",`  if c->>'kind' like 'g4-%' then
   perform ml_p4g4.need(cmd->'choice'=c->'id','选择窗口已过期');
   perform ml_p4g4.need((cmd->>'actor')::int=a,'请交给待选择的座位操作');
   if not timeout then perform ml_p4g4.g4_validate_choice_cmd(c,cmd);end if;
   s:=ml_p4g4.g4_choice(s||jsonb_build_object('choice',null,'phase','resolving'),c,cmd,at,timeout);
   if timeout then s:=ml_p4g4.emit(s,'timeout',ml_p4g4.name(s,a)||' 选择超时：'||ml_p4g4.p3h_choice_label(c->>'kind'));end if;
   s:=ml_p4g4.pump(s,at);
   if s->'choice'='null'::jsonb and s->'queue'='[]'::jsonb and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g4.stage3_alive(s,(s->>'active')::int) then
    s:=ml_p4g4.pump(ml_p4g4.resume(jsonb_set(s,'{phase}','"action"'),at),at);
   end if;
   return s;
  end if;
  if c->>'kind' in ('g3-octopus'`);
 const choices="'g4-awaken','g4-reload','g4-howl-rescue','g4-howl-push','g4-token-place','g4-token-move','g4-token-replace','g4-elbow-first','g4-elbow-next','g4-elbow-push'";
 if(name==='playtest_role_choice')s=r(s,"'g3-barrage-continue','god-birth'","'g3-barrage-continue',"+choices+",'god-birth'");
 if(name==='p3h_choice_label')s=r(s,"case kind when 'g3-octopus'",`case kind
  when 'g4-awaken' then 'Q博：归零觉醒' when 'g4-reload' then 'Q博：绝对蒙的' when 'g4-howl-rescue' then '嚎：临危恢复'
  when 'g4-howl-push' then 'howl：选择震开方向' when 'g4-token-place' then '生活委员：放置棋子' when 'g4-token-move' then '生活委员：移动棋子'
  when 'g4-token-replace' then '生活委员：补放棋子' when 'g4-elbow-first' then '牢：选择连肘目标' when 'g4-elbow-next' then '连肘：选择新目标'
  when 'g4-elbow-push' then '连肘：选择撞位' when 'g3-octopus'`);
 if(name==='public_view'){
  s=r(s,"v:=v||jsonb_build_object('g3'","v:=jsonb_set(v,'{players}',ml_p4g4.g4_project_players(s,v->'players'));v:=v||jsonb_build_object('g4',ml_p4g4.g4_projection(s),'g3'");
  s=r(s,"'g3-barrage-continue') and viewer","'g3-barrage-continue',"+choices+") and viewer");
  s=r(s,"(v->'choice')-array['source','data','options','targets']","(v->'choice')-array['source','data','options','targets','cells','cards','count']");
  s=r(s,"ml_p4g4.g3_cards_actions(s,viewer)","ml_p4g4.g3_cards_actions(s,viewer)||jsonb_build_object('g4',jsonb_build_object('howl',ml_p4g4.g4_howl_actions(s,viewer),'man',ml_p4g4.g4_man_actions(s,viewer)))");
 }
 if(name==='watch_view')s=r(s,"'g3-barrage-continue') then","'g3-barrage-continue',"+choices+") then");
 if(name==='next_turn'){
  s=r(s,"begin\n if not skipped then","begin\n if skipped then s:=ml_p4g4.g4_extra_return(ml_p4g4.pause(s,at));if s->>'_g4Returned'='true' then return s-'_g4Returned';end if;s:=jsonb_set(s-'_g4Returned','{p4,g4,actionTurn}','null');end if;\n if not skipped then");
  s=r(s,"s:=ml_p4g4.pause(s,at);a:=(s->>'active')::int;s:=ml_p4g4.put_player(s,a,(s->'players'->a)||jsonb_build_object('moved',false,'attacks',0));",
   "s:=ml_p4g4.pause(s,at);a:=(s->>'active')::int;if not skipped then s:=ml_p4g4.put_player(s,a,(s->'players'->a)||jsonb_build_object('moved',false,'attacks',0));end if;s:=ml_p4g4.g4_extra_return(s);if s->>'_g4Returned'='true' then return s-'_g4Returned';end if;s:=jsonb_set(s-'_g4Returned','{p4,g4,actionTurn}','null');");
  s=r(s,"s:=ml_p4g4.p3h_return_extra(s);","s:=ml_p4g4.p3h_return_extra(ml_p4g4.g4_queue_boundary(s));");
 }
 if(name==='pump'){
  s=r(s,"when 'turn-start' then\n if t#>>'{data,resuming}' is distinct from 'true' then","when 'turn-start' then\n if t#>>'{data,resuming}' is distinct from 'true' then s:=jsonb_set(s,'{active}',to_jsonb(a));");
  s=r(s,"if ml_p4g4.p3h_should_yield(s) then","s:=ml_p4g4.g4_extra_insert(s,at);if s#>'{p4,g4,extraReturn}'='null'::jsonb and ml_p4g4.p3h_should_yield(s) then");
  s=r(s,"when 'round-next' then s:=ml_p4g4.p3h_take_extra(s,","when 'round-next' then s:=ml_p4g4.g4_queue_boundary(s);s:=ml_p4g4.p3h_take_extra(s,");
  s=r(s," when 'action' then if ml_p4g4.p3h_enabled(s)"," when 'action' then if s#>'{p4,g4,actionTurn}'='null'::jsonb and ml_p4g4.p3h_enabled(s)");
  s=r(s," s:=ml_p4g4.stage3_prepend(s,case when ml_p4g4.p3g_enabled(s) and p->>'character'='character-009'",
   " s:=ml_p4g4.g4_board_start(s,a);s:=ml_p4g4.stage3_prepend(s,case when ml_p4g4.p3g_enabled(s) and p->>'character'='character-009'");
  s=r(s,"else '[]'::jsonb end||jsonb_build_array(jsonb_build_object('kind','action')));if p->>'character'='character-027'",
   "else '[]'::jsonb end||(s->'_g4BoardTasks')||jsonb_build_array(jsonb_build_object('kind','action')))-'_g4BoardTasks';if p->>'character'='character-027'");
 }
 if(name==='end_turn'){
  s=r(s,"declare a integer:=(s->>'active')::int;","declare a integer:=(s->>'active')::int;origin text:=s->'players'->a->>'cell';");
  s=r(s," s:=jsonb_set(s,'{movement}','null'); s:=ml_p4g4.emit(s,'move','移动结束",
   " if origin is distinct from s->'players'->a->>'cell' then s:=ml_p4g4.g4_board_arrival(s,a,'move'||(s#>>'{movement,gearRoot}'));s:=jsonb_set(s,'{queue}',(s->'queue')||(s->'_g4BoardTasks'))-'_g4BoardTasks';end if; s:=jsonb_set(s,'{movement}','null'); s:=ml_p4g4.emit(s,'move','移动结束");
 }
 if(name==='stage4_map_choose'){
  s=r(s,"s:=ml_p4g4.stage3_prepend(s,jobs);return ml_p4g4.emit(s,'return',",
   "if origin=cell then s:=ml_p4g4.g4_board_arrival(s,a,'g4-return:'||(choice->>'id'));jobs:=jobs||(s->'_g4BoardTasks');s:=s-'_g4BoardTasks';end if;s:=ml_p4g4.stage3_prepend(s,jobs);return ml_p4g4.emit(s,'return',");
 }
 if(name==='stage3_relocate'){
  s=r(s,"s:=ml_p4g4.g3_refresh_faction(s,a);if voluntary",
   "s:=ml_p4g4.g3_refresh_faction(s,a);if coalesce(s->>'_eProbe','false')<>'true' then s:=ml_p4g4.g4_man_moved(s,a,origin,cell,e_root,e_source);end if;if voluntary");
  s=r(s," if jsonb_array_length(snapshots)>0 then"," if coalesce(s->>'_eProbe','false')<>'true' then s:=ml_p4g4.g4_board_arrival(s,a,e_root);tasks:=tasks||(s->'_g4BoardTasks');s:=s-'_g4BoardTasks';end if;\n if jsonb_array_length(snapshots)>0 then");
  s=r(s,"e_root:=coalesce(s#>>'{_eCause,root}',ml_p4g4.p3e_root(s));","e_root:=coalesce(s#>>'{_eCause,root}',ml_p4g4.p3e_root(s));if not ml_p4g4.g4_man_allows_move(s,a,cell,e_root,e_source,h_requested) then return (s-'_eCause'-'_fPlacement')||jsonb_build_object('_relocationTasks',tasks);end if;");
 }
 if(name==='classic_walk'){
  s=r(s,"arrival:=ml_p4g4.p3f_arrival_order(s,a,origin,cell,true);","arrival:=ml_p4g4.p3f_arrival_order(s,a,origin,cell,true);");
  const marker=" if jsonb_array_length(haki_tasks)>0 or jsonb_array_length(pushed)>0 or water_due";
  s=r(s,marker," s:=ml_p4g4.g4_board_arrival(s,a,'move'||(m->>'gearRoot'));arrival:=arrival||(s->'_g4BoardTasks');s:=s-'_g4BoardTasks';\n"+marker);
 }
 const aliased=['choose','stage3_lock_cost','stage3_actions','stage3_skill_before_stage4','stage3_play_before_stage4','stage4_quote',
  'stage4_counter_cards','stage4_equipment_skill','stage4_actions','p3g_observer_task','p3g_equipment_actions','g1_actions','g1_imagine','g2_skill',
  'g3_actions','g3_bad_luck','g3_first_ball','g3_commit_card','g3_octopus_actor','g3_choose_redirect'];
 if(aliased.includes(name))s=s.replaceAll("s#>'{stage3,turn}'","to_jsonb(ml_p4g4.g4_action_turn(s))");
 if(name==='g2_actions')s=r(s,"turn integer:=(s#>>'{stage3,turn}')::int;","turn integer:=ml_p4g4.g4_action_turn(s);");

 return s;
}
