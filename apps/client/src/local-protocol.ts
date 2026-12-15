import type {OnlineCommand,PlayerCount,Snapshot} from '../../../packages/online/src/protocol';

export interface TableSettings {count:PlayerCount;team:boolean;gods:boolean;names:string[]}
export type LocalRequest=
 |{type:'start';settings:TableSettings}
 |{type:'reveal';ticket:number}
 |{type:'pass';seat:number}
 |{type:'tick'}
 |{type:'submit';command:Extract<OnlineCommand,{op:'game'|'draft-pick'}>};
export type Gate={type:'gate';ticket:number;seat:number;name:string;deadline:number|null;stage:'角色'|'课程'|'选择'|'行动'|'结算'|'看牌'};
export type LocalReply=
 |{type:'loading';phase:string}
 |{type:'ready'}
 |{type:'failed';message:string}
 |Gate
 |{type:'show';snapshot:Snapshot;error:string;deadline:number|null};
