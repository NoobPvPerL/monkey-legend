import assert from 'node:assert/strict';
const replace=(s,a,b)=>{assert(s.includes(a),'Missing D patch '+a.slice(0,140));return s.replaceAll(a,()=>b);};
function cardDamageCalls(s){const marker='ml_p4d.damage(s,';let at=0;while((at=s.indexOf(marker,at))>=0){const start=at+marker.length;let i=start,depth=1,quoted=false;for(;i<s.length;i++){if(s[i]==="'"){if(quoted&&s[i+1]==="'"){i++;continue;}quoted=!quoted;continue;}if(quoted)continue;if(s[i]==='(')depth++;if(s[i]===')'){depth--;if(depth===0)break;}if(s[i]===','&&depth===1)break;}assert(i<s.length,'Balanced card damage');const expr=s.slice(start,i),wrapped="ml_p4d.p4d_card_hits(s,s#>'{cardStack,stack,-1}',"+expr+')';s=s.slice(0,start)+wrapped+s.slice(i);at=start+wrapped.length;}return s;}
// D2: attach only to losses originating from a committed card. A later terrain
// payment or a role transfer cannot inherit whichever card happens to be on top.
function patchBath(name,s){
 // The easy branch uses the shared numeric variable only for a die (1 or
 // an integer _roll); do not coerce any other branch's fractional resources.
 if(name==='choose_before_stage4'){
  s=replace(s,"ml_p4d.stage3_counter_card(s,a,cmd->>'accept'='true' and not timeout,at,amount)",
   "ml_p4d.stage3_counter_card(s,a,coalesce(cmd->>'accept'='true',false) and not timeout,at,amount::int)");
 }
 // Seat 0 may be asked to leave the academy. Do not project its private destination to spectators.
 if(name==='watch_view'){
  s=replace(s,"elsif g->'choice'<>'null'::jsonb then",`elsif g#>>'{choice,kind}' in ('board-tax','forced-card','course-leave') then
   g:=jsonb_set(g,'{choice}',jsonb_build_object('id',g#>'{choice,id}','kind',g#>'{choice,kind}','actor',g#>'{choice,actor}','deadline',g#>'{choice,deadline}','source',g#>'{choice,source}'));
  elsif g->'choice'<>'null'::jsonb then`);
 }
 if(name==='stage4_map_targets'){
  // basic-009 resolves the hit separately (including any gear windows).
  s=replace(s,'where ml_p4d.stage4_on_board(s,',`where (c->>'definition'='basic-009' or ml_p4d.p4d_recipient(s,c,(v#>>'{}')::int)) and ml_p4d.stage4_on_board(s,`);
 }
 if(name==='stage4_counter_task'){
  s=replace(s,"elsif action='stage4-deliver' then\n  a:=(t->>'actor')::int;if ml_p4d.stage3_alive(s,a) then",
   "elsif action='stage4-deliver' then\n  a:=(t->>'actor')::int;if ml_p4d.stage4_on_board(s,a) and ml_p4d.p4d_recipient(s,c,a) then");
 }
 if(name==='choose'){
  // Do not return from choose: the shared validator, timeout, pump and clock
  // paths still apply even when a saved payment has been cancelled.
  s=replace(s,"elsif c->>'kind'='forced-card' then",`elsif c->>'kind'='forced-card' then
  parent:=s#>'{cardStack,stack,-1}';
  perform ml_p4d.need(coalesce(parent->'serial'=c#>'{data,serial}' and parent->'actor'=c->'source'
   and parent->'targets' @> jsonb_build_array(a) and parent->>'definition' in ('basic-011','basic-012','basic-014'),false),'交牌来源已过期');
  if ml_p4d.p4d_recipient(s,parent,a) then`);
  const hit="jsonb_build_array(jsonb_build_object('target',a,'amount',1,'source',c->'source','category','attack','directHp',true))";
  s=replace(s,'ml_p4d.damage(s,'+hit+')','ml_p4d.damage(s,ml_p4d.p4d_card_hits(s,parent,'+hit+'))');
  s=replace(s,"elsif card is not null and card<>'' and not timeout then","end if;\n elsif card is not null and card<>'' and not timeout then");
 }
 if(name==='p3g_equipment_task'){
  s=replace(s,"if action='g-paired-transfer' then",`if action='g-paired-transfer' then
  if ml_p4d.p4d_loss_cleared(s,(data->>'source')::int,ml_p4d.p4d_transfer_root(s,t)) then return s||jsonb_build_object('_gEquipmentHandled',true);end if;`);
  s=replace(s,"jsonb_build_object('source',target,'gear',g)","jsonb_build_object('source',target,'gear',g,'cardSerial',coalesce(c#>'{p4d,root}',c->'serial'))");
 }
 if(name==='stage4_map_task'){
  s=replace(s,"idx text;begin","idx text;pay_root integer;begin");
  for(const mode of ['lmm','tribute'])s=replace(s,`jsonb_build_object('mode','${mode}')`,`jsonb_build_object('mode','${mode}','cardSerial',coalesce(c#>'{p4d,root}',c->'serial'))`);
  s=replace(s,"elsif action='board-pay' then if ml_p4d.stage4_on_board(s,a) then",`elsif action='board-pay' then
  pay_root:=ml_p4d.p4d_payment_root(s,t);
  if ml_p4d.stage4_on_board(s,a) and not ml_p4d.p4d_loss_cleared(s,a,pay_root) then`);
  s=replace(s,"jsonb_build_object('mode',t#>'{data,mode}')","jsonb_strip_nulls(jsonb_build_object('mode',t#>'{data,mode}','cardSerial',pay_root))");
  s=replace(s,"t#>>'{data,mode}',null,false)","t#>>'{data,mode}',null,false,pay_root)");
 }
 if(name==='stage4_map_choose'){
  s=replace(s,"jobs jsonb;begin","jobs jsonb;pay_root integer;begin");
  s=replace(s,"elsif kind='board-tax' then",`elsif kind='board-tax' then
  pay_root:=ml_p4d.p4d_payment_root(s,choice);
  if ml_p4d.p4d_loss_cleared(s,a,pay_root) then return s;end if;`);
  s=replace(s,"mode,card,ap);","mode,card,ap,pay_root);");
 }
 if(name==='stage4_pay'){
  s=replace(s,'pay_ap boolean)','pay_ap boolean,pay_root integer default null)');
  s=replace(s,"'source',owner,'category','attack','directHp',true)","'source',owner,'category','attack','directHp',true)||case when pay_root is null then '{}'::jsonb else jsonb_build_object('cardSerial',pay_root) end");
 }
 return s;
}
export function patchP4D(name,raw){let s=raw;
 // watch_view starts from seat 0, which may be the west-carry chooser.
 if(name==='watch_view')s=replace(s,"if g->'choice'<>'null'::jsonb then",`if g#>>'{choice,kind}'='west-carry' then
   g:=jsonb_set(g,'{choice}',jsonb_build_object('id',g#>'{choice,id}','kind',g#>'{choice,kind}','actor',g#>'{choice,actor}','deadline',g#>'{choice,deadline}'));
  elsif g->'choice'<>'null'::jsonb then`);
 if(['p3_potato_cells','p3g_cube_cells','p3h_leap_cells','p4c_run_cells'].includes(name))s=replace(s,'where ',"where ml_p4d.p4d_teleport_allowed(s,a,c->>'id') and ");
 if(name==='stage3_locations')s=replace(s,'where ml_p4d.stage3_can_enter',"where ml_p4d.p4d_teleport_allowed(s,a,c#>>'{}') and ml_p4d.stage3_can_enter");
 if(name==='p4c_run'||name==='p3h_leap_move')s=replace(s,'ml_p4d.stage3_relocate(s,a,cell,true)','ml_p4d.stage3_relocate(s,a,cell,true,true,\'teleport\')');
 if(name==='p3g_cube_move')s=replace(s,"ml_p4d.stage3_relocate(s,a,cmd->>'cell',true)","ml_p4d.stage3_relocate(s,a,cmd->>'cell',true,true,'teleport')");
 if(name==='stage4_equipment_skill'){
  s=replace(s,"ml_p4d.stage4_board_empty(s,a,(ml_p4d.p3h_gear_watch(s,a,v#>>'{}')->>'previous')", "ml_p4d.p4d_teleport_allowed(s,a,(ml_p4d.p3h_gear_watch(s,a,v#>>'{}')->>'previous')) and ml_p4d.stage4_board_empty(s,a,(ml_p4d.p3h_gear_watch(s,a,v#>>'{}')->>'previous')");
  s=replace(s,"ml_p4d.stage4_board_empty(s,a,watch->>'previous'", "ml_p4d.p4d_teleport_allowed(s,a,watch->>'previous') and ml_p4d.stage4_board_empty(s,a,watch->>'previous'");
  s=replace(s,"cell<>p->>'cell' and ml_p4d.stage4_board_empty", "cell<>p->>'cell' and ml_p4d.p4d_teleport_allowed(s,a,cell) and ml_p4d.stage4_board_empty");
  s=replace(s,"ml_p4d.stage3_relocate(s,a,watch->>'previous',true)","ml_p4d.stage3_relocate(s,a,watch->>'previous',true,true,'teleport')");s=replace(s,'ml_p4d.stage3_relocate(s,a,cell,true)',"ml_p4d.stage3_relocate(s,a,cell,true,true,'teleport')");
 }
 if(name==='stage4_actions'){s=replace(s,"ml_p4d.stage4_board_empty(s,a,record->>'previous'", "ml_p4d.p4d_teleport_allowed(s,a,record->>'previous') and ml_p4d.stage4_board_empty(s,a,record->>'previous'");s=replace(s,"where v->>'id'<>p->>'cell'", "where ml_p4d.p4d_teleport_allowed(s,a,v->>'id') and v->>'id'<>p->>'cell'");}
 if(name==='p3g_equipment_actions')s=replace(s,"ml_p4d.stage4_board_empty(s,a,record->>'previous'", "ml_p4d.p4d_teleport_allowed(s,a,record->>'previous') and ml_p4d.stage4_board_empty(s,a,record->>'previous'");
 if(name==='stage4_tea_targets')s=replace(s,'where ml_p4d.p3g_card_target_allowed',"where ml_p4d.p4d_attack_allowed(s,a,(q->>'seat')::int,'basic-002') and ml_p4d.p3g_card_target_allowed");
 if(name==='p3h_respect_cells'||name==='p3h_ren_expel_cells')s=replace(s,'or not ml_p4d.stage4_board_empty(s,target,cell',"or not ml_p4d.p4d_teleport_allowed(s,target,cell) or not ml_p4d.stage4_board_empty(s,target,cell");
 if(name==='p3h_leap_choose')s=replace(s,'ml_p4d.stage3_relocate(s,target,cell,false,false)',"ml_p4d.stage3_relocate(s,target,cell,false,false,'teleport')");
 if(name==='p3h_ren_choose')s=replace(s,'ml_p4d.stage3_relocate(s,target,cell,false,false)',"ml_p4d.stage3_relocate(s,target,cell,false,false,case when kind='h-ren-expel' then 'teleport' else 'move' end)");
 if(name==='p3f_task'){s=replace(s,"where v->>'region'=ml_p4d.version_catalog", "where ml_p4d.p4d_teleport_allowed(s,a,v->>'id') and v->>'region'=ml_p4d.version_catalog");s=replace(s,"ml_p4d.p3e_relocate(s,a,cell,false,true,true,a,data->>'root')", "ml_p4d.p3e_relocate(s,a,cell,false,true,true,a,data->>'root',case when action='f-home' then 'teleport' else 'move' end)");}
 if(name==='p3g_dispatch_core')s=replace(s,'ml_p4d.stage3_relocate(s,a,cell,true)','ml_p4d.stage3_relocate(s,a,cell,true,true,\'teleport\')');
 if(name==='stage4_map_task')s=replace(s,"where ml_p4d.stage4_board_empty(s,target,candidate->>'id'", "where ml_p4d.p4d_teleport_allowed(s,target,candidate->>'id') and ml_p4d.stage4_board_empty(s,target,candidate->>'id'");
 if(name==='stage4_map_choose')s=replace(s,"ml_p4d.stage3_relocate(s,(choice->>'source')::int,cell,false)","ml_p4d.p3e_relocate(s,(choice->>'source')::int,cell,false,true,true,a,ml_p4d.p3e_root(s),'teleport')");
 // The victim, not the gear owner, must qualify. Recheck even for saved choices.
 if(name==='stage4_combat_task')s=replace(s,"where v->>'region' in ('云上学府','高唐农场') and ml_p4d.stage4_board_empty", "where v->>'region' in ('云上学府','高唐农场') and ml_p4d.p4d_teleport_allowed(s,target,v->>'id') and ml_p4d.stage4_board_empty");
 if(name==='stage4_combat_choose'){
  s=replace(s,"c->'cells' ? (cmd->>'cell') and ml_p4d.stage4_board_empty(s,target", "c->'cells' ? (cmd->>'cell') and ml_p4d.p4d_teleport_allowed(s,target,cmd->>'cell') and ml_p4d.stage4_board_empty(s,target");
  s=replace(s,"ml_p4d.stage3_relocate(s,target,cmd->>'cell',false)", "ml_p4d.p3e_relocate(s,target,cmd->>'cell',false,true,true,a,ml_p4d.p3e_root(s),'teleport')");
 }
 // Filter both swap destinations at preview, before spending and before a second copy.
 // e-swap below repeats these guards on resume and checks both resolved destinations.
 if(name==='stage3_actions')s=replace(s,"(q->>'seat')::int<>a and not ml_p4d.stage3_mount_blocked(s,a) and ml_p4d.stage3_empty_entry", "(q->>'seat')::int<>a and ml_p4d.p4d_teleport_allowed(s,a,q->>'cell') and ml_p4d.p4d_teleport_allowed(s,(q->>'seat')::int,p->>'cell') and not ml_p4d.stage3_mount_blocked(s,a) and ml_p4d.stage3_empty_entry");
 if(name==='stage3_play_before_stage4')s=replace(s,"ml_p4d.p3g_card_target_allowed(s,a,(targets->>0)::int,'basic-016') and jsonb_array_length(targets)=1", "ml_p4d.p3g_card_target_allowed(s,a,(targets->>0)::int,'basic-016') and jsonb_array_length(targets)=1 and ml_p4d.p4d_teleport_allowed(s,a,s#>>array['players',targets->>0,'cell']) and ml_p4d.p4d_teleport_allowed(s,(targets->>0)::int,p->>'cell')");
 if(name==='p3g_repeat_legal')s=replace(s,"if definition='basic-016' then return target<>a", "if definition='basic-016' then return target<>a and ml_p4d.p4d_teleport_allowed(s,a,s#>>array['players',target::text,'cell']) and ml_p4d.p4d_teleport_allowed(s,target,s#>>array['players',a::text,'cell'])");
 if(name==='p3e_task'){
  s=replace(s,"if action='e-swap' then if not", "if action='e-swap' then if not ml_p4d.p4d_teleport_allowed(s,a,s#>>array['players',target::text,'cell']) or not ml_p4d.p4d_teleport_allowed(s,target,s#>>array['players',a::text,'cell']) then return s;end if;if not");
  s=replace(s,'if first_cell is null or second_cell is null or first_cell=second_cell',"if first_cell is null or second_cell is null or not ml_p4d.p4d_teleport_allowed(s,a,first_cell) or not ml_p4d.p4d_teleport_allowed(s,target,second_cell) or first_cell=second_cell");
  s=replace(s,'ml_p4d.p3e_relocate(s,a,first_cell,true,true,true,a,root)',"ml_p4d.p3e_relocate(s,a,first_cell,true,true,true,a,root,'teleport')");
  s=replace(s,'ml_p4d.p3e_relocate(s,target,second_cell,false,true,true,a,root)',"ml_p4d.p3e_relocate(s,target,second_cell,false,true,true,a,root,'teleport')");
  s=replace(s,"if action='e-elbow' then if not", "if action='e-elbow' then if not ml_p4d.p4d_teleport_allowed(s,a,s#>>array['players',target::text,'cell']) then return s;end if;if not");
  s=replace(s,'ml_p4d.p3e_relocate(s,a,origin,true,true,true,a,root)',"ml_p4d.p3e_relocate(s,a,origin,true,true,true,a,root,'teleport')");
  const start=s.indexOf("if action='e-swap'"),end=s.indexOf("if action='e-elbow'",start);assert(start>=0&&end>start);s=s.slice(0,start)+s.slice(start,end).replace('jsonb_build_array(t),root);','jsonb_build_array(t),root,s#>>array[\'players\',a::text,\'cell\']);')+s.slice(end).replace('jsonb_build_array(t),root);','jsonb_build_array(t),root,data->>\'cell\');');
 }
 if(name==='classic_environment')s=replace(s,'amount:=ml_p4d.p4a_environment(s,a,case when danger then power(2,least(30,streak-1))::int else 0 end);',"amount:=ml_p4d.p4d_environment(s,a,ml_p4d.p4a_environment(s,a,case when danger then power(2,least(30,streak-1))::int else 0 end));");
 if(['stage3_handle_task_before_stage4','stage3_handle_task','stage4_combat_task','stage4_counter_task','stage4_map_task','p3g_food_apply'].includes(name))s=cardDamageCalls(s);
 if(['targets','stage3_monkey_targets','stage3_elbow_targets'].includes(name))s=s.replace('function ml_p4d.'+name+'(','function ml_p4d.p4d_'+name+'_base(');
 if(name==='stage3_begin_card')s=replace(s,"if ml_p4d.p3g_prime(s,a)","pending:=pending||jsonb_build_object('p4d',jsonb_build_object('root',pending->'serial'));if ml_p4d.p3g_prime(s,a)");
 if(name==='p3g_dual_task')s=replace(s,"c:=jsonb_set(c,'{g,copy}','2');","c:=jsonb_set(c,'{g,copy}','2');if firstn ? 'p4d' then c:=c||jsonb_build_object('p4d',firstn->'p4d');end if;");
 if(name==='stage3_available_targets')s=replace(s,'where ml_p4d.stage3_alive',"where ml_p4d.p4d_recipient(s,pending,(t#>>'{}')::int) and (pending->'responseTo'<>'null'::jsonb or ml_p4d.p4d_attack_allowed(s,(pending->>'actor')::int,(t#>>'{}')::int,pending->>'definition')) and ml_p4d.stage3_alive");
 if(name==='stage4_targets')s=replace(s,'where ml_p4d.p3g_card_target_allowed',"where ml_p4d.p4d_attack_allowed(s,a,(p->>'seat')::int,split_part(card,'#',1)) and ml_p4d.p3g_card_target_allowed");
 if(name==='p3f_skill'||name==='p3e_task')s=s.replaceAll("'amount',1,'source',a,'category','response')","'amount',1,'source',a,'category','response','group',true)");
 if(name==='stage4_equipment_task')s=replace(s,"'amount',1,'source',a,'category','response'", "'amount',1,'source',a,'category','response','group',true");
 if(['p4a_initialize','p4a_valid','p4a_course_pick','validate_draft'].includes(name))s=s.replaceAll("'course-001','course-002','course-003','course-004','course-005','course-006'","'course-001','course-002','course-003','course-004','course-005','course-006','course-007','course-008'");
 if(['p4a_course_offer','validate_draft'].includes(name))s=s.replaceAll('["course-001","course-002","course-003","course-004","course-005","course-006","none"]','["course-001","course-002","course-003","course-004","course-005","course-006","course-007","course-008","none"]');
 if(name==='p4a_initialize')s=replace(s,'for a in 0..3 loop s:=',`s:=jsonb_set(s,'{p4,d}',jsonb_build_object('commuteUsedAt','[-1,-1,-1,-1]'::jsonb,'bathReadyAt','[0,0,0,0]'::jsonb,'washThroughSerial','[0,0,0,0]'::jsonb,'consents','{}'::jsonb,'pendingConsent',null));for a in 0..3 loop s:=`);
 if(name==='p4a_valid')s=replace(s,'if not ml_p4d.p4c_valid(s)','if not ml_p4d.p4d_valid(s) then return false;end if;if not ml_p4d.p4c_valid(s)');
 if(name==='p4a_actions'||name==='p4a_public')s=s.replace('function ml_p4d.'+name+'(','function ml_p4d.'+name.replace('p4a_','p4c_')+'_base(');
 if(name==='p3g_dispatch_core')s=replace(s,'ml_p4d.p4c_course(s,cmd,at)','ml_p4d.p4d_course(s,cmd,at)');
 if(name==='stage3_handle_task')s=s.replace(/\bbegin\b/i,"begin if t->>'action'='carry' then return ml_p4d.p4d_carry_task(s,t,at);end if;if t->>'action'='p4d-consent' then return ml_p4d.p4d_task(s,t,at);end if;");
 // Keep choice validation and the common pump/resume path around D's carry logic.
 if(name==='choose_before_stage4'){
  const branch=/^ when 'west-carry' then if target is not null then .*?end if;$/gm;
  assert.equal(s.match(branch)?.length,1,'Expected one west-carry branch');
  s=s.replace(branch," when 'west-carry' then s:=ml_p4d.p4d_carry_choose(s,cmd);");
 }
 if(name==='playtest_role_choice')s=replace(s,"('course-run','course-rescue','course-refresh')","('course-leave','course-run','course-rescue','course-refresh')");
 if(name==='choose')s=s.replace(/\bbegin\b/i,"begin if c->>'kind'='course-leave' then perform ml_p4d.need(cmd->'choice'=c->'id' and (cmd->>'actor')::int=(c->>'actor')::int,'选择窗口已过期');s:=ml_p4d.p4d_choose(s,cmd,timeout);if timeout then s:=ml_p4d.emit(s,'timeout',ml_p4d.name(s,(c->>'actor')::int)||' 选择超时：'||(c->>'kind'));end if;s:=s||jsonb_build_object('choice',null,'phase','resolving');s:=ml_p4d.pump(s,at);if s->'choice'='null'::jsonb and s->'queue'='[]'::jsonb and s->>'phase'='resolving' and s->'movement'='null'::jsonb and ml_p4d.stage3_alive(s,(s->>'active')::int) then s:=ml_p4d.resume(jsonb_set(s,'{phase}','\"action\"'),at);end if;return s;end if;");
 if(name==='p3e_start')s=s.replace(/\bbegin\b/i,"begin s:=jsonb_set(s,'{p4,d,consents}','{}');");
 if(name==='p3e_gate'){s=replace(s,'resume jsonb,root text)','resume jsonb,root text,cell text default null,voluntary boolean default false)');s=replace(s,"if not ml_p4d.p3e_enabled(s)","if source is distinct from target then declare d_gate jsonb:=ml_p4d.p4d_consent_gate(s,target,source,resume,root,false,cell,voluntary);begin if d_gate is not null then return d_gate;end if;end;end if;if not ml_p4d.p3e_enabled(s)");}
 if(name==='stage4_prepare_hit')s=s.replace(/\bbegin\b/i,"begin if not ml_p4d.p4d_damage_allowed(s,h) then return s||jsonb_build_object('_hit',null);end if;");
 if(name==='stage3_relocate'){
  s=replace(s,'carry boolean default true)','carry boolean default true,d_kind text default \'move\')');
  s=replace(s,'if origin=cell or voluntary and ml_p4d.stage3_mount_blocked(s,a)',"if origin=cell or voluntary and ml_p4d.stage3_mount_blocked(s,a) or not ml_p4d.p4d_teleport_allowed(s,a,cell,d_kind)");
  s=replace(s,"s:=ml_p4d.p3f_move_gate(s,a,cell,coalesce((s->>'_fPlacement')::boolean,false),e_root);",`if not h_placement and not ml_p4d.p3f_preview_move(s,a,cell) then return (s-'_eCause'-'_fPlacement')||jsonb_build_object('_relocationTasks',tasks);end if;e_gate:=ml_p4d.p4d_consent_gate(s,a,e_source,jsonb_build_array(ml_p4d.stage3_task('e-relocate',jsonb_build_object('actor',a,'data',jsonb_build_object('cell',cell,'voluntary',voluntary,'carry',carry,'reactive',coalesce(s->>'_gearReactiveSkip','false')<>'true','source',e_source,'root',e_root,'kind',d_kind)))),e_root,h_placement,cell,voluntary);if e_gate is not null then return (s-'_eCause'-'_fPlacement')||jsonb_build_object('_relocationTasks',e_gate);end if;s:=ml_p4d.p3f_move_gate(s,a,cell,coalesce((s->>'_fPlacement')::boolean,false),e_root);`);
  s=s.replaceAll("'source',e_source,'root',e_root)))),e_root)","'source',e_source,'root',e_root,'kind',d_kind)))),e_root)");
  s=replace(s,'e_root);if e_gate is not null then return s||', 'e_root,cell,voluntary);if e_gate is not null then return s||');
  s=s.replaceAll("'source',e_source,'root',e_root)))),e_root,h_placement", "'source',e_source,'root',e_root,'kind',d_kind)))),e_root,h_placement");
  s=replace(s,"'actor',a,'data',snapshots)","'actor',a,'data',jsonb_build_object('snapshots',snapshots,'kind',d_kind))");
 }
 if(name==='p3e_relocate'){s=replace(s,'source integer,root text)','source integer,root text,d_kind text default \'move\')');s=replace(s,'ml_p4d.stage3_relocate(s,a,cell,voluntary,carry)','ml_p4d.stage3_relocate(s,a,cell,voluntary,carry,d_kind)');}
 if(name==='p3e_task')s=replace(s,"(data->>'reactive')::boolean,source,root)","(data->>'reactive')::boolean,source,root,coalesce(data->>'kind','move'))");
 return patchBath(name,s);
}
