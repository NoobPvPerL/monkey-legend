import {createContext,useContext,useEffect} from 'react';
import {mapForVersion,neighboringForVersion} from '../../../../packages/game-data/src/index';
import {roleEffectAllowed} from '../../../../packages/game-core/src/character-effects';
import type {OnlineGame} from '../../../../packages/online/src/protocol';

type AreaKind='clan'|'mayi'|'feather'|'jj'|'circle'|'magma'|'gas'|'escape';
export type Preview={seats:number[];benefit?:boolean;regions?:string[]};
export const PreviewContext=createContext<(value:Preview|null)=>void>(()=>{});

// Mirror the group checks in p3-e and p3-f using only public information.
// Damage and subsequent responses remain entirely server-authoritative.
export function areaPreview(game:OnlineGame,actor:number,kind:AreaKind):Preview{
 const {map,regions}=mapForVersion(game.version),region=map[game.players[actor].cell]?.region;
 const actions=game.actions.stage3;
 if(kind==='circle')return {seats:[],regions:Object.keys(regions).filter(r=>r===region||neighboringForVersion(game.version,region,r))};
 if(kind==='clan')return {seats:actions?.clan?.targets??[],benefit:true};
 if(kind==='mayi')return {seats:actions?.mayi?.targets??[],benefit:true};
 if(kind==='feather'||kind==='jj')return {seats:[actor],benefit:true};
 const seats=game.players.filter(p=>p.seat!==actor&&p.hp>0&&!game.stage4?.offMap[p.seat]
  &&(kind!=='magma'||map[p.cell]?.region===region)
  &&!(p.character==='character-027'&&p.handCount===1)
  &&roleEffectAllowed({origin:'role-active',actor,roleModifiers:[]},p)).map(p=>p.seat);
 return {seats};
}

export function useSeatPreview(target:string,benefit=false){
 const set=useContext(PreviewContext);
 useEffect(()=>{
  if(target==='')return;
  set({seats:[Number(target)],benefit});
  return ()=>set(null);
 },[target,benefit,set]);
}

export function useAreaPreview(game:OnlineGame,actor:number,kind:AreaKind|null,active:boolean){
 const set=useContext(PreviewContext);
 useEffect(()=>{
  if(!active||!kind)return;
  set(areaPreview(game,actor,kind));
  return ()=>set(null);
 },[active,actor,kind,game.revision,set]);
}
