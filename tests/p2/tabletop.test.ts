import {expect,it} from 'vitest';
import {fixture} from './p3-fixture';
import {publicView} from '../../packages/game-core/src/index';
import {stage3Actions} from '../../packages/game-core/src/stage3-engine';
import {stage4Actions} from '../../packages/game-core/src/stage4-view';
import {areaPreview} from '../../apps/client/src/tabletop/preview';

function view(){
 const s=fixture('web-v0.1.17',['character-052','character-051','character-019','character-007']);
 s.players.forEach((p,i)=>p.cell=['r1c2','r1c3','r2c2','r2c3'][i]);
 return {...publicView(s,0),actions:{targets:{},steps:[],stage3:stage3Actions(s,0),stage4:stage4Actions(s,0)}};
}
it('magma highlights only other living pieces in this region',()=>{
 const g=view();
 expect(areaPreview(g,0,'magma').seats).toEqual([1,2,3]);
 g.players[1].cell='r4c8';g.players[2].hp=0;
 expect(areaPreview(g,0,'magma').seats).toEqual([3]);
 expect(areaPreview(g,0,'gas').seats).toEqual([1,3]);
});
it('excludes skill immunity and single-card group immunity without reading hidden cards',()=>{
 const g=view();
 Object.assign(g.players[1],{character:'character-026'});
 Object.assign(g.players[2],{character:'character-044'});
 Object.assign(g.players[3],{character:'character-027',handCount:1});
 expect(areaPreview(g,0,'magma').seats).toEqual([]);
 g.players[3].handCount=2;
 expect(areaPreview(g,0,'magma').seats).toEqual([3]);
});
