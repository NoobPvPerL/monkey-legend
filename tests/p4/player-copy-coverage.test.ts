import {describe,expect,it} from 'vitest';
import {coursesForVersion,enabledGodIdsForVersion,runtimeForVersion} from '../../packages/game-data/src/index';
import {cardCopy} from '../../apps/client/src/card-copy';
import {p4PlayerText} from '../../apps/client/src/p4-readable';
import {rolePlayerText} from '../../apps/client/src/role-readable';

const base='web-v0.1.25',gods='web-v0.1.29',historical='web-v0.1.20';
const sentinel='原版描述';

describe('P4 player-facing descriptions',()=>{
 it('covers the actual 76 card definitions and 53 ordinary roles in both current game modes',()=>{
  for(const version of [base,gods]){
   const catalog=runtimeForVersion(version);
   expect(Object.keys(catalog.cards)).toHaveLength(76);
   expect(catalog.allCards).toHaveLength(191);
   expect(catalog.characterIds.filter(id=>id.startsWith('character-'))).toHaveLength(53);
   for(const {id} of Object.values(catalog.cards))
    expect(cardCopy({id,text:sentinel},version),id).not.toBe(sentinel);
   for(const id of catalog.characterIds.filter(id=>id.startsWith('character-')))
    expect(rolePlayerText(id,sentinel,version),id).not.toBe(sentinel);
  }
 });
 it('covers the 8 courses and all 16 selectable gods, without providing copy for unknown ids',()=>{
  const courses=Object.keys(coursesForVersion(gods));
  const godIds=enabledGodIdsForVersion(gods);
  expect(courses).toHaveLength(8);
  expect(godIds).toHaveLength(16);
  for(const id of [...courses,...godIds])expect(p4PlayerText(id,sentinel),id).not.toBe(sentinel);
  expect(p4PlayerText('toString',sentinel)).toBe(sentinel);
 });
 it('leaves old gameplay versions and unrecognized basic ids on their own descriptions',()=>{
  expect(cardCopy({id:'basic-025',text:sentinel},historical)).toBe(sentinel);
  expect(rolePlayerText('character-001',sentinel,historical)).toBe(sentinel);
  expect(cardCopy({id:'toString',text:sentinel},gods)).toBe(sentinel);
  expect(rolePlayerText('toString',sentinel,gods)).toBe(sentinel);
 });
});
