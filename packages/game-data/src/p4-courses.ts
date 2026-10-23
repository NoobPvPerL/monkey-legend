// Owner-approved P4 A definitions; original card transcriptions remain immutable.
export const P4_A_RULE_VERSION='web-v0.1.21' as const;
export const hasP4ARules=(version:string|undefined)=>version===P4_A_RULE_VERSION;
export const P4_A_COURSE_IDS=['course-001','course-005'] as const;
export type CourseId=typeof P4_A_COURSE_IDS[number];
export const isCourseId=(v:unknown):v is CourseId=>P4_A_COURSE_IDS.some(id=>id===v);
export const P4_A_COURSES={
 'course-001':{id:'course-001',name:'大逼兜',kind:'active',cost:2,cooldown:2,source:'assets/cards/选修课/大逼兜.jpg',text:'自己自由行动2AP，斩杀全图其他在图存活且当前HP不超过有限上限一半的角色。直接淘汰且不能普通复活；成功可判定，1—3立刻刷新。冷却至自己第二次个人开始。'},
 'course-005':{id:'course-005',name:'十佳学子',kind:'passive',cost:null,cooldown:null,source:'assets/cards/选修课/十佳学子.jpg',text:'常驻：手牌上限+1、有限生命上限+1但当前HP不加；普通AP补点门槛6、跑者补足7、晓虫截流线8。毒圈／轰炸伤害减半，仍保留连续累计。'}
} as const;
