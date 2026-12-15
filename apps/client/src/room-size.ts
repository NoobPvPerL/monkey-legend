import type {PlayerCount,RoomSnapshot} from '../../../packages/online/src/protocol';

// Capacity is set by the host at creation. Do not infer it from occupancy or connectivity.
export function roomPlayerCount(room:Pick<RoomSnapshot,'playerCount'>):PlayerCount {
 return room.playerCount??4;
}

export function lobbyCanStart(room:Pick<RoomSnapshot,'playerCount'|'members'>):boolean {
 return room.members.length===roomPlayerCount(room)&&room.members.every((member,seat)=>Boolean(member?.seat===seat&&member.online&&member.ready));
}
