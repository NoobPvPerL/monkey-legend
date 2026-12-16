import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {DiceFaces,enqueue,newRolls,RESULT_MS} from '../../apps/client/src/DiceRoll';

const event=(seq:number,roll:number)=>({seq,type:'dice',roll,text:'基础移动：d6 = '+roll});
const roll=(seq:number)=>({seq,roll:seq,reason:'基础移动'});

describe('tabletop dice presentation',()=>{
 it('uses only new, explicitly projected d6 results and never guesses from text',()=>{
  const {roll:_omitted,...redacted}=event(3,5);
  const events=[event(1,6),{...event(2,6),type:'choice'},redacted,
   ...[0,7,NaN,2.5].map((n,i)=>event(i+4,n)),event(8,4),event(8,4),event(9,5)];
  expect(newRolls(events,1)).toEqual([{...roll(4),seq:8},{...roll(5),seq:9}]);
  expect(newRolls(events,9)).toEqual([]);
  expect(newRolls([{...event(10,2),text:'别的文本'}],9)).toEqual([{seq:10,roll:2,reason:'掷骰'}]);
 });
 it('keeps the active throw and its full reading interval through bursts',()=>{
  const queue=enqueue([],[roll(1),roll(2),roll(3),roll(4)]);
  expect(queue.map(r=>r.seq)).toEqual([2,3,4]);
  const next=enqueue(queue,[roll(5),roll(6)]);
  expect(next.map(r=>r.seq)).toEqual([2,5,6]);
  expect(next[0]).toBe(queue[0]);
  expect(RESULT_MS).toBe(1500);
 });
 it.each([1,2,3,4,5,6])('lands on %i, with six distinct faces and correct pip counts',value=>{
  const html=renderToStaticMarkup(createElement(DiceFaces,{value}));
  const faces=[...html.matchAll(/data-value="(\d)">(.*?)<\/div>/g)];
  const sides=faces.map(m=>Number(m[1]));
  expect(sides[0]).toBe(value);
  expect([...sides].sort()).toEqual([1,2,3,4,5,6]);
  for(const [,face,body] of faces)expect(body.match(/<i /g)).toHaveLength(Number(face));
  for(let i=0;i<3;i++)expect(sides[i]+sides[i+3]).toBe(7);
 });
});
