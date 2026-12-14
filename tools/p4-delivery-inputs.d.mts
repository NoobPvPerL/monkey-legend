export interface P4DeliveryProfile {version:string;ruleVersion:string;schemaVersion:number;engineRevision:number;characterDefinitions:number;cardDefinitions:number;cardInstances:number;courseDefinitions:number;godDefinitions:number;enabledCourseIds:string[];enabledGodIds:string[];capabilities:Record<string,boolean>;sourceSnapshotAlgorithm?:string}
export const P4_FULL_COURSE_IDS:readonly string[];
export const P4_FULL_GOD_IDS:readonly string[];
export const P4_FULL_CAPABILITIES:readonly string[];
export const P4_FINAL_TARGET:Readonly<{version:string;ruleVersion:string;engineRevision:number}>;
export const P4_VERIFICATION_CHECKS:Readonly<Record<string,readonly string[]>>;
export interface P4CandidateIdentity {version:string;ruleVersion:string;engineRevision:number;sourceCommit:string;sourceTree:string;migrationChainSha256:string;targetMigrationSha256:string;trackedClean:boolean}
declare const verifiedBrand:unique symbol;
export interface P4VerifiedEvidence {[verifiedBrand]:true;candidate:Readonly<P4CandidateIdentity>;milestones:Readonly<Record<string,string>>}
export function p4Hash(bytes:string|Buffer):string;
export function p4RelativePath(file:string):string;
export function p4ContainedPath(root:string,file:string):string;
export function p4SourcePath(file:string):string;
export function p4SnapshotDigest(files:Record<string,string>):string;
export function assertP4Profile(p:unknown):asserts p is P4DeliveryProfile;
export function deriveP4Profile(input:{version:string;ruleVersion:string;engineRevision:number;catalog:any}):P4DeliveryProfile;
export function p4IncompleteScope(p:P4DeliveryProfile):{courses:string[];gods:string[];capabilities:string[];target:string[]};
export function verifyP4DeliveryEvidence(p:P4DeliveryProfile,candidate:P4CandidateIdentity,manifest:unknown,readArtifact:(file:string)=>Promise<Buffer>):Promise<P4VerifiedEvidence>;
export function assertCompleteP4(p:P4DeliveryProfile,verification?:P4VerifiedEvidence):void;
export function assertP4Manifests(source:any,sql:any,options?:{complete?:boolean;verification?:P4VerifiedEvidence}):void;
