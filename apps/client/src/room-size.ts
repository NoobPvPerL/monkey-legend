import type {PlayerCount,RoomSnapshot} from '../../../packages/online/src/protocol';

// Capacity is set by the host at creation. Do not infer it from occupancy or connectivity.
export function roomPlayerCount(room:Pick<RoomSnapshot,'playerCount'>):PlayerCount {
 return room.playerCount??4;
}

export function lobbyCanStart(room:Pick<RoomSnapshot,'playerCount'|'members'>):boolean {
 return room.members.length===roomPlayerCount(room)&&room.members.every((member,seat)=>Boolean(member?.seat===seat&&member.online&&member.ready));
}

// Explain only the first unmet condition. This is not the permission check.
export function lobbyStartReason(room:Pick<RoomSnapshot,'playerCount'|'members'|'seat'>):string|null{
 const missing=roomPlayerCount(room)-room.members.filter(Boolean).length;
 if(missing>0)return `还差 ${missing} 人`;
 const offline=room.members.filter(m=>m&&!m.online).length;
 if(offline)return `等 ${offline} 人重连`;
 if(room.seat!==null&&!room.members[room.seat]?.ready)return '请先准备';
 const waiting=room.members.filter(m=>m&&!m.ready).length;
 if(waiting)return `等 ${waiting} 人准备`;
 return lobbyCanStart(room)?null:'等待座位同步';
}
