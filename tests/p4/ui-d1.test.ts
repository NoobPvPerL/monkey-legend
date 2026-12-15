import {createElement} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {expect,it} from 'vitest';
import DraftBoard from '../../apps/client/src/DraftBoard';
import OnlineBoard from '../../apps/client/src/OnlineBoard';
import SpectatorBoard from '../../apps/client/src/SpectatorBoard';
import {draftFixture,leaveFixture} from './ui-d1-fixture';

const noop=()=>{};
const props={busy:false,animations:false,onToggleAnimations:noop};
const player=(seat:number)=>render(createElement(OnlineBoard,{...props,snapshot:leaveFixture(seat),send:noop,onRematch:noop}));
const buttons=(html:string)=>[...html.matchAll(/<button\b[^>]*>(同意移出|拒绝移出|放弃|确认发动)<\/button>/g)].map(match=>match[1]);

it('D1 only the pushed player gets one consent pair, never the generic skill fallback',()=>{
 const html=player(1);
 expect(html).toContain('有人要把你移出云上学府。30 秒内不选，就算拒绝。');
 expect(buttons(html)).toEqual(['同意移出','拒绝移出']);
});
it('D1 other seats and spectator have no consent or generic skill buttons',()=>{
 for(const seat of [0,2,3])expect(buttons(player(seat))).toEqual([]);
 expect(buttons(render(createElement(SpectatorBoard,{...props,snapshot:leaveFixture(null),onLeave:noop})))).toEqual([]);
});
it('D1 the only consent pair stays disabled when busy or at the deadline',()=>{
 const snapshot=leaveFixture(1);
 for(const busy of [true,false]){
  const serverTime=busy?snapshot.serverTime:snapshot.game!.choice!.deadline;
  const html=render(createElement(OnlineBoard,{...props,busy,snapshot:{...snapshot,serverTime},send:noop,onRematch:noop}));
  expect(html.match(/<button\b[^>]*disabled=""[^>]*>(同意移出|拒绝移出)<\/button>/g)).toHaveLength(2);
 }
});
for(const version of ['web-v0.1.23','web-v0.1.24'] as const){
 it('D1 '+version+' distinguishes unselected course, opt-out and role prompts',()=>{
  const draw=(course:boolean)=>render(createElement(DraftBoard,{...draftFixture(course,version),busy:false,send:noop}));
  const role=draw(false),course=draw(true);
  expect(role).toContain('请选择一个候选角色');
  expect(role).toContain('aria-label="选角剩余时间"');
  expect(course).toContain('aria-label="选课剩余时间"');
  expect(course).toContain('aria-label="选课顺序"');
  expect(course).toContain('请选择一门课程或不修');
  expect(course).not.toContain('请选择一个候选角色');
  expect(course).toContain('选择不修');
 });
}
