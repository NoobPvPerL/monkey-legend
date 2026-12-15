import {describe,expect,it} from 'vitest';
import {attachSchema,type Member} from '../../packages/online/src/protocol';
import {lobbyCanStart,roomPlayerCount} from '../../apps/client/src/room-size';

const identity={name:'玩家',token:'a'.repeat(64),requestId:'new-ffa-room'};
const member=(seat:number,props:Partial<Member>={}):Member=>({id:String(seat),seat,name:'玩家'+seat,ready:true,online:true,...props});
const players=(n:number)=>Array.from({length:n},(_,i)=>member(i));

describe('friends room capacity at the client boundary',()=>{
 it.each([2,3,4] as const)('retains capacity %s and requires exactly the correct seats online and ready',playerCount=>{
  expect(attachSchema.parse({op:'create',...identity,playerCount})).toMatchObject({playerCount});
  expect(roomPlayerCount({playerCount})).toBe(playerCount);
  const members=players(playerCount);
  expect(lobbyCanStart({playerCount,members})).toBe(true);
  expect(lobbyCanStart({playerCount,members:members.slice(1)})).toBe(false);
  expect(lobbyCanStart({playerCount,members:[...members,member(playerCount)]})).toBe(false);
  expect(lobbyCanStart({playerCount,members:[null,...members.slice(1)]})).toBe(false);
  expect(lobbyCanStart({playerCount,members:[member(0,{online:false}),...members.slice(1)]})).toBe(false);
  expect(lobbyCanStart({playerCount,members:[member(0,{ready:false}),...members.slice(1)]})).toBe(false);
  expect(lobbyCanStart({playerCount,members:[member(1),...members.slice(1)]})).toBe(false);
 });
 it.each([0,1,5,2.5,'3',null])('rejects malformed attachment capacity %s',playerCount=>{
  expect(attachSchema.safeParse({op:'create',...identity,playerCount}).success).toBe(false);
 });
 it('accepts old create requests and uses a four-seat fallback for old snapshots',()=>{
  expect(attachSchema.parse({op:'create',...identity})).not.toHaveProperty('playerCount');
  expect(roomPlayerCount({})).toBe(4);
  expect(lobbyCanStart({members:players(3)})).toBe(false);
  expect(lobbyCanStart({members:players(4)})).toBe(true);
 });
 it('does not let join, watch or resume choose a different capacity',()=>{
  for(const op of ['join','watch'])expect(attachSchema.safeParse({op,...identity,code:'0101',playerCount:2}).success).toBe(false);
  for(const op of ['resume','watch-resume'])expect(attachSchema.safeParse({op,name:identity.name,token:identity.token,roomId:'00000000-0000-4000-8000-000000000010',playerCount:2}).success).toBe(false);
 });
});
