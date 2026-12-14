// Internal placement, deliberately absent from the G0 wire protocol and draft.
import {mapForVersion} from '../../game-data/src/index';
import {g0Subject} from './p4-g0';
import {boardEntryAllowed,boardWater,onBoard} from './stage4-board';
import {integer} from './random';
import type {GameState} from './types';

export type G0SpawnState = GameState & {godSpawn?:{actor:number;deadline:number}};
export function g0SpawnCells(s:G0SpawnState,a:number){
 const p=g0Subject(s,a);
 if(!p||p.cell!==''||p.godBirth||p.hp<=0)return [];
 return mapForVersion(s.version).cells.filter(c=>c.terrain==='land'&&!boardWater(s,c.id,a)&&boardEntryAllowed(s,a,c.id)&&
  !s.players.some(other=>onBoard(s,other.seat)&&other.cell===c.id)).map(c=>c.id);
}
function nextActor(s:G0SpawnState){
 return s.order.find(a=>g0Subject(s,a)?.cell==='');
}
export function g0SpawnBegin(s:G0SpawnState,now:number){
 if(s.godSpawn||!Number.isFinite(now)||now<s.time)throw Error('出生时钟或窗口无效');
 if(s.players.length!==4||new Set(s.players.map(p=>p.character)).size!==4||
    s.order.length!==4||![0,1,2,3].every(a=>s.order.includes(a)))throw Error('角色或行动顺序无效');
 const actor=nextActor(s);
 if(actor===undefined||!g0SpawnCells(s,actor).length)throw Error('没有合法出生候选，不能开始');
 s.godSpawn={actor,deadline:now+30000};
}
export function g0SpawnPick(s:G0SpawnState,actor:number,cell:string|null,now:number){
 const window=s.godSpawn;
 if(!window||window.actor!==actor||actor!==nextActor(s)||!Number.isFinite(now)||now<window.deadline-30000)throw Error('出生窗口或操作者无效');
 const timedOut=now>=window.deadline,cells=g0SpawnCells(s,actor);
 // Undefined no-cell policy: refuse to progress rather than inventing a fallback.
 if(!cells.length||!(timedOut?cell===null:typeof cell==='string'&&cells.includes(cell)))throw Error('出生格或选择时间无效');
 const p=g0Subject(s,actor)!;
 const rng=timedOut?structuredClone(s.random):null;
 const chosen=rng?cells[integer(rng,cells.length)]:cell!;
 const next=s.order.find(a=>a!==actor&&g0Subject(s,a)?.cell==='');
 // Do not commit a placement or its RNG advance if the next window cannot open.
 if(next!==undefined&&!g0SpawnCells(s,next).some(id=>id!==chosen))throw Error('没有合法出生候选，不能推进');
 if(rng)s.random=rng;
 p.cell=chosen;
 p.godBirth=chosen;
 if(next===undefined)delete s.godSpawn;
 else s.godSpawn={actor:next,deadline:(timedOut?window.deadline:now)+30000};
}
