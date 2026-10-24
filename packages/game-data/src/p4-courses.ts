// Owner-approved P4 A definitions; original card transcriptions remain immutable.
export const P4_A_RULE_VERSION='web-v0.1.21' as const;
export const P4_B_RULE_VERSION='web-v0.1.22' as const;
export const hasP4BRules=(version:string|undefined)=>version===P4_B_RULE_VERSION;
export const hasP4ARules=(version:string|undefined)=>version===P4_A_RULE_VERSION||hasP4BRules(version);
export const P4_A_COURSE_IDS=['course-001','course-005'] as const;
export const P4_B_COURSE_IDS=['course-001','course-002','course-003','course-005'] as const;
export type CourseId=typeof P4_B_COURSE_IDS[number];
export const courseIdsForVersion=(version:string|undefined):readonly CourseId[]=>hasP4BRules(version)?P4_B_COURSE_IDS:hasP4ARules(version)?P4_A_COURSE_IDS:[];
export const isCourseId=(v:unknown,version:string=P4_B_RULE_VERSION):v is CourseId=>courseIdsForVersion(version).some(id=>id===v);
export const P4_A_COURSES={
 'course-001':{id:'course-001',name:'大逼兜',kind:'active',cost:2,cooldown:2,source:'assets/cards/选修课/大逼兜.jpg',text:'自己自由行动2AP，斩杀全图其他在图存活且当前HP不超过有限上限一半的角色。直接淘汰且不能普通复活；成功可判定，1—3立刻刷新。冷却至自己第二次个人开始。'},
 'course-005':{id:'course-005',name:'十佳学子',kind:'passive',cost:null,cooldown:null,source:'assets/cards/选修课/十佳学子.jpg',text:'常驻：手牌上限+1、有限生命上限+1但当前HP不加；普通AP补点门槛6、跑者补足7、晓虫截流线8。毒圈／轰炸伤害减半，仍保留连续累计。'}
} as const;

export const P4_B_COURSES={...P4_A_COURSES,
 'course-002':{id:'course-002',name:'红温',kind:'active',cost:2,cooldown:2,source:'assets/cards/选修课/红温.jpg',text:'自由行动2AP，出伤×1.5，按对他人最终实际失血×2治疗自己（含队友；排除自伤、环境、反射）。持续至自己下次个人开始，第二次个人开始冷却结束；免疫、封顶与治疗限制照常。'},
 'course-003':{id:'course-003',name:'军训',kind:'active',cost:2,cooldown:2,source:'assets/cards/选修课/军训.jpg',text:'自由行动2AP，动态攻击范围内敌人出伤减半、自己受伤减半（含毒炸）。持续至自己下次个人开始，第二次开始冷却结束；多重范围削弱不叠加，课程倍率统一向上取0.5，完全免疫仍0。'}
} as const;
export const coursesForVersion=(version:string)=>hasP4BRules(version)?P4_B_COURSES:P4_A_COURSES;
