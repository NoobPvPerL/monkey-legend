export const requiredG3=['g3_initialize(jsonb)','g3_projection(jsonb)','g3_valid(jsonb)','g3_jerry(jsonb,integer)','g3_six_roll(jsonb,integer,text,jsonb)','g3_death_task(jsonb,jsonb,double precision)','g3_move_task(jsonb,jsonb,double precision)','g3_choose_cards(jsonb,jsonb,jsonb,double precision,boolean)','g3_death_resolving(jsonb)','g3_redirect_task(jsonb,jsonb,double precision)','g3_damage_job(jsonb,jsonb)'];
export function patchG3(name,s,r){
 if(name==='create_game')s=r(s,"s:=ml_p4g3.g2_initialize(ml_p4g3.g1_initialize(ml_p4g3.p4a_initialize(s,setup->'courses')));",
  "s:=ml_p4g3.g3_initialize(ml_p4g3.g2_initialize(ml_p4g3.g1_initialize(ml_p4g3.p4a_initialize(s,setup->'courses'))));");
 if(name==='public_view')s=r(s,"v:=v||jsonb_build_object('g2',","v:=v||jsonb_build_object('g3',ml_p4g3.g3_projection(s),'g2',");
 if(name==='p3g_die'){
  s=r(s,"owner integer)","owner integer,roll_class text default 'other')");
  s=r(s,"s:=ml_p4g3.emit(s,'dice',reason||'：d6 = '||raw,to_jsonb(raw));return ml_p4g3.p3g_after_die(s,reason,owner,raw);",
   "return ml_p4g3.p3g_after_die(s,reason,owner,raw,roll_class);");
 }
 if(name==='p3g_owned_die'){
  s=r(s,"owner integer)","owner integer,roll_class text default 'judgment')");
  s=r(s,"p3g_die(s,reason,owner)","p3g_die(s,reason,owner,roll_class)");
 }
 if(name==='p3g_after_die'){
  s=r(s,"raw integer)","raw integer,roll_class text)");
  s=r(s,"programmer integer;","programmer integer;jerry integer;");
  s=r(s," if old is not null then",` if not coalesce(old ? 'jerry',false) then
  jerry:=case when roll_class='judgment' then ml_p4g3.g3_jerry(s,owner) end;
  if old is null and jerry is not null then
   raise exception using errcode='P3G01',message='G骰子等待权威选择',detail=jsonb_build_object(
    'state',s,'index',idx,'owner',owner,'reason',reason,'raw',raw,'programmer',null,'jerry',jerry,'rollClass','judgment')::text;
  end if;
  s:=ml_p4g3.emit(s,'dice',reason||'：d6 = '||raw,to_jsonb(raw));
 end if;
 if old is not null then`);
  s=r(s,"if not ml_p4g3.p3g_enabled(s) then return s||jsonb_build_object('_roll',raw);end if;",
   "if not ml_p4g3.p3g_enabled(s) then return ml_p4g3.emit(s,'dice',reason||'：d6 = '||raw,to_jsonb(raw))||jsonb_build_object('_roll',raw);end if;");
  const begin=s.indexOf(' select (v#>>');
  const end=s.indexOf(' math:=',begin);
  if(begin<0||end<0)throw Error('Missing programmer query');
  s=r(s,s.slice(begin,end),' programmer:=ml_p4g3.g3_programmer(s,owner);\n');
 }
 if(name==='p3g_capture')s=r(s,"end if;kind:=case",`end if;
 if err ? 'jerry' then
  waiting:=waiting||jsonb_build_object('jerry',err->'jerry','rollClass','judgment');
  s:=jsonb_set(s,'{stage3,g,dice}',jsonb_build_object('driver',driver,'steps',steps,'random',random,'waiting',waiting));
  return ml_p4g3.select_choice(s,'g3-jerry',(err->>'jerry')::int,at,
    jsonb_build_object('options',jsonb_build_object('1','[]'::jsonb,'2','[]'::jsonb,'3','[]'::jsonb,'4','[]'::jsonb,'5','[]'::jsonb,'6','[]'::jsonb),
     'data',jsonb_build_object('owner',err->'owner','reason',err->'reason')));
 end if;
 kind:=case`);
 if(name==='p3g_dispatch_step'){
  s=r(s,"a integer;option text;","a integer;option text;modder integer;");
  s=r(s," if c->>'kind'='g-program' then",` if c->>'kind'='g3-jerry' then
  perform ml_p4g3.need(w->'jerry'=c->'actor','灾厄洪流来源无效');
  if not timeout and cmd ? 'option' then
   perform ml_p4g3.need(jsonb_typeof(cmd->'option')='string' and cmd->>'option' ~ '^[1-6]$','灾厄洪流点数须1—6');
   w:=jsonb_set(w,'{value}',to_jsonb((cmd->>'option')::int));
   s:=ml_p4g3.emit(s,'dice',(w->>'reason')||'：d6 = '||(w->>'value'),w->'value');
  else
   if timeout then s:=ml_p4g3.emit(s,'timeout','S'||(a+1)||' 灾厄洪流选择超时');end if;
   s:=ml_p4g3.emit(s,'dice',(w->>'reason')||'：d6 = '||(w->>'raw'),w->'raw');
   modder:=ml_p4g3.g3_programmer(s,(w->>'owner')::int);
   if modder is not null then
    w:=jsonb_set(w,'{programmer}',to_jsonb(modder));
    return ml_p4g3.p3h_window(s,pending,w,'g-program',modder,choice_at,at,cmd);
   end if;
   if ml_p4g3.p3h_can_reroll(s,(w->>'owner')::int) then
    return ml_p4g3.p3h_window(s,pending,w,'h-reroll',(w->>'owner')::int,choice_at,at,cmd);
   end if;
   if w->'owner'<>'null'::jsonb and ml_p4g3.p3h_active_allowed(s,(w->>'owner')::int) and ml_p4g3.stage4_on_board(s,(w->>'owner')::int)
    and s#>>array['players',w->>'owner','character']='character-042' then
    return ml_p4g3.p3h_window(s,pending,w,'g-math',(w->>'owner')::int,choice_at,at,cmd);
   end if;
  end if;
 elsif c->>'kind'='g-program' then`);
 }
 if(name==='p3g_dispatch_core')s=r(s,"p3g_owned_die(s,'基础移动',a)","p3g_owned_die(s,'基础移动',a,'movement')");
 if(name==='stage3_skill_before_stage4')s=r(s,"p3g_owned_die(s,'紫檀木费用',a)","p3g_owned_die(s,'紫檀木费用',a,'price')");
 if(name==='g2_contest')s=r(s,"p3g_owned_die(s,reason,b)","p3g_owned_die(s,reason,b,'contest')");
 if(name==='p3h_ren_task')s=s.replaceAll(/p3g_owned_die\(s,('化学金牌教练(?:本人|对手)[^']*'),([a-z]+)\)/g,"p3g_owned_die(s,$1,$2,'contest')");
 if(name==='p3g_observer_choose')s=r(s,"p3g_die(s,'隐身',a)","p3g_die(s,'隐身',a,'judgment')");
 if(name==='p3g_food_apply')s=r(s,"p3g_die(s,'油泼',(c->>'actor')::int)","p3g_die(s,'油泼',(c->>'actor')::int,'judgment')");
 if(name==='p3g_cube_task')s=r(s,"p3g_die(s,'魔法有方',a)","p3g_die(s,'魔法有方',a,'judgment')");
 if(name==='public_view' || name==='watch_view' || name==='playtest_role_choice')
  s=r(s,"'g2-echo','g2-echo-move','g2-xi-return'","'g2-echo','g2-echo-move','g2-xi-return','g3-jerry'");
 if(name==='p3h_choice_label')s=r(s,"case kind when 'g2-echo'","case kind when 'g3-jerry' then '灾厄洪流：选择最终点数' when 'g2-echo'");


 if(name==='stage4_board_water')s=r(s,"return c->>'terrain'='water' or e is not null", "return ml_p4g3.g3_flooded(s) or c->>'terrain'='water' or e is not null");
 if(name==='stage4_board_entry')s=r(s," if ml_p4g3.stage4_board_water(s,cell,a) and exists("," if not ml_p4g3.g3_flooded(s) and ml_p4g3.stage4_board_water(s,cell,a) and exists(");
 if(name==='playtest_relocation_cell')s=r(s,"if not ml_p4g3.classic_native(s,a) or not ml_p4g3.stage4_board_water(s,cell->>'id',a)",
   "if ml_p4g3.g3_flooded(s) or not ml_p4g3.classic_native(s,a) or not ml_p4g3.stage4_board_water(s,cell->>'id',a)");
 if(name==='classic_step_cost')s=r(s,"and ml_p4g3.classic_native(s,a) and ml_p4g3.stage4_board_water(s,cell,a) then return null;end if;",
  "and ml_p4g3.classic_native(s,a) and ml_p4g3.stage4_board_water(s,cell,a) then if not ml_p4g3.g3_flooded(s) then return null;end if;return case when ml_p4g3.distance_for_version(s->>'version',s->'players'->a->>'cell',cell)=1 then 2 end;end if;");
 if(name==='classic_landings')s=r(s,"begin","begin if ml_p4g3.g3_flooded(s) then return '[]'::jsonb;end if;");
 if(name==='stage3_equipped')s=r(s,"select exists(","select not(ml_p4g3.g3_flooded(s) and definition in ('basic-063','basic-064')) and exists(");
 if(name==='g2_protected')s=r(s,"select coalesce(src is not null","select ml_p4g3.g3_sea(s,a) and src is not null and src<>a or coalesce(src is not null");
 if(name==='g2_silenced')s=r(s,"select coalesce(jsonb_array_length","select not ml_p4g3.g3_sea(s,a) and coalesce(jsonb_array_length");
 if(name==='g2_begin_opportunity')s=r(s,"if ((s#>skip)->>'at')::int<=n then","if ((s#>skip)->>'at')::int<=n and ml_p4g3.g3_sea(s,a) then s:=jsonb_set(s,skip,'null');end if;\n if ((s#>skip)->>'at')::int<=n then");
 if(name==='g1_banned')s=r(s,"select exists(select 1","select not ml_p4g3.g3_sea(s,a) and exists(select 1");


 if(name==='g2_dying')s=r(s,"if s->'players'->a->>'character' in ('god-005','god-007','god-013','god-014')",
  "if s->'players'->a->>'character' in ('god-005','god-007','god-013','god-014','god-001','god-002','god-012','god-015')");
 if(name==='p3f_complete_damage')s=r(s,"death_jobs:=death_jobs||(s->'_g2DeathTasks');s:=s-'_g2DeathTasks';",
  "death_jobs:=death_jobs||(s->'_g2DeathTasks');s:=ml_p4g3.g3_death(s-'_g2DeathTasks',a);death_jobs:=death_jobs||(s->'_g3DeathTasks');s:=s-'_g3DeathTasks';");
 if(name==='stage3_handle_task')s=r(s,"if t->>'action'='g2-strong-fall'","if t->>'action' in ('g3-storm','g3-flood','g3-bad-luck','g3-backdrop') then return ml_p4g3.g3_damage_job(s,t);end if;\nif t->>'action'='g2-strong-fall'");
 if(name==='p3g_dispatch_core'){
  s=r(s,"'g2-seal','g2-guard','g2-xi-contest') or previous","'g2-seal','g2-guard','g2-xi-contest','g3-bad-luck') or previous");
  s=r(s,"s:=ml_p4g3.g2_skill(s,cmd);","s:=ml_p4g3.g2_skill(s,cmd);elsif typ='skill' and cmd->>'kind'='g3-bad-luck' then s:=ml_p4g3.g3_bad_luck(s,cmd);");
 }
 if(name==='public_view')s=r(s,"ml_p4g3.g2_actions(s,viewer)","ml_p4g3.g2_actions(s,viewer)||ml_p4g3.g3_actions(s,viewer)");
 if(name==='finish')s=r(s,"'g2-strong-fall','g2-silence-fall','g2-xi-return','g2-xi-relocate'","'g2-strong-fall','g2-silence-fall','g2-xi-return','g2-xi-relocate','g3-storm','g3-flood','g3-backdrop'");


 if(name==='room_v1'){
  s=r(s,"and not(k='replacements' and ml_private.p3g_enabled(r.game))","and not(k='replacements' and ml_private.p3g_enabled(r.game)) and not(r.game->>'version'='web-v0.1.28' and (k='sixBA' and command->>'type' in ('play','choose') or k='highest' and command->>'type'='play' or k='waterOnly' and command->>'type'='move'))");
 }
 if(name==='p3g_dispatch_core'){
  s=r(s,"cmd->>'as'='elbow' or","cmd->>'as' in ('elbow','g3-ball') or");
  s=r(s,"if typ='play' then perform","if cmd ? 'sixBA' then perform ml_p4g3.need(jsonb_typeof(cmd->'sixBA')='boolean' and (typ='play' or typ='choose' and s#>>'{choice,kind}' in ('response','card-counter') and jsonb_typeof(cmd->'card')='string'),'比较强势技能输入无效');end if; if cmd ? 'highest' then perform ml_p4g3.need(typ='play' and jsonb_typeof(cmd->'highest')='boolean','最高选项无效');end if; if typ='play' then perform");
 }
 if(name==='p3g_dispatch_step')s=r(s," if coalesce(cmd->>'type','') not in ('choose','tick') then"," if coalesce(cmd->>'type','')='choose' then perform ml_p4g3.need(not(cmd ?| array['sixBA','highest','waterOnly']), '改骰不接受牌面选项');end if;\n if coalesce(cmd->>'type','') not in ('choose','tick') then");
 if(name==='public_view')s=r(s,"ml_p4g3.g3_actions(s,viewer)","ml_p4g3.g3_actions(s,viewer)||ml_p4g3.g3_cards_actions(s,viewer)");
 if(name==='stage3_play_before_stage4'){
  s=r(s,"dodge boolean:=cmd->>'as'='dodge';begin","dodge boolean:=cmd->>'as'='dodge';ancestor boolean:=cmd->>'as'='g3-ball';six integer;highest boolean;begin");
  s=r(s," if coalesce(dodge,false) then perform",` if coalesce(ancestor,false) then
  perform ml_p4g3.need(p->>'character'='god-012','只有始祖奶龙可以转换躲避球');
  d:=ml_p4g3.rule_card(s,'basic-009');
 elsif coalesce(dodge,false) then perform`);
  s=r(s," if coalesce(dodge,false) then quoted",` if coalesce(ancestor,false) then quoted:=jsonb_build_object('cost',0,'effect',jsonb_build_object('origin','role-locked','actor',a,'faction',p->'faction','roleModifiers',jsonb_build_array(jsonb_build_object('actor',a,'kind','conversion'))));
 elsif coalesce(dodge,false) then quoted`);
  s=r(s,"legal:=case when dodge then","legal:=case when ancestor then ml_p4g3.g3_ball_targets(s,a) when dodge then");
  s=s.replaceAll("when dodge then 'basic-009' else card end","when dodge or ancestor then 'basic-009' else card end");
  s=r(s,"effect:=exposed->'effect';p:=p||jsonb_build_object('ap'",`effect:=exposed->'effect';
 highest:=ml_p4g3.g3_highest(s,a,d->>'id',cmd->'highest');
 s:=ml_p4g3.g3_six_roll(s,a,case when elbow then 'basic-002' else d->>'id' end,cmd->'sixBA');six:=(s->>'_g3Face')::int;s:=s-'_g3Face';
 if six=2 and cost>0 then cost:=0;end if;
 p:=s->'players'->a;p:=p||jsonb_build_object('ap'`);
  s=r(s,"return ml_p4g3.stage3_prepend(s,jsonb_build_array(ml_p4g3.stage3_task('counter',jsonb_build_object('serial',pending->'serial')),ml_p4g3.stage3_task('continue',jsonb_build_object('serial',pending->'serial'))));","return ml_p4g3.g3_commit_card(ml_p4g3.stage3_prepend(s,jsonb_build_array(ml_p4g3.stage3_task('counter',jsonb_build_object('serial',pending->'serial')),ml_p4g3.stage3_task('continue',jsonb_build_object('serial',pending->'serial')))),six,highest);");
 }
 if(name==='stage3_play'){
  s=r(s,"idx text;begin","idx text;six integer;begin");
  s=r(s,"cmd->>'as' in ('elbow','dodge'),false","cmd->>'as' in ('elbow','dodge','g3-ball'),false");
  s=r(s,"cmd->>'as' in ('elbow','dodge') then","cmd->>'as' in ('elbow','dodge','g3-ball') then");
  s=r(s,"(not(cmd ? 'as') or cmd->>'as'='dodge') and (definition='basic-009' or cmd->>'as'='dodge')","(not(cmd ? 'as') or cmd->>'as' in ('dodge','g3-ball')) and (definition='basic-009' or cmd->>'as' in ('dodge','g3-ball'))");
  s=r(s," p:=p||jsonb_build_object('ap'",` perform ml_p4g3.g3_highest(s,a,definition,cmd->'highest');
 s:=ml_p4g3.g3_six_roll(s,a,definition,cmd->'sixBA');six:=(s->>'_g3Face')::int;s:=s-'_g3Face';
 if six=2 and (fee->>'spend')::int>0 then fee:=jsonb_set(fee,'{spend}','0');end if;
 p:=s->'players'->a;
 p:=p||jsonb_build_object('ap'`);
  s=r(s,"return ml_p4g3.stage3_prepend(s,jsonb_build_array(ml_p4g3.stage3_task('counter',jsonb_build_object('serial',pending->'serial')),ml_p4g3.stage3_task('continue',jsonb_build_object('serial',pending->'serial'))));","return ml_p4g3.g3_commit_card(ml_p4g3.stage3_prepend(s,jsonb_build_array(ml_p4g3.stage3_task('counter',jsonb_build_object('serial',pending->'serial')),ml_p4g3.stage3_task('continue',jsonb_build_object('serial',pending->'serial')))),six);");
 }
 if(name==='choose'){
  s=r(s,"fee jsonb;","fee jsonb;six integer;");
  s=r(s," s:=ml_p4g3.p3d_pay(s,a,(fee->>'spend')::int);",` s:=ml_p4g3.g3_six_roll(s,a,d->>'id',cmd->'sixBA');six:=(s->>'_g3Face')::int;s:=s-'_g3Face';
  if six=2 and (fee->>'spend')::int>0 then fee:=jsonb_set(fee,'{spend}','0');end if;
  s:=ml_p4g3.p3d_pay(s,a,(fee->>'spend')::int);`);
  s=r(s,"else '' end);\n end if;\n if timeout","else '' end);s:=ml_p4g3.g3_commit_card(s,six);\n end if;\n if timeout");
 }
 if(name==='choose_before_stage4'){
  s=r(s,"quoted jsonb;","quoted jsonb;six integer;");
  s=r(s,"quoted:=ml_p4g3.p3g_prime_quote(s,a,quoted);s:=ml_p4g3.p3d_pay(s,a,(quoted->>'cost')::int);",`quoted:=ml_p4g3.p3g_prime_quote(s,a,quoted);
   perform ml_p4g3.need((s->'players'->a->>'ap')::int>=(quoted->>'cost')::int,'响应牌已失效');
   s:=ml_p4g3.g3_six_roll(s,a,split_part(card,'#',1),cmd->'sixBA');six:=(s->>'_g3Face')::int;s:=s-'_g3Face';
   if six=2 and (quoted->>'cost')::int>0 then quoted:=jsonb_set(quoted,'{cost}','0');end if;
   s:=ml_p4g3.p3d_pay(s,a,(quoted->>'cost')::int);`);
  s=r(s,"(quoted->>'cost')||'AP');end if;","(quoted->>'cost')||'AP');s:=ml_p4g3.g3_commit_card(s,six);end if;");
 }
 if(name==='stage3_responses')s=r(s,"where not ml_p4g3.g1_banned","where pending#>'{g3,force}' is null and not ml_p4g3.g1_banned");
 if(name==='p3g_counter_actor')s=r(s,"where v<>c->'actor'","where c#>'{g3,force}' is null and v<>c->'actor'");
 if(name==='stage4_counter_cards')s=r(s,"if target is null or","if c#>'{g3,force}' is not null or target is null or");
 if(name==='stage4_combat_task'){
  s=r(s,"if jsonb_array_length(targets)>0 and coalesce(c#>>'{stage4,dodge}','false')","if c#>'{g3,force}' is null and jsonb_array_length(targets)>0 and coalesce(c#>>'{stage4,dodge}','false')");
  s=r(s,"hit:=coalesce(c#>>'{stage4,dodge}'","hit:=c#>'{g3,force}' is not null or coalesce(c#>>'{stage4,dodge}'");
  s=r(s," if not boosted then"," if not boosted and c#>'{g3,force}' is null then");
 }
 if(name==='stage3_handle_task_before_stage4'){
  s=r(s,"if jsonb_array_length(targets)>0 and pending->>'definition' in ('basic-006','basic-009')","if pending#>'{g3,force}' is null and jsonb_array_length(targets)>0 and pending->>'definition' in ('basic-006','basic-009')");
  s=r(s,"if pending->>'definition'='basic-010' then s:=ml_p4g3.p3g_owned_die","if pending#>'{g3,force}' is not null then valid:='true';elsif pending->>'definition'='basic-010' then s:=ml_p4g3.p3g_owned_die");
 }
 if(name==='p4d_card_hits'){
  s=r(s,"h||case when not h ? 'g2Source'",`h||case when c#>>'{g3,force}'='six-ba' and h->'source'=c->'actor' and coalesce(h->>'extra','false')<>'true' and not(h ? 'originCard') then '{"trueDamage":true}'::jsonb else '{}'::jsonb end
  ||case when c#>'{g3,origin}' is not null then jsonb_build_object('g3OriginCell',c#>'{g3,origin}') else '{}'::jsonb end
  ||case when not h ? 'g2Source'`);
 }
 if(name==='p4d_damage_allowed')s=r(s,"s#>>array['players',source::text,'cell'],s#>>","coalesce(h->>'g3OriginCell',s#>>array['players',source::text,'cell']),s#>>");


 if(name==='stage3_handle_task')s=r(s,"if t->>'action' in ('g3-storm','g3-flood','g3-bad-luck','g3-backdrop')", "if t->>'action'='g3-redirect-offer' then return ml_p4g3.g3_redirect_task(s,t,at);end if;\n if t->>'action' in ('g3-storm','g3-flood','g3-bad-luck','g3-backdrop')");
 if(name==='choose')s=r(s,"if c->>'kind' in ('g2-echo','g2-echo-move','g2-xi-return')",`if c->>'kind'='g3-octopus' then
   perform ml_p4g3.need(cmd->'choice'=c->'id','选择窗口已过期');perform ml_p4g3.need((cmd->>'actor')::int=a,'请交给待选择的座位操作');
   s:=ml_p4g3.g3_choose_redirect(s,c,cmd,timeout);
   if timeout then s:=ml_p4g3.emit(s,'timeout',ml_p4g3.name(s,a)||' 选择超时：'||ml_p4g3.p3h_choice_label(c->>'kind'));end if;
   s:=ml_p4g3.pump(s||jsonb_build_object('choice',null,'phase','resolving'),at);
   if s->'choice'='null'::jsonb and s->'queue'='[]'::jsonb and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4g3.stage3_alive(s,(s->>'active')::int) then s:=ml_p4g3.resume(jsonb_set(s,'{phase}','"action"'),at);end if;
   return s;
  end if;
  if c->>'kind' in ('g2-echo','g2-echo-move','g2-xi-return')`);
 if(name==='public_view'||name==='watch_view'||name==='playtest_role_choice')
  s=r(s,"'g2-xi-return','g3-jerry'","'g2-xi-return','g3-jerry','g3-octopus'");
 if(name==='p3h_choice_label')s=r(s,"case kind when 'g3-jerry'","case kind when 'g3-octopus' then '八爪：选择等距离路径' when 'g3-jerry'");
 if(name==='legal_steps')s=r(s,"if not ml_p4g3.p3f_preview_move",`if (s#>>'{movement,waterOnly}'='true' and not(ml_p4g3.stage4_board_water(s,p->>'cell',a) and ml_p4g3.stage4_board_water(s,c->>'id',a))) or not ml_p4g3.p3f_preview_move`);
 if(name==='p3g_dispatch_core'){
  s=r(s,"if cmd ? 'sixBA' then","if cmd ? 'waterOnly' then perform ml_p4g3.need(typ='move' and jsonb_typeof(cmd->'waterOnly')='boolean','水中步行选项无效');end if; if cmd ? 'sixBA' then");
  s=r(s,"perform ml_p4g3.need((p->>'ap')::int>=cost,'移动需要1AP');",`if cmd->>'waterOnly'='true' then
  perform ml_p4g3.need(ml_p4g3.g3_sea(s,a) and p->>'moved'='false','水中免费步行目前不可用');cost:=0;
 end if;perform ml_p4g3.need((p->>'ap')::int>=cost,'移动需要1AP');`);
  s=r(s,"'carry',ml_p4g3.stage3_carry_candidates(s,a,p->>'cell'))||case","'carry',ml_p4g3.stage3_carry_candidates(s,a,p->>'cell'))||case when cmd->>'waterOnly'='true' then '{\"waterOnly\":true}'::jsonb else '{}'::jsonb end||case");
  s=r(s,"ml_p4g3.stage3_relocate(s,a,cell,true,true,'teleport')","ml_p4g3.stage3_relocate(s||jsonb_build_object('_eCause',jsonb_build_object('source',a,'root',ml_p4g3.p3e_root(s))),a,cell,true,true,'teleport')");
 }
 if(name==='classic_walk'){
  s=r(s,"at double precision)","at double precision,resuming boolean default false,octopus_source integer default null)");
  s=r(s,"check_s jsonb;","check_s jsonb;oct integer;options jsonb;redirect jsonb;resume_gate jsonb;exit_cell text;");
  const first=s.indexOf(" for cell in select");
  const next=s.indexOf(" for cell in select",first+1);
  if(first<0||next<0)throw Error('Walk path prevalidation missing');
  s=s.slice(0,next)+`
 if not resuming and jsonb_array_length(path)>0 then
  oct:=ml_p4g3.g3_octopus_actor(s,a);
  if oct is not null then
   options:=ml_p4g3.g3_walk_options(s,path);
   if options<>'{}'::jsonb then
    redirect:=jsonb_build_object('kind','walk','mover',a,'root','move'||(s#>>'{movement,gearRoot}'),'from',s->'players'->a->'cell',
     'original',jsonb_build_object('kind','walk','path',path,'data',jsonb_build_object('g3NoRedirect',true)),'options',options);
    return ml_p4g3.g3_redirect_open(s,oct,redirect,at);
   end if;
  end if;
 end if;
 if octopus_source is not null and jsonb_array_length(path)>0 then
  if ml_p4g3.g2_protected(s,a,octopus_source) then return ml_p4g3.resume(s,at);end if;
  select x#>>'{}' into exit_cell from jsonb_array_elements(path) with ordinality q(x,n)
    where ml_p4g3.region_at(s->>'version',x#>>'{}')<>'云上学府' order by n limit 1;
  if exit_cell is not null then
   resume_gate:=ml_p4g3.p4d_consent_gate(s,a,octopus_source,jsonb_build_array(jsonb_build_object('kind','walk','path',path,
     'data',jsonb_build_object('g3MoverSource',octopus_source))),'move'||(s#>>'{movement,gearRoot}'),false,exit_cell,false);
   if resume_gate is not null then
    return case when resume_gate='[]'::jsonb then jsonb_set(s,'{phase}','"moving"') else jsonb_set(ml_p4g3.stage3_prepend(s,resume_gate),'{phase}','"resolving"') end;
   end if;
  end if;
  s:=jsonb_set(s,'{movement,g3Redirected}','true');
 end if;
`+s.slice(next);
  s=r(s,"s:=ml_p4g3.put_player(s,a,p);","s:=ml_p4g3.g3_refresh_faction(ml_p4g3.put_player(s,a,p),a);");
 }
 if(name==='stage4_resume_walk'){
  s=r(s,"at double precision)","at double precision,octopus_source integer default null)");
  s=r(s,"classic_walk(s,prefix,at)","classic_walk(s,prefix,at,true,octopus_source)");
 }
 if(name==='pump')s=r(s,"stage4_resume_walk(s,coalesce(t->'path','[]'),at)","stage4_resume_walk(s,coalesce(t->'path','[]'),at,(t#>>'{data,g3MoverSource}')::int)");
 if(name==='p3e_relocate'){
  s=r(s,"d_kind text default 'move')","d_kind text default 'move',g3_flags jsonb default '{}')");
  s=r(s,"jsonb_build_object('source',source,'root',root)","jsonb_build_object('source',source,'root',root)||g3_flags");
 }
 if(name==='p3e_task')s=r(s,"source,root,coalesce(data->>'kind','move'));","source,root,coalesce(data->>'kind','move'),(select coalesce(jsonb_object_agg(k,v),'{}') from jsonb_each(data) q(k,v) where k in ('g2Origin','g3NoRedirect')));");
 if(name==='stage3_relocate'){
  s=r(s,"snapshots jsonb;","snapshots jsonb;cause jsonb:=s->'_eCause';alt jsonb;flags jsonb;");
  s=r(s,"h_placement boolean:=coalesce((s->>'_fPlacement')::boolean,false);begin","h_placement boolean:=coalesce((s->>'_fPlacement')::boolean,false);begin flags:=(select coalesce(jsonb_object_agg(k,v),'{}') from jsonb_each(coalesce(cause,'{}')) q(k,v) where k in ('g2Origin','g3NoRedirect'));" );
  s=s.replaceAll("'root',e_root,'kind',d_kind))))","'root',e_root,'kind',d_kind)||flags)))");
  s=r(s," snapshots:=case when carry then",` if not h_placement and coalesce(s->>'_eProbe','false')<>'true' then
  alt:=ml_p4g3.g3_relocation_offer(s,a,cell,voluntary,carry,coalesce(s->>'_gearReactiveSkip','false')<>'true',cause,e_root,d_kind);
  if alt is not null then return s||jsonb_build_object('_relocationTasks',alt);end if;
 end if;
 snapshots:=case when carry then`);
  s=r(s,"to_jsonb(cell));if voluntary then","to_jsonb(cell));s:=ml_p4g3.g3_refresh_faction(s,a);if voluntary then");
 }
 if(name==='classic_step_cost')s=r(s,"and not ml_p4g3.stage4_ignore_location(s,a) then 2","and (not ml_p4g3.stage4_ignore_location(s,a) or ml_p4g3.g3_flooded(s)) then 2");


 const cardChoices="'g3-six-move','g3-swing','g3-abandon','g3-barrage','g3-barrage-continue'";
 if(name==='public_view'||name==='watch_view'||name==='playtest_role_choice')
  s=r(s,"'g3-jerry','g3-octopus'","'g3-jerry','g3-octopus',"+cardChoices);
 if(name==='p3h_choice_label'){
  s=r(s,"case kind when 'g3-octopus' then '八爪：选择等距离路径' when 'g3-jerry' then '灾厄洪流：选择最终点数'",`case kind when 'g3-octopus' then '八爪' when 'g3-jerry' then '灾厄洪流'
   when 'g3-six-move' then '比较强势的技能：可移动一格' when 'g3-swing' then '一起摇摆：选择同动角色'
   when 'g3-abandon' then '自暴自弃：选择弃牌' when 'g3-barrage' then '始祖奶龙陨落：按顺序选目标'
   when 'g3-barrage-continue' then '始祖奶龙陨落：继续投球'`);
 }
 if(name==='choose'){
  s=r(s,"if c->>'kind'='g3-octopus' then","if c->>'kind' in ('g3-octopus',"+cardChoices+") then");
  s=r(s,"s:=ml_p4g3.g3_choose_redirect(s,c,cmd,timeout);",`if c->>'kind'='g3-octopus' then
    if not timeout then perform ml_p4g3.need(not exists(select 1 from jsonb_object_keys(cmd) k where k not in ('type','actor','id','revision','choice','option')),'八爪替代路径无效');end if;
    s:=ml_p4g3.g3_choose_redirect(s,c,cmd,timeout);
   else s:=ml_p4g3.g3_choose_cards(s,c,cmd,at,timeout);end if;`);
 }
 if(name==='stage3_handle_task')s=r(s,"if t->>'action'='g3-redirect-offer'",`if t->>'action' in ('g3-abandon','g3-abandon-hit','g3-barrage') then return ml_p4g3.g3_death_task(s,t,at);end if;
 if t->>'action' in ('g3-six-move','g3-swing','g3-swing-seat','g3-swing-step') then return ml_p4g3.g3_move_task(s,t,at);end if;
 if t->>'action'='g3-redirect-offer'`);
 if(name==='p3f_complete_damage'){
  s=r(s,"death_jobs jsonb:='[]';","death_jobs jsonb:='[]';g3_jobs jsonb:='{}';");
  s=r(s,"recent:=recent||to_jsonb(a);s:=ml_p4g3.g2_death_cleanup",`recent:=recent||to_jsonb(a);s:=ml_p4g3.g3_death(s,a);
  g3_jobs:=jsonb_set(g3_jobs,array[a::text],s->'_g3DeathTasks');s:=s-'_g3DeathTasks';p:=s->'players'->a;
  s:=ml_p4g3.g2_death_cleanup`);
  s=r(s,"death_jobs:=death_jobs||(s->'_g2DeathTasks');s:=ml_p4g3.g3_death(s-'_g2DeathTasks',a);death_jobs:=death_jobs||(s->'_g3DeathTasks');s:=s-'_g3DeathTasks';",
   "death_jobs:=death_jobs||(s->'_g2DeathTasks')||coalesce(g3_jobs->a::text,'[]');s:=s-'_g2DeathTasks';");
 }
 if(name==='finish')s=r(s,"if s#>>'{choice,kind}'='g2-xi-return'","if ml_p4g3.g3_death_resolving(s) or s#>>'{choice,kind}'='g2-xi-return'");
 if(name==='validate'){
  s=r(s,"perform ml_p4g3.need(ml_p4g3.g1_valid(s)","perform ml_p4g3.need(ml_p4g3.g3_valid(s),'G3对局字段无效');perform ml_p4g3.need(ml_p4g3.g1_valid(s)");
  s=r(s,"zones:=(s->'deck')||(s->'discard')||(s->'resolving');","zones:=(s->'deck')||(s->'discard')||(s->'resolving')||(select coalesce(jsonb_agg(c),'[]') from jsonb_array_elements(s#>'{p4,g3,barrage}') q(volley) cross join lateral jsonb_array_elements(q.volley->'cards') c);");
 }
 if(name==='stage3_begin_card'){
  s=r(s,"g1_power integer default null)","g1_power integer default null,g3_flags jsonb default null)");
  s=r(s," if g1_power is not null then\n"," if g3_flags->>'virtual'='true' then\n  perform ml_p4g3.need(card='' and g3_flags ? 'death' and definition='basic-009' and s->'players'->a->>'character'='god-012' and (s->'players'->a->>'hp')::numeric=0,'陨落虚拟球无效');\n elsif g1_power is not null then\n");
  s=r(s," if g1_power is not null then pending"," if g3_flags is not null then pending:=pending||jsonb_build_object('g3',g3_flags);end if;\n if g1_power is not null then pending");
  s=r(s,"return ml_p4g3.p3f_cast_heal(s,a,definition);","return case when g3_flags ? 'death' or g3_flags->>'copy'='2' then s else ml_p4g3.p3f_cast_heal(s,a,definition) end;");
 }
 if(name==='stage4_equipment_task')s=r(s,"if c ? 'g1Power' or ml_p4g3.rule_card(s,c->>'card')","if ml_p4g3.g3_virtual(c) or c#>'{g3,death}' is not null or ml_p4g3.rule_card(s,c->>'definition')");
 if(name==='g1_eligible')s=r(s,"not c ? 'g1Power'","not ml_p4g3.g3_virtual(c)");
 if(name==='g1_accept')s=r(s,"if c ? 'g1Power'","if ml_p4g3.g3_virtual(c)");
 if(name==='g1_submission'){
  s=r(s,"c#>>'{g,copy}'","ml_p4g3.g3_part(c)");
  s=r(s,"not c ? 'g1Power'","not ml_p4g3.g3_virtual(c)");
 }
 if(name==='g1_close'){
  s=r(s,"(s jsonb,c jsonb)","(s jsonb,c jsonb,aborted boolean default false)");
  s=r(s,"if c ? 'g1Power' or (c#>>'{g,copy}'='1' and s->'resolving' ? (c->>'card'))","if ml_p4g3.g3_virtual(c) or (ml_p4g3.g3_part(c)='1' and s->'resolving' ? (c->>'card') and not aborted)");
 }
 if(name==='g2_card_close'||name==='p4c_cleanup')s=r(s,"c#>>'{g,copy}'","ml_p4g3.g3_part(c)");
 if(name==='stage3_close_card_before_stage4'){
  s=r(s,"if pending ? 'g1Power' then return","if ml_p4g3.g3_virtual(pending) or ml_p4g3.g3_part(pending)='1' then return");
  s=r(s,"if pending->>'countered'<>'true' and","if parent#>'{g3,force}' is null and pending->>'countered'<>'true' and");
 }
 if(name==='p3g_close_card'){
  s=r(s,"if not c ? 'g1Power' and c#>>'{g,copy}'<>'1'","if not ml_p4g3.g3_virtual(c) and ml_p4g3.g3_part(c)<>'1'");
  s=r(s,"if c->>'countered'<>'true' and","if parent#>'{g3,force}' is null and c->>'countered'<>'true' and");
 }
 if(name==='stage3_close_card'){
  s=r(s,"and c#>>'{stage4,counterEffective}'='true' then","and parent#>'{g3,force}' is null and c#>>'{stage4,counterEffective}'='true' then");
  s=r(s,"s:=jsonb_set(s,'{resolving}',(s->'resolving')-(c->>'card'));","if ml_p4g3.g3_part(c)='1' then return s||jsonb_build_object('_closed',c);end if;s:=jsonb_set(s,'{resolving}',(s->'resolving')-(c->>'card'));");
 }
 if(name==='p3g_dual_task'){
  s=r(s,"original_queue jsonb;","original_queue jsonb;g3 boolean;");
  s=r(s,"firstn#>>'{g,copy}'='1' and","ml_p4g3.g3_part(firstn)='1' and");
  s=r(s,"s:=ml_p4g3.p3g_close_card(s);firstn:=","s:=ml_p4g3.stage3_close_card(s);firstn:=");
  s=r(s,"ml_p4g3.stage3_task('g-repeat-card',","ml_p4g3.stage3_task(case when firstn#>>'{g3,copy}'='1' then 'g3-repeat-card' else 'g-repeat-card' end,");
  s=r(s,"if t->>'action'<>'g-repeat-card'","if t->>'action' not in ('g-repeat-card','g3-repeat-card')");
  s=r(s,"firstn:=t->'data';a:=","g3:=t->>'action'='g3-repeat-card';firstn:=t->'data';a:=");
  s=r(s,"parent->'serial'<>firstn->'responseTo' or not ml_p4g3.p3g_card_target_allowed","parent->'serial'<>firstn->'responseTo' or (g3 and parent->>'countered'='true') or not ml_p4g3.p3g_card_target_allowed");
  s=r(s,"ml_p4g3.g1_close(s,firstn),firstn,true","ml_p4g3.g1_close(s,firstn,true),firstn,true");
  s=r(s,"jsonb_array_elements(firstn#>'{g,targets}')","jsonb_array_elements(case when g3 then firstn->'targets' else firstn#>'{g,targets}' end)");
  s=r(s,"at,(firstn->>'responseTo')::int);","at,(firstn->>'responseTo')::int,null,case when g3 then jsonb_build_object('copy',2,'root',firstn#>'{g3,root}') end);");
  s=r(s,"c:=jsonb_set(c,'{g,copy}','2');","if not g3 then c:=jsonb_set(c,'{g,copy}','2');end if;");
  s=r(s,"coalesce(firstn->'stage4','{}')-array['counterEffective','counterOffered','guessDie','officeExempt']","coalesce(firstn->'stage4','{}')-array['counterEffective','counterOffered','guessDie','officeExempt']-case when g3 then 'dodge' else '_g3_noop' end");
  s=r(s,"||' 质数第二份'||","||case when g3 then ' 比较强势的技能：第二份' else ' 质数第二份' end||");
 }
 if(name==='stage3_handle_task_before_stage4'){
  s=r(s,"s:=jsonb_set(s,'{attack}','null');s:=ml_p4g3.finish","s:=jsonb_set(s,'{attack}','null');if ml_p4g3.g3_death_resolving(s) then return s;end if;s:=ml_p4g3.finish");
  s=r(s,"s:=ml_p4g3.stage3_record_combo(s,a,pending->>'definition');","if pending#>'{g3,death}' is null and pending#>>'{g3,copy}' is distinct from '2' then s:=ml_p4g3.stage3_record_combo(s,a,pending->>'definition');end if;");
 }
 if(name==='stage4_combat_task')s=r(s,"s:=ml_p4g3.stage3_record_combo(s,a,c->>'definition');","if c#>'{g3,death}' is null and c#>>'{g3,copy}' is distinct from '2' then s:=ml_p4g3.stage3_record_combo(s,a,c->>'definition');end if;");
 if(name==='p4d_attack_allowed')s=r(s,"'category','attack','group',","'category','attack','g3OriginCell',s#>'{cardStack,stack,-1,g3,origin}','group',");
 if(name==='stage3_relocate')s=r(s,"return s||jsonb_build_object('_relocationTasks',tasks);\nend",`if voluntary and not h_placement and coalesce(s->>'_eProbe','false')<>'true' and (not coalesce(cause->>'g3NoRedirect'='true',false) or cause->'source'=to_jsonb(a)) then
  s:=ml_p4g3.g3_add_swing(s,a,origin,jsonb_build_array(cell),d_kind,e_root);
  tasks:=tasks||(s->'_g3Swing');s:=s-'_g3Swing';
 end if;
 return s||jsonb_build_object('_relocationTasks',tasks);
end`);
 if(name==='settle_movement')s=r(s," s:=ml_p4g3.p3e_end_move(s);",` s:=ml_p4g3.p3e_end_move(s);
 if m<>'null'::jsonb and s->'players'->((s->>'active')::int)->>'character'='god-012' and s->'players'->((s->>'active')::int)->'cell'=m->'lastEmpty' and not coalesce(m->>'g3Redirected'='true',false) and not coalesce(m->>'g3SwingQueued'='true',false) then
  s:=jsonb_set(s,'{movement,g3SwingQueued}','true');
  s:=ml_p4g3.g3_add_swing(s,(s->>'active')::int,m->>'origin',(m->'path')-0,'move','move'||(m->>'gearRoot'));
  s:=ml_p4g3.p4a_append(s,s->'_g3Swing')-'_g3Swing';
 end if;`);

 if(name==='stage4_reserve_interrupt'){
  s=r(s,"quoted jsonb;reserved integer:=0;begin","quoted jsonb;reserved integer:=0;deferred boolean:=coalesce(cmd->>'sixBA'='true',false);begin");
  s=r(s,"p:=p||jsonb_build_object('ap',(p->>'ap')::int-(quoted->>'cost')::int,'hand',(p->'hand')-card);s:=ml_p4g3.put_player(s,a,p);s:=ml_p4g3.p3d_paid(s,a,(p->>'ap')::int+(quoted->>'cost')::int,(quoted->>'cost')::int);",`perform ml_p4g3.need(not(cmd ? 'sixBA') or jsonb_typeof(cmd->'sixBA')='boolean','比较强势的技能输入无效');
 perform ml_p4g3.need(cmd->>'highest' is distinct from 'true' and (not deferred or ml_p4g3.g3_can_six(s,a) and not ml_p4g3.g1_banned(s,a,'basic-017')),'当前不能发动比较强势的技能');
 if not deferred then s:=ml_p4g3.p3d_pay(s,a,(quoted->>'cost')::int);end if;
 p:=s->'players'->a||jsonb_build_object('hand',(p->'hand')-card);s:=ml_p4g3.put_player(s,a,p);`);
  s=r(s,"'effect',quoted->'effect','team',p->'team')))","'effect',quoted->'effect','team',p->'team')||case when deferred then jsonb_build_object('g3Cost',quoted->'cost') else '{}'::jsonb end)))");
  // One closing paren belongs to each of jsonb_build_array and jsonb_set.
  s=r(s,"else '{}'::jsonb end)));","else '{}'::jsonb end));");
  s=r(s,"||' 提交插队意图，支付'||(quoted->>'cost')||'AP，等待当前效果链结束',","||' 提交插队意图，'||case when deferred then '费用判定将在效果链结束后进行' else '支付'||(quoted->>'cost')||'AP，等待当前效果链结束' end,");
 }
 if(name==='stage4_begin_interrupt'){
  s=r(s,"boundary text;begin","boundary text;a integer;cost integer;six integer:=0;begin");
  s=r(s,"intent:=s#>'{stage4,interrupts,0}';s:=jsonb_set(s,'{stage4,interrupts}',(s#>'{stage4,interrupts}')-0);\n if not ml_p4g3.stage4_on_board(s,(intent->>'actor')::int) then",`intent:=s#>'{stage4,interrupts,0}';a:=(intent->>'actor')::int;cost:=(intent->>'g3Cost')::int;
 if not ml_p4g3.stage4_on_board(s,a) or cost is not null and ((s->'players'->a->>'ap')::int<cost or
  not ml_p4g3.stage4_location_card(s,a,'basic-017') or ml_p4g3.g1_banned(s,a,'basic-017') or s->'active'=to_jsonb(a) and
  s#>>array['stage3','breadBlocked',a::text]='true' and not ml_p4g3.g3_sea(s,a)) then
  s:=jsonb_set(s,'{stage4,interrupts}',(s#>'{stage4,interrupts}')-0);`);
  s=r(s," phase:=case when",` if cost is not null and ml_p4g3.g3_can_six(s,a) then
  s:=ml_p4g3.g3_six_roll(s,a,'basic-017','true');six:=(s->>'_g3Face')::int;s:=s-'_g3Face';
 end if;
 s:=jsonb_set(s,'{stage4,interrupts}',(s#>'{stage4,interrupts}')-0);
 if cost is not null then s:=ml_p4g3.p3d_pay(s,a,case when six=2 then 0 else cost end);end if;
 phase:=case when`);
  s=r(s,"));return s||jsonb_build_object('_interruptBegan',true);\nend","));return ml_p4g3.g3_commit_card(s,six)||jsonb_build_object('_interruptBegan',true);\nend");
 }
 if(name==='p3g_dual_task')s=r(s,"ml_p4g3.g3_part(firstn)='1' and (not",`ml_p4g3.g3_part(firstn)='1' and (firstn#>>'{g3,copy}' is distinct from '1' or firstn->>'definition'<>'basic-017' or firstn->>'countered'='true') and (not`);
 if(name==='stage4_interrupt_task')s=r(s," elsif t->>'action'='cleanup' then"," elsif t->>'action'='cleanup' then\n  if c#>>'{g3,copy}'='1' and c->>'countered'<>'true' then s:=jsonb_set(s,'{cardStack,stack,-1}',c#-'{g3,copy}');end if;");
 if(name==='p3g_dispatch')s=r(s," while s->>'phase'<>'over' loop"," while s->>'phase'<>'over' loop\n  exit when s#>>'{choice,kind}'='g3-barrage-continue' and s#>'{choice,id}' is distinct from previous#>'{choice,id}';");
 if(name==='p3g_dispatch_core')s=r(s,"s:=ml_p4g3.expire(s,deadline);changed:=true;end loop;","s:=ml_p4g3.expire(s,deadline);changed:=true;exit when s#>>'{choice,kind}'='g3-barrage-continue' and s#>'{choice,id}' is distinct from previous#>'{choice,id}';end loop;");
 if(name==='stage3_handle_task')s=r(s,"if t->>'action'='g3-redirect-offer'","if t->>'action' in ('g3-redirect-offer','g3-redirect-apply')");
 if(name==='classic_walk'){
  s=r(s,"if not resuming and jsonb_array_length(path)>0 then","if not resuming and s#>>'{movement,g3Offered}' is distinct from 'true' and jsonb_array_length(path)>0 then");
  s=r(s,"return ml_p4g3.g3_redirect_open(s,oct,redirect,at);","return ml_p4g3.g3_redirect_open(jsonb_set(s,'{movement,g3Offered}','true'),oct,redirect,at);");
 }
 if(['stage3_play_before_stage4','stage3_play'].includes(name))s=r(s,"s#>>array['stage3','breadBlocked',a::text]<>'true'","(s#>>array['stage3','breadBlocked',a::text]<>'true' or ml_p4g3.g3_sea(s,a))");
 if(name==='stage4_reserve_interrupt')s=r(s,"s#>>array['stage3','breadBlocked',a::text]<>'true'","(s#>>array['stage3','breadBlocked',a::text]<>'true' or ml_p4g3.g3_sea(s,a))");
 if(name==='pump'){
  s=s.replaceAll("coalesce(s#>>array['stage4','drawBlocked',a::text],'false')<>'true'","(coalesce(s#>>array['stage4','drawBlocked',a::text],'false')<>'true' or ml_p4g3.g3_sea(s,a))");
  s=r(s,"s#>array['stage3','h','frozenBy',a::text]<>'null'::jsonb then","s#>array['stage3','h','frozenBy',a::text]<>'null'::jsonb and not ml_p4g3.g3_sea(s,a) then");
 }
 if(name==='p3h_active_blocker')s=r(s,"and ml_p4g3.stage4_on_board(s,a)","and ml_p4g3.stage4_on_board(s,a) and not ml_p4g3.g3_sea(s,a)");
 if(name==='stage4_combat_task'){
  s=r(s,"targets:=ml_p4g3.stage4_map_targets(s,c);boosted","targets:=ml_p4g3.stage4_map_targets(s,c);select coalesce(jsonb_agg(v order by n),'[]') into targets from jsonb_array_elements(targets) with ordinality q(v,n) where ml_p4g3.p4d_damage_allowed(s,jsonb_build_object('target',v,'source',c->'actor','category','attack','group',false,'g3OriginCell',c#>'{g3,origin}'));boosted");
 }

 if(name==='g2_recheck_card')s=r(s,"if jsonb_array_length(coalesce(c#>'{g2,recheck}','[]'))=0 or not ml_p4g3.stage4_on_board(s,a)", "if (jsonb_array_length(coalesce(c#>'{g2,recheck}','[]'))=0 and c#>>'{g3,recheck}' is distinct from 'true') or not ml_p4g3.stage4_on_board(s,a) or c#>'{g3,death}' is not null");
 if(name==='stage3_handle_task_before_stage4')s=r(s," if action='continue' then s:=ml_p4g3.p4c_card_start(s);"," if action='continue' then if pending#>>'{g3,recheck}'='true' then s:=ml_p4g3.g2_recheck_card(s);end if;s:=ml_p4g3.p4c_card_start(s);");
 if(name==='p4d_card_hits'){
  s=r(s,"and not(h ? 'originCard') then","and coalesce(h->>'reflected','false')<>'true' then");
  s=r(s,"case when c#>'{g3,origin}' is not null then","case when c#>'{g3,origin}' is not null and h->'source'=c->'actor' and coalesce(h->>'extra','false')<>'true' and coalesce(h->>'reflected','false')<>'true' then");
  s=r(s,"and h->'source'=c->'actor' then jsonb_build_object('g2Source'","and h->'source'=c->'actor' and coalesce(h->>'extra','false')<>'true' and coalesce(h->>'reflected','false')<>'true' then jsonb_build_object('g2Source'");
 }
 if(name==='stage3_revival_cells')s=r(s," or not ml_p4g3.classic_native(s,a) or not ml_p4g3.stage4_board_water(s,c->>'id',a)", " or ml_p4g3.g3_flooded(s) or not ml_p4g3.classic_native(s,a) or not ml_p4g3.stage4_board_water(s,c->>'id',a)");
 if(name==='playtest_flood')s=r(s,"jsonb_build_object('owner',owner,'effect',effect));","jsonb_build_object('owner',owner,'effect',effect));if ml_p4g3.g3_flooded(s) then return s||jsonb_build_object('_shoreTasks','[]'::jsonb);end if;");
 if(name==='stage4_map_task')s=r(s,"if action='board-shore' then select","if action='board-shore' and ml_p4g3.g3_flooded(s) then return s||jsonb_build_object('_boardHandled',true);end if;if action='board-shore' then select");
 if(name==='stage4_map_task'||name==='stage4_map_effect'){
  const anchor="if ml_p4g3.stage4_on_board(s,target) and ml_p4g3.game_data(s,'map')#>>array[s#>>array['players',target::text,'cell'],'region']=c#>>'{stage4,region}'";
  if(s.includes(anchor))s=r(s,anchor,"if not ml_p4g3.g3_flooded(s) and ml_p4g3.stage4_on_board(s,target) and ml_p4g3.game_data(s,'map')#>>array[s#>>array['players',target::text,'cell'],'region']=c#>>'{stage4,region}'");
 }
 if(name==='stage4_combat_gear'||name==='p3g_combat_gears')s=r(s,"where ml_p4g3.stage4_equipment_definition(s,v#>>'{}')=definition","where not (ml_p4g3.g3_flooded(s) and definition in ('basic-063','basic-064')) and ml_p4g3.stage4_equipment_definition(s,v#>>'{}')=definition");
 if(name==='stage3_mount_blocked'){
  s=r(s,"select not ml_p4g3.p3f_can_move(s,a) or","select not ml_p4g3.g3_sea(s,a) and (not ml_p4g3.p3f_can_move(s,a) or");
  s=r(s,"c where (case when s->>'version'","c where not(ml_p4g3.g3_flooded(s) and ml_p4g3.stage4_equipment_definition(s,c#>>'{}') in ('basic-063','basic-064')) and (case when s->>'version'");
  s=r(s,"='机械猴子')) $$;","='机械猴子'))) $$;");
 }
 if(name==='p3g_card_choose')s=r(s,"p3g_die(s,'好奇怪哦',a)","p3g_die(s,'好奇怪哦',a,'judgment')");
 if(name==='p3h_ren_task')s=r(s,"p3g_owned_die(s,'化学金牌教练对方',target)","p3g_owned_die(s,'化学金牌教练对方',target,'contest')");
 if(name==='p3g_dispatch_step'){
  s=r(s,"perform ml_p4g3.need(w->'jerry'=c->'actor','灾厄洪流来源无效');",`perform ml_p4g3.need(w->'jerry'=c->'actor' and w->>'rollClass'='judgment' and ml_p4g3.g3_jerry(s,(w->>'owner')::int)=a,'灾厄洪流权威骰来源无效');
  if not timeout then perform ml_p4g3.need(not exists(select 1 from jsonb_object_keys(cmd) k where k not in ('id','revision','actor','type','choice','option')),'灾厄洪流点数须1—6');end if;`);
 }

 return s;
}
