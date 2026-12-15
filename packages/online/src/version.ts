export const APPLICATION_VERSION='0.4.8-p4.9';
export const CURRENT_RULE_VERSION='web-v0.1.29';
export const REQUIRED_ENGINE_REVISION=40;
export interface DatabaseRequirement {ruleVersion:string;engineRevision:number;stage4:boolean}
export const STAGE3_DATABASE_REQUIREMENT:DatabaseRequirement={ruleVersion:'web-v0.1.6',engineRevision:16,stage4:false};
export const STAGE4_DATABASE_REQUIREMENT:DatabaseRequirement={ruleVersion:'web-v0.1.7',engineRevision:18,stage4:true};
export const CURRENT_DATABASE_REQUIREMENT:DatabaseRequirement={ruleVersion:CURRENT_RULE_VERSION,engineRevision:REQUIRED_ENGINE_REVISION,stage4:true};
export function databaseReady(health:unknown,required:DatabaseRequirement=CURRENT_DATABASE_REQUIREMENT):boolean {
 if(!health||typeof health!=='object')return false;
 const value=health as Record<string,unknown>;
 const isG4=required.ruleVersion==='web-v0.1.29';
 if(isG4&&value.p4G4Ready!==true)return false;
 const isG3=isG4||required.ruleVersion==='web-v0.1.28';
 if(isG3&&value.p4G3Ready!==true)return false;
 const isG2=isG3||required.ruleVersion==='web-v0.1.27';
 if(isG2&&value.p4G2Ready!==true)return false;
 const isG1=isG2||required.ruleVersion==='web-v0.1.26';
 if(isG1&&value.p4G1Ready!==true)return false;
 const isG0=isG1||required.ruleVersion==='web-v0.1.25';
 if(isG0&&!(value.p4G0Ready===true&&value.godCatalogDefinitions===16))return false;
 const isD=isG0||required.ruleVersion==='web-v0.1.24';
 if(isD&&value.p4DReady!==true)return false;
 if((isD||required.ruleVersion==='web-v0.1.23')&&!(value.p4CReady===true&&value.p4BReady===true&&value.p4AReady===true&&value.courseDefinitions===(isD?8:6)&&value.godDefinitions===(isG4?16:isG3?12:isG2?8:isG1?4:0)&&value.potatoRulesReady===true&&value.p3CharactersReady===true&&value.yinghaoRulesReady===true&&value.dadiwenReady===true&&value.batchHReady===true&&value.batchGReady===true&&value.batchFReady===true&&value.batchEReady===true&&value.batchDReady===true&&value.batchCReady===true&&value.characterDefinitions===53))return false;
 if(required.ruleVersion==='web-v0.1.22'&&!(value.p4BReady===true&&value.p4AReady===true&&value.courseDefinitions===4&&value.godDefinitions===0&&value.potatoRulesReady===true&&value.p3CharactersReady===true&&value.yinghaoRulesReady===true&&value.dadiwenReady===true&&value.batchHReady===true&&value.batchGReady===true&&value.batchFReady===true&&value.batchEReady===true&&value.batchDReady===true&&value.batchCReady===true&&value.characterDefinitions===53))return false;
 if(required.ruleVersion==='web-v0.1.21'&&!(value.p4AReady===true&&value.courseDefinitions===2&&value.godDefinitions===0&&value.potatoRulesReady===true&&value.p3CharactersReady===true&&value.yinghaoRulesReady===true&&value.dadiwenReady===true&&value.batchHReady===true&&value.batchGReady===true&&value.batchFReady===true&&value.batchEReady===true&&value.batchDReady===true&&value.batchCReady===true&&value.characterDefinitions===53))return false;
 if(required.ruleVersion==='web-v0.1.20'&&!(value.dadiwenReady===true&&value.batchHReady===true&&value.batchGReady===true&&value.batchFReady===true&&value.batchEReady===true&&value.batchDReady===true&&value.batchCReady===true&&value.potatoRulesReady===true&&value.p3CharactersReady===true&&value.yinghaoRulesReady===true&&value.characterDefinitions===53))return false;
 if(required.ruleVersion==='web-v0.1.19'&&!(value.batchHReady===true&&value.batchGReady===true&&value.batchFReady===true&&value.batchEReady===true&&value.batchDReady===true&&value.batchCReady===true&&value.potatoRulesReady===true&&value.p3CharactersReady===true&&value.yinghaoRulesReady===true&&value.characterDefinitions===52))return false;
 if(required.ruleVersion==='web-v0.1.18'&&!(value.batchGReady===true&&value.batchFReady===true&&value.batchEReady===true&&value.batchDReady===true&&value.batchCReady===true&&value.potatoRulesReady===true&&value.p3CharactersReady===true&&value.yinghaoRulesReady===true&&value.characterDefinitions===43))return false;
 if(required.ruleVersion==='web-v0.1.17'&&!(value.batchFReady===true&&value.batchEReady===true&&value.batchDReady===true&&value.batchCReady===true&&value.potatoRulesReady===true&&value.p3CharactersReady===true&&value.yinghaoRulesReady===true&&value.characterDefinitions===35))return false;
 if(required.ruleVersion==='web-v0.1.16'&&!(value.batchEReady===true&&value.batchDReady===true&&value.batchCReady===true&&value.potatoRulesReady===true&&value.p3CharactersReady===true&&value.yinghaoRulesReady===true&&value.characterDefinitions===27))return false;
 return (required.ruleVersion!=='web-v0.1.15'||value.batchDReady===true&&value.batchCReady===true&&value.potatoRulesReady===true&&value.p3CharactersReady===true&&value.yinghaoRulesReady===true&&value.characterDefinitions===23)&&(required.ruleVersion!=='web-v0.1.14'||value.batchCReady===true&&value.potatoRulesReady===true&&value.p3CharactersReady===true&&value.yinghaoRulesReady===true&&value.characterDefinitions===20)&&(required.ruleVersion!=='web-v0.1.13'||value.potatoRulesReady===true)&&(required.ruleVersion!=='web-v0.1.12'&&required.ruleVersion!=='web-v0.1.13'||value.p3CharactersReady===true&&value.characterDefinitions===18)&&(required.ruleVersion!=='web-v0.1.11'&&required.ruleVersion!=='web-v0.1.12'&&required.ruleVersion!=='web-v0.1.13'||value.yinghaoRulesReady===true)&&value.ok===true&&value.schemaVersion===2&&value.ruleVersion===required.ruleVersion&&Number.isInteger(value.engineRevision)&&Number(value.engineRevision)>=required.engineRevision&&value.feedbackRulesReady===true&&value.versionedDataReady===true&&value.locationDataReady===true&&value.locationRulesReady===true&&value.waterRulesReady===true&&value.environmentRulesReady===true&&value.classicPlayable===true&&value.classicPatchReady===true&&value.draftReady===true&&value.characterSkillsReady===true&&value.stage3Ready===true&&(!required.stage4||value.stage4Ready===true&&value.cardDefinitions===76&&value.cardInstances===191);
}
