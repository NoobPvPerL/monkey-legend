import type {P4DeliveryProfile} from './p4-delivery-inputs.mjs';
export function p4DatabaseUpgradeBases(profile:P4DeliveryProfile):readonly number[];
export function p4UpgradeFile(profile:P4DeliveryProfile,base:number):string;
export function p4DatabaseMigrationChain(profile:P4DeliveryProfile,migrations:{file:string;body:string}[]):{file:string;body:string}[];
export function p4DatabasePackagePlan(profile:P4DeliveryProfile,migrations:{file:string;body:string}[],options?:{upgrade?:boolean}):{profile:P4DeliveryProfile;migrations:{file:string;body:string}[];files:Record<string,string>};
