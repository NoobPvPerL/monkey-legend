import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {OnlineGame} from '../../../packages/online/src/protocol';
import './tabletop/dice.css';

export const RESULT_MS=1500;
type Roll={seq:number;reason:string;roll:number};

// Only the server's public die events are eligible. Never infer rolls from a
// choice, a card, or the text of an event with a missing/redacted roll.
export function newRolls(events:OnlineGame['events'],cursor:number):Roll[]{
 const rolls:Roll[]=[];
 for(const {type,seq,roll,text} of events){
  if(seq<=cursor||type!=='dice'||roll===undefined||!Number.isInteger(roll)||roll<1||roll>6)continue;
  cursor=seq;
  rolls.push({seq,roll,reason:text.match(/^(.+)：d6 = [1-6]$/)?.[1]??'掷骰'});
 }
 return rolls;
}

// Keep the existing three-roll limit, but don't evict a die mid-throw or
// during its reading time when a new burst arrives.
export function enqueue(queue:Roll[],incoming:Roll[]){
 return queue.length?[queue[0],...[...queue.slice(1),...incoming].slice(-2)]:incoming.slice(-3);
}

const pips=[[],[5],[3,7],[3,5,7],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]];
// Rotate the same right-handed d6 to face the viewer; opposite faces sum to 7.
const adjacent=[[0,0],[3,2],[3,6],[6,2],[1,2],[3,1],[4,2]];
export function DiceFaces({value}:{value:number}){
 const [right,top]=adjacent[value];
 return <>{[value,right,top,7-value,7-right,7-top].map((face,i)=>
  <div key={i} className="dice-side">
   <div className="dice-face" data-value={face}>
    {pips[face].map(n=><i key={n} style={{gridArea:Math.ceil(n/3)+' / '+((n-1)%3+1)}}/>)}
   </div>
  </div>
 )}</>;
}

function DiceRoll({die,advance}:{die:Roll;advance:(seq:number)=>void}){
 const cube=useRef<HTMLDivElement>(null);
 const [landed,setLanded]=useState(false);
 useLayoutEffect(()=>{
  // Start the reading time at actual landing, not at event receipt. A
  // reduced-motion stylesheet removes the throw, so settle before first paint.
  const throwAnimation=cube.current?.getAnimations()[0];
  if(!throwAnimation){setLanded(true);return;}
  let active=true;
  function settle(){if(active)setLanded(true);}
  void throwAnimation.finished.then(settle,settle);
  return ()=>{active=false;};
 },[]);
 useEffect(()=>{
  if(!landed)return;
  const timer=setTimeout(()=>advance(die.seq),RESULT_MS);
  return ()=>clearTimeout(timer);
 },[landed,die.seq,advance]);
 return <div className="dice-effect" data-phase={landed?'landed':'rolling'}>
  <div className="dice-felt">
   <div className="dice-reason">{die.reason}</div>
   <div className="dice-stage" aria-hidden="true">
    <div className="dice-cube" ref={cube}><DiceFaces value={die.roll}/></div>
   </div>
   <strong className="dice-result" aria-label={landed?'骰子结果'+die.roll:undefined}>
    {landed?<><b>{die.roll}</b> 点</>:'掷骰中'}
   </strong>
   <button type="button" className="ml-utility" aria-label="跳过掷骰动画" title="跳过" onClick={()=>advance(die.seq)}>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4">
     <path d="m5 6 6 6-6 6m8-12 6 6-6 6"/>
    </svg>
   </button>
  </div>
 </div>;
}

export default function DiceQueue({events}:{events:OnlineGame['events']}){
 // A new match, reconnect, seat handoff or re-enabling effects mounts a
 // fresh queue at the latest snapshot, rather than replaying its history.
 const cursor=useRef(events.at(-1)?.seq??0);
 const [queue,setQueue]=useState<Roll[]>([]);
 useEffect(()=>{
  const incoming=newRolls(events,cursor.current);
  cursor.current=Math.max(cursor.current,events.at(-1)?.seq??0);
  if(incoming.length)setQueue(old=>enqueue(old,incoming));
 },[events]);
 const advance=useCallback((seq:number)=>setQueue(old=>old[0]?.seq===seq?old.slice(1):old),[]);
 const die=queue[0];
 return die?<DiceRoll key={die.seq} die={die} advance={advance}/>:null;
}
