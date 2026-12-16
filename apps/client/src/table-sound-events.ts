import {isP4PlayableGod} from '../../../packages/game-data/src/p4-gods';
import type {RoomSnapshot} from '../../../packages/online/src/protocol';
import type {BoardCue} from './game-audio';

type Game=NonNullable<RoomSnapshot['game']>;
type Cursor={
 roomId:string;matchId:string|null;epoch:number;status:RoomSnapshot['status'];revision:number;seq:number;
 turnHeard:string|null;cells:string[];visible:boolean;coveredAt:number|null;
};
export type CueChange={cursor:Cursor|null;cue:BoardCue|null;strength:number};
type AudioFrame={room:RoomSnapshot|null;visible:boolean;hotseatGate:boolean;now:number};
function turnKey(game:Game,seat:number|null){
 // An offer or reaction is never encoded in the sound. Only the acting player's normal turn rings.
 return seat!==null&&game.active===seat&&!game.result&&!game.choice&&(game.phase==='action'||game.phase==='moving')
  ? `${game.stage3?.turn??game.round}:${seat}` : null;
}
const quiet=(cursor:Cursor|null):CueChange=>({cursor,cue:null,strength:0});

/** Pure audio projection: sanitized event types, public board cells and the local active seat only.
 * Never read hands, draft candidates, choice options, text, identifiers of cards or network receipts. */
export function tabletopSound(previous:Cursor|null,{room,visible,hotseatGate,now}:AudioFrame):CueChange{
 if(!room){
  if(previous&&hotseatGate)return quiet({...previous,visible:false,coveredAt:previous.coveredAt??now});
  return quiet(null);
 }
 const game=room.game,lastSeq=game?.events.reduce((max,x)=>Math.max(max,x.seq),0)??0;
 const same=Boolean(previous&&previous.roomId===room.roomId&&previous.matchId===room.matchId&&previous.epoch===room.epoch);
 const activeTurn=game?turnKey(game,room.seat):null;
 const cursor:Cursor={
  roomId:room.roomId,matchId:room.matchId,epoch:room.epoch,status:room.status,
  revision:game?.revision??-1,seq:lastSeq,turnHeard:same?previous!.turnHeard:null,
  cells:game?.players.map(p=>p.cell)??[],visible,coveredAt:null,
 };
 if(!visible||!game||!same){
  // Prime the cursor on open, reconnect, room switch, and while the view is offline.
  cursor.turnHeard=activeTurn??cursor.turnHeard;
  return quiet(cursor);
 }
 const before=previous!;
 if(game.revision<before.revision||lastSeq<before.seq)return quiet(before);
 const enteringGame=before.status==='drafting'&&before.revision===-1&&room.status==='playing';
 const afterCurtain=before.coveredAt!==null;
 const freshAfterCurtain=afterCurtain&&now-before.coveredAt!<=2500;
 if(!before.visible&&!afterCurtain){
  cursor.turnHeard=activeTurn??cursor.turnHeard;
  return quiet(cursor);
 }
 if(game.revision===before.revision&&!afterCurtain)return quiet(cursor);
 const turn=activeTurn!==null&&activeTurn!==before.turnHeard;
 if(turn)cursor.turnHeard=activeTurn;
 // A god riff is only played after all characters are made public at game start, never during draft.
 if(enteringGame&&game.players.some(x=>isP4PlayableGod(game.version,x.character)))return {cursor,cue:'god',strength:.9};
 // On returning from a long hotseat handover skip the public recap. A current turn can still ring.
 const fresh=(!afterCurtain||freshAfterCurtain)&&!enteringGame;
 const events=fresh?game.events.filter(x=>x.seq>before.seq):[];
 // Keep the strongest single effect per snapshot rather than sounding every line of a combo.
 if(events.some(x=>x.type==='dice'&&Number.isInteger(x.roll)&&x.roll!>=1&&x.roll!<=6))return {cursor,cue:'dice',strength:.9};
 if(turn)return {cursor,cue:'turn',strength:1};
 const strength=room.role==='spectator'?.57:before.turnHeard===activeTurn&&activeTurn!==null?1:.72;
 if(events.some(x=>x.type==='play'||x.type==='response'))return {cursor,cue:'play',strength};
 const moved=fresh&&cursor.cells.some((cell,i)=>Boolean(cell&&before.cells[i]&&before.cells[i]!==cell));
 if(moved)return {cursor,cue:'pawn',strength};
 if(events.some(x=>x.type==='draw'))return {cursor,cue:'draw',strength:strength*.95};
 return quiet(cursor);
}
