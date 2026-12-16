import {type ReactNode,useEffect,useRef,useSyncExternalStore} from 'react';
import type {RoomSnapshot} from '../../../packages/online/src/protocol';
import {createGameAudio,type AudioCue} from './game-audio';
import {tabletopSound,type CueChange} from './table-sound-events';
import './tabletop/audio.css';

const storageKey='monkey-legend-sounds';
const listeners=new Set<()=>void>();
const readEnabled=()=>{try{return localStorage.getItem(storageKey)!=='off';}catch{return true;}};
let enabled=readEnabled(),audio:ReturnType<typeof createGameAudio>|null=null;
function subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
function publish(value:boolean){
 if(value===enabled)return;
 enabled=value;audio?.setEnabled(value);
 for(const listener of listeners)listener();
}
function setEnabled(value:boolean){try{localStorage.setItem(storageKey,value?'on':'off');}catch{/* Private mode. */}publish(value);}

export function buttonSound(button:Element):AudioCue|null{
 if(button.closest('[inert]')||button.matches(':disabled,[aria-disabled="true"],[role="gridcell"]'))return null;
 const explicit=button.getAttribute('data-sfx');
 if(explicit==='mute'||explicit==='silent')return null;
 if(explicit==='back'||explicit==='ready'||explicit==='confirm'||explicit==='tap')return explicit;
 if(button.getAttribute('role')==='switch'||explicit==='toggle')
  return (button.getAttribute('aria-checked')??button.getAttribute('aria-pressed'))==='true'?'off':'on';
 if(button.matches('.ml-leave'))return 'back';
 if(button.matches('.primary,button[type="submit"]'))return 'confirm';
 return 'tap';
}

export function AudioRoot({children}:{children:ReactNode}){
 useEffect(()=>{
  const player=createGameAudio(()=>new AudioContext(),{enabled,hidden:()=>document.visibilityState==='hidden'});
  audio=player;
  const activate=(event:Event)=>{if(event.isTrusted)player.activate();};
  const onClick=(event:MouseEvent)=>{
   if(!event.isTrusted||event.button!==0)return;
   const element=event.target instanceof Element?event.target.closest('button,summary'):null;
   if(!element)return;
   const cue=buttonSound(element);if(cue)player.play(cue);
  };
  const onChange=(event:Event)=>{
   if(!event.isTrusted||!(event.target instanceof Element)||event.target.matches(':disabled')||event.target.closest('[inert]'))return;
   const input=event.target;
   if(input instanceof HTMLSelectElement||input instanceof HTMLInputElement&&input.type==='radio')player.play('tap');
   else if(input instanceof HTMLInputElement&&input.type==='checkbox')player.play(input.checked?'on':'off');
  };
  const alwaysMuteOnHide=()=>{if(document.visibilityState==='hidden')player.stopBoard();};
  const sync=(event:StorageEvent)=>{if(event.key===storageKey||event.key===null)publish(readEnabled());};
  document.addEventListener('pointerdown',activate,{capture:true,passive:true});
  document.addEventListener('keydown',activate,true);
  document.addEventListener('click',onClick,true);
  document.addEventListener('change',onChange,true);
  document.addEventListener('visibilitychange',alwaysMuteOnHide);
  window.addEventListener('storage',sync);
  return()=>{
   document.removeEventListener('pointerdown',activate,true);document.removeEventListener('keydown',activate,true);
   document.removeEventListener('click',onClick,true);document.removeEventListener('change',onChange,true);
   document.removeEventListener('visibilitychange',alwaysMuteOnHide);window.removeEventListener('storage',sync);
   player.dispose();if(audio===player)audio=null;
  };
 },[]);
 return children;
}

export function AudioToggle(){
 const on=useSyncExternalStore(subscribe,()=>enabled);
 return <button type="button" className="ml-utility ml-sound-toggle" data-sfx="mute" aria-label="音效" aria-pressed={on}
  title={on?'关闭音效':'开启音效'} onClick={()=>{setEnabled(!on);if(!on)audio?.play('on');}}>
  <svg viewBox="0 0 20 20" width="17" height="17" fill="none" aria-hidden="true">
   <path d="M3 8h3l4-3v10l-4-3H3z" fill="currentColor"/>
   {on?<path d="M12 7.5a3.5 3.5 0 0 1 0 5m1.8-7.3a6.3 6.3 0 0 1 0 9.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>:<path d="m13 8 4 4m0-4-4 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>}
  </svg><span>音效</span>
 </button>;
}

export function useTableSound(room:RoomSnapshot|null,visible:boolean,hotseatGate=false){
 const last=useRef<CueChange['cursor']>(null);
 useEffect(()=>{
  if(!visible)audio?.stopBoard();
  const change=tabletopSound(last.current,{room,visible,hotseatGate,now:performance.now()});
  last.current=change.cursor;
  if(change.cue)audio?.play(change.cue,change.strength);
 },[room,visible,hotseatGate]);
}
