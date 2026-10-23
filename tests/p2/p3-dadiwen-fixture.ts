import {hFixture} from './p3-h-fixture';
import {hObserveHp} from '../../packages/game-core/src/p3-h-state';
import {runtimeForVersion} from '../../packages/game-data/src/index';
import {validateState} from '../../packages/game-core/src/index';
export function dwFixture(ids=['character-052','character-008','character-048','character-025']){
 const s=hFixture();s.version='web-v0.1.20';const data=runtimeForVersion(s.version);
 ids.forEach((id,a)=>{const c=data.characters[id as keyof typeof data.characters];Object.assign(s.players[a],{character:id,hp:c.hp,maxHp:c.hp,faction:c.faction});});
 s.players.forEach((p,a)=>p.cell=['r2c2','r2c3','r4c8','r1c1'][a]);hObserveHp(s,true);validateState(s);return s;
}
