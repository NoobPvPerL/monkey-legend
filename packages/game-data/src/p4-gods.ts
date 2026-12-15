// G0 is a reference catalog, not a character pool. The printed faction and
// birthplace are unspecified; the approved web rule supplies neutral faction.
export const P4_G0_RULE_VERSION = 'web-v0.1.25' as const;
export const P4_G1_RULE_VERSION = 'web-v0.1.26' as const;
export const P4_G2_RULE_VERSION = 'web-v0.1.27' as const;
export const P4_G3_RULE_VERSION = 'web-v0.1.28' as const;
export const P4_G4_RULE_VERSION = 'web-v0.1.29' as const;
export const hasP4G4Rules = (version: string | undefined) => version === P4_G4_RULE_VERSION;
export const hasP4G3Rules = (version: string | undefined) => version === P4_G3_RULE_VERSION || hasP4G4Rules(version);
export const hasP4G2Rules = (version: string | undefined) => version === P4_G2_RULE_VERSION || hasP4G3Rules(version);
export const hasP4G1Rules = (version: string | undefined) => version === P4_G1_RULE_VERSION || hasP4G2Rules(version);
export const hasP4G0Rules = (version: string | undefined) => version === P4_G0_RULE_VERSION || hasP4G1Rules(version);
function reference<const Id extends string>(id: Id, name: string, hp: number) {
 return Object.freeze({id, name, hp, maxHp: hp, faction: '中立' as const, enabled: false as const});
}
// Keep reference-only data in Node catalog builds, out of the playable client.
export const P4_G0_GODS = /* @__PURE__ */ (() => Object.freeze({
 'god-001': reference('god-001', '6-BA', 3),
 'god-002': reference('god-002', 'Jerry', 4),
 'god-003': reference('god-003', 'May', 4),
 'god-004': reference('god-004', 'Q博', 3),
 'god-005': reference('god-005', 'Strong哥', 3),
 'god-006': reference('god-006', '草帝汶', 4),
 'god-007': reference('god-007', '呆呆', 3),
 'god-008': reference('god-008', '嚎', 3),
 'god-009': reference('god-009', '猴二', 4),
 'god-010': reference('god-010', '乔纳森', 4),
 'god-011': reference('god-011', '生活委员', 2),
 'god-012': reference('god-012', '始祖奶龙', 3),
 'god-013': reference('god-013', '忘栗冻', 3),
 'god-014': reference('god-014', '曦', 3),
 'god-015': reference('god-015', '章鱼', 3),
 'god-016': reference('god-016', '真正的man', 2),
}))();
export type GodId = keyof typeof P4_G0_GODS;
// This smaller, independent export is the only playable god pool.
function playable<const Id extends GodId>(id:Id,name:string,hp=4){
 return Object.freeze({...reference(id,name,hp),enabled:true as const});
}
export const P4_G1_GODS=Object.freeze({
 'god-003':playable('god-003','May'),
 'god-006':playable('god-006','草帝汶'),
 'god-009':playable('god-009','猴二'),
 'god-010':playable('god-010','乔纳森'),
});
export type G1GodId=keyof typeof P4_G1_GODS;
export const isP4G1God=(id:string):id is G1GodId=>Object.hasOwn(P4_G1_GODS,id);
export const P4_G2_GODS=Object.freeze({
 'god-005':playable('god-005','Strong哥',3),
 'god-007':playable('god-007','呆呆',3),
 'god-013':playable('god-013','忘栗冻',3),
 'god-014':playable('god-014','曦',3),
});
export type G2GodId=keyof typeof P4_G2_GODS;
export const isP4G2God=(id:string):id is G2GodId=>Object.hasOwn(P4_G2_GODS,id);
export const P4_G3_GODS=Object.freeze({
 'god-001':playable('god-001','6-BA',3),
 'god-002':playable('god-002','Jerry'),
 'god-012':playable('god-012','始祖奶龙',3),
 'god-015':playable('god-015','章鱼',3),
});
export type G3GodId=keyof typeof P4_G3_GODS;
export const isP4G3God=(id:string):id is G3GodId=>Object.hasOwn(P4_G3_GODS,id);
export const P4_G4_GODS=Object.freeze({
 'god-004':playable('god-004','Q博',3),
 'god-008':playable('god-008','嚎',3),
 'god-011':playable('god-011','生活委员',2),
 'god-016':playable('god-016','真正的man',2),
});
export type G4GodId=keyof typeof P4_G4_GODS;
export const isP4G4God=(id:string):id is G4GodId=>Object.hasOwn(P4_G4_GODS,id);
export const isP4PlayableGod=(version:string,id:string):id is G1GodId|G2GodId|G3GodId|G4GodId=>hasP4G1Rules(version)&&isP4G1God(id)||hasP4G2Rules(version)&&isP4G2God(id)||hasP4G3Rules(version)&&isP4G3God(id)||hasP4G4Rules(version)&&isP4G4God(id);
const noEnabledGods:readonly GodId[]=Object.freeze([]);
const playableIds=Object.freeze(Object.keys(P4_G1_GODS) as G1GodId[]);
const g2Ids=Object.freeze([...playableIds,...Object.keys(P4_G2_GODS)] as GodId[]);
const g3Ids=Object.freeze([...g2Ids,...Object.keys(P4_G3_GODS)] as GodId[]);
const g4Ids=Object.freeze([...g3Ids,...Object.keys(P4_G4_GODS)] as GodId[]);
export const enabledGodIdsForVersion=(version:string):readonly GodId[]=>hasP4G4Rules(version)?g4Ids:hasP4G3Rules(version)?g3Ids:hasP4G2Rules(version)?g2Ids:hasP4G1Rules(version)?playableIds:noEnabledGods;
type CatalogEntry=(typeof P4_G0_GODS)[GodId]|(typeof P4_G1_GODS)[G1GodId]|(typeof P4_G2_GODS)[G2GodId]|(typeof P4_G3_GODS)[G3GodId]|(typeof P4_G4_GODS)[G4GodId];
const disabled:Readonly<Partial<Record<GodId,CatalogEntry>>>=Object.freeze({});
const g1Catalog=/* @__PURE__ */ (()=>Object.freeze({...P4_G0_GODS,...P4_G1_GODS}))();
const g2Catalog=/* @__PURE__ */ (()=>Object.freeze({...g1Catalog,...P4_G2_GODS}))();
const g3Catalog=/* @__PURE__ */ (()=>Object.freeze({...g2Catalog,...P4_G3_GODS}))();
const g4Catalog=/* @__PURE__ */ (()=>Object.freeze({...g3Catalog,...P4_G4_GODS}))();
export const godCatalogForVersion=(version:string)=>hasP4G4Rules(version)?g4Catalog:hasP4G3Rules(version)?g3Catalog:hasP4G2Rules(version)?g2Catalog:hasP4G1Rules(version)?g1Catalog:hasP4G0Rules(version)?P4_G0_GODS:disabled;
