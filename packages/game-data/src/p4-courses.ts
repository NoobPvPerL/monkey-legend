import {hasP4G0Rules} from './p4-gods';
// Owner-approved P4 A definitions; original card transcriptions remain immutable.
export const P4_A_RULE_VERSION='web-v0.1.21' as const;
export const P4_B_RULE_VERSION='web-v0.1.22' as const;
export const P4_C_RULE_VERSION='web-v0.1.23' as const;
export const P4_D_RULE_VERSION='web-v0.1.24' as const;
export const hasP4DRules=(version:string|undefined)=>version===P4_D_RULE_VERSION||hasP4G0Rules(version);
export const hasP4CRules=(version:string|undefined)=>version===P4_C_RULE_VERSION||hasP4DRules(version);
export const hasP4BRules=(version:string|undefined)=>version===P4_B_RULE_VERSION||hasP4CRules(version);
export const hasP4ARules=(version:string|undefined)=>version===P4_A_RULE_VERSION||hasP4BRules(version);
export const P4_A_COURSE_IDS=['course-001','course-005'] as const;
export const P4_B_COURSE_IDS=['course-001','course-002','course-003','course-005'] as const;
export const P4_C_COURSE_IDS=['course-001','course-002','course-003','course-004','course-005','course-006'] as const;
export const P4_D_COURSE_IDS=['course-001','course-002','course-003','course-004','course-005','course-006','course-007','course-008'] as const;
export type CourseId=typeof P4_D_COURSE_IDS[number];
export const courseIdsForVersion=(version:string|undefined):readonly CourseId[]=>hasP4DRules(version)?P4_D_COURSE_IDS:hasP4CRules(version)?P4_C_COURSE_IDS:hasP4BRules(version)?P4_B_COURSE_IDS:hasP4ARules(version)?P4_A_COURSE_IDS:[];
export const isCourseId=(v:unknown,version:string=P4_D_RULE_VERSION):v is CourseId=>courseIdsForVersion(version).some(id=>id===v);
export const P4_A_COURSES={
 'course-001':{id:'course-001',name:'大逼兜',kind:'active',cost:2,cooldown:2,source:'assets/cards/选修课/大逼兜.jpg',text:'自己自由行动2AP，斩杀全图其他在图存活且当前HP不超过有限上限一半的角色。直接淘汰且不能普通复活；成功可判定，1—3立刻刷新。冷却至自己第二次个人开始。'},
 'course-005':{id:'course-005',name:'十佳学子',kind:'passive',cost:null,cooldown:null,source:'assets/cards/选修课/十佳学子.jpg',text:'常驻：手牌上限+1、有限生命上限+1但当前HP不加；普通AP补点门槛6、跑者补足7、晓虫截流线8。毒圈／轰炸伤害减半，仍保留连续累计。'}
} as const;

export const P4_B_COURSES={...P4_A_COURSES,
 'course-002':{id:'course-002',name:'红温',kind:'active',cost:2,cooldown:2,source:'assets/cards/选修课/红温.jpg',text:'自由行动2AP，出伤×1.5，按对他人最终实际失血×2治疗自己（含队友；排除自伤、环境、反射）。持续至自己下次个人开始，第二次个人开始冷却结束；免疫、封顶与治疗限制照常。'},
 'course-003':{id:'course-003',name:'军训',kind:'active',cost:2,cooldown:2,source:'assets/cards/选修课/军训.jpg',text:'自由行动2AP，动态攻击范围内敌人出伤减半、自己受伤减半（含毒炸）。持续至自己下次个人开始，第二次开始冷却结束；多重范围削弱不叠加，课程倍率统一向上取0.5，完全免疫仍0。'}
} as const;
export const P4_C_COURSES={...P4_B_COURSES,
 'course-004':{id:'course-004',name:'跑饭',kind:'active',cost:2,cooldown:2,source:'assets/cards/选修课/跑饭.jpg',text:'2AP，自己自由行动、攻击目标判定前或毒圈／轰炸结算前，闪现至同地区＋现有范围扩展内合法空格，不占基础移动。原出牌者也持可用跑饭时可付2AP追击一次；同一牌每人一次，所有目标失效才弃牌并返还原实付AP。二次个人开始冷却。'},
 'course-006':{id:'course-006',name:'树兰医学',kind:'active',cost:2,cooldown:2,source:'assets/cards/选修课/树兰医学.jpg',text:'自由行动2AP，自己及活队友各回复0.5，一名队友额外回复1。队友濒死、清资源前可由活着的持课者在30秒救援窗发动；不能救直接淘汰或0上限，不重置死亡／觉醒状态。每次使用冷却至二次个人开始。'}
} as const;
export const P4_D_COURSES={...P4_C_COURSES,
 'course-007':{id:'course-007',name:'通校',kind:'active',cost:0,cooldown:0,source:'assets/cards/选修课/通校.jpg',text:'自由行动0AP，每个人回合一次，传送至云上学府合法空格，不占基础移动。无本课不能通过任何传送进入学府；步行可进入。学府内免群体伤害、毒炸减半，他人单体伤害须严格曼哈顿距离2；强制移出30秒同意、超时拒绝。'},
 'course-008':{id:'course-008',name:'洗澡',kind:'active',cost:2,cooldown:1,source:'assets/cards/选修课/洗澡.jpg',text:'自由行动2AP，清除当前持续及已安排未生效的非课程负面，含锁伤、暴露和阵营转化；不追回已结算HP／资源，不重置次数或冷却，不移除他人范围效果／全局地形，不取消技能／天道扣血。冷却至自己下次个人开始。'}
} as const;
export const coursesForVersion=(version:string)=>hasP4DRules(version)?P4_D_COURSES:hasP4CRules(version)?P4_C_COURSES:hasP4BRules(version)?P4_B_COURSES:P4_A_COURSES;
