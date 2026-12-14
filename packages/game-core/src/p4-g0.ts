import {hasP4G4Rules} from '../../game-data/src/p4-gods';
import {hasP4G2Rules} from '../../game-data/src/p4-gods';
// G0 bookkeeping remains dormant in v25. Only approved successor IDs get a ledger.
// A per-player event ID is its immutable 1-based ledger position.
import {enabledGodIdsForVersion,hasP4G0Rules} from '../../game-data/src/p4-gods';
import {halfNumber} from './p4-policy';
import type {ResourcePlayer,ResourceState} from './stage3-resources';

export interface GodEvent {id:number;kind:'loss'|'first-zero'|'death'}
export interface GodDeathSnapshot {id:number;ap:number;shield:number;fallShield?:number;hand:string[];equipment:string[]}
export interface GodState {
 dying:boolean;
 awakenings:number;
 confirmedDeaths:number;
 /** Permanent elimination only. Player.eliminated still holds the ordinary death batch. */
 eliminated:boolean;
 firstZero:boolean;
 events:GodEvent[];
 settled:number[];
 snapshots:GodDeathSnapshot[];
}
export function initialGodState():GodState {
 return {dying:false,awakenings:0,confirmedDeaths:0,eliminated:false,firstZero:false,events:[],settled:[],snapshots:[]};
}

type Subject = ResourcePlayer & {godState:GodState;godBirth?:string};
type Position = Pick<ResourceState,'version'|'players'>;
// This object capability cannot be supplied via JSON, actor input or a saved
// state. Only the isolated harness grants it again after decoding a fixture.
const isolated=new WeakMap<ResourcePlayer,string>();
export function admitG0Fixture(player:ResourcePlayer){
 if(!/^synthetic-[0-9]{3}$/.test(player.character))throw Error('仅限未登记的合成角色');
 isolated.set(player,player.character);
}
export function g0Subject(s:Position,a:number):Subject|undefined {
 const p=s.players[a];
 if(!p||!hasP4G0Rules(s.version))return;
 if(isolated.get(p)!==p.character&&!enabledGodIdsForVersion(s.version!).some(id=>id===p.character))return;
 if(!Object.hasOwn(p,'godState'))throw Error('神角色缺少独立状态');
 return p as Subject;
}
function append(state:GodState,kind:GodEvent['kind']){
 const id=state.events.length+1;
 state.events.push({id,kind});
 return id;
}
/** Called once per actual HP loss, never for a shield hit, off-map move or direct execution. */
export function g0RecordLoss(s:Position,a:number,loss:number){
 const p=g0Subject(s,a);
 if(!p||loss===0)return;
 const state=p.godState;
 if(!halfNumber(loss)||state.dying||state.eliminated||p.eliminated!==null)throw Error('神角色失血状态无效');
 append(state,'loss');
 if(p.hp!==0)return;
 state.dying=true;
 if(!state.firstZero){state.firstZero=true;append(state,'first-zero');}
}
/** A trigger is only claimed when an approved resolver explicitly selects it. */
export function g0Settle(state:GodState,id:number){
 if(!Number.isSafeInteger(id)||id<1||state.events[id-1]?.id!==id||state.settled.includes(id))throw Error('陨落事件不存在或已结算');
 state.settled.push(id);
}
export function g0Rescued(s:Position,a:number){
 const p=g0Subject(s,a);
 if(p&&p.hp>0)p.godState.dying=false;
}
/** PRIVATE transition, not an intent or built-in skill. The rule owning the
 * awakening supplies its outcome; G0 never decides a charge, priority or cost. */
export function g0Awaken(s:ResourceState,a:number,hp:number){
 const p=g0Subject(s,a);
 if(!p?.godState.dying||p.hp!==0||p.eliminated!==null||p.godState.eliminated||s.stage3.deathTurns[a]===-1||
    !halfNumber(hp)||hp<=0||hp>p.maxHp&&!(hasP4G4Rules(s.version)&&p.character==='god-004'&&p.maxHp>0&&hp===1)||s.p4?.c?.rescue)throw Error('觉醒时点或生命值无效');
 p.hp=hp;
 p.godState.dying=false;
 p.godState.awakenings++;
 if(s.p4?.c)s.p4.c.pendingKills[a]=null;
}
/** Only the existing damage finalizer calls this, after rescue/awakening and
 * before any discard callbacks. IDs in the audit log never form another zone. */
export function g0ConfirmDeath(s:ResourceState,a:number){
 const p=g0Subject(s,a);
 if(!p)return;
 const state=p.godState,permanent=s.stage3.deathTurns[a]===-1||p.maxHp===0;
 if(p.hp!==0||p.eliminated!==null||state.eliminated||(!permanent&&!state.dying)||s.p4?.c?.rescue)throw Error('神角色死亡尚未确认');
 const id=append(state,'death');
 state.snapshots.push({id,ap:p.ap,shield:p.shield,...(hasP4G2Rules(s.version)?{fallShield:s.p4!.g2!.fallShield[a]}:{}),hand:[...p.hand],equipment:[...s.stage3.equipment[a]]});
 state.confirmedDeaths++;
 state.dying=false;
 state.eliminated=permanent;
}
