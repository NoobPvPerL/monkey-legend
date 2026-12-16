import bank from './tabletop-sounds.json';

const clips=bank.clips;
export type AudioCue=keyof typeof clips;
export type BoardCue='draw'|'play'|'pawn'|'dice'|'turn'|'god';
type InputCue=Exclude<AudioCue,BoardCue>;
type Lane='input'|'board';
export const soundCredits=bank.credits;

const inputCues=new Set<InputCue>(['tap','on','off','confirm','back','ready']);
const level:Record<AudioCue,number>={tap:.43,on:.46,off:.46,back:.43,confirm:.46,ready:.5,draw:.48,play:.51,pawn:.52,dice:.55,turn:.58,god:.54};
const priority=new Set<AudioCue>(['dice','turn','god']);
const bufferWait=240;
const binary=(base64:string)=>Uint8Array.from(atob(base64),x=>x.charCodeAt(0)).buffer;
type Decode=(ctx:AudioContext,key:AudioCue)=>Promise<AudioBuffer[]>;
const decode:Decode=(ctx,key)=>Promise.all(clips[key].map(value=>ctx.decodeAudioData(binary(value))));
type AudioOptions={enabled?:boolean;now?:()=>number;hidden?:()=>boolean;decode?:Decode};

/** A page-local player. Missing support, blocked autoplay and failed clips never affect gameplay. */
export function createGameAudio(create:()=>AudioContext,options:AudioOptions={}){
 const now=options.now??(()=>performance.now()),hidden=options.hidden??(()=>false),read=options.decode??decode;
 let context:AudioContext|null=null,enabled=options.enabled??true,disposed=false,order=0;
 const buffers=new Map<AudioCue,AudioBuffer[]>(),loading=new Set<AudioCue>(),take=new Map<AudioCue,number>();
 const last=new Map<AudioCue,number>();
 const playing=new Map<AudioBufferSourceNode,{lane:Lane;key:AudioCue;order:number}>();
 let lastBoard=-Infinity,lastInput=-Infinity;
 let pending:{key:InputCue;at:number}|null=null,resuming=false;
 function stop(source:AudioBufferSourceNode){
  try{source.stop();}catch{/* Already ended. */}
  try{source.disconnect();}catch{/* Unsupported output. */}
  playing.delete(source);
 }
 function stopLane(lane?:Lane){for(const [source,value] of playing)if(!lane||value.lane===lane)stop(source);}
 function flush(){
  const p=pending;if(!p)return;
  if(!enabled||hidden()||now()-p.at>bufferWait){pending=null;return;}
  if(context?.state==='running'&&buffers.has(p.key)){pending=null;sound(p.key,1);}
 }
 function load(key:AudioCue,ctx:AudioContext){
  if(buffers.has(key)||loading.has(key))return;
  loading.add(key);
  void Promise.resolve().then(()=>read(ctx,key)).then(value=>{
   if(disposed||ctx!==context||!value.length)return;
   buffers.set(key,value);flush();
  }).catch(()=>{}).finally(()=>loading.delete(key));
 }
 function activate(){
  if(disposed||!enabled||hidden())return;
  try{
   context??=create();
   if(context.state==='closed')return;
   if(context.state!=='running'&&!resuming){
    resuming=true;
    void context.resume().then(flush).catch(()=>{}).finally(()=>{resuming=false;});
   }
   for(const key of Object.keys(clips) as AudioCue[])load(key,context);
   flush();
  }catch{/* Retry on a later first-party gesture. */}
 }
 function sound(key:AudioCue,strength:number){
  const ctx=context,data=buffers.get(key);
  if(!ctx||ctx.state!=='running'||!data?.length)return false;
  const input=inputCues.has(key as InputCue),t=now(),l:Lane=input?'input':'board';
  const debounce=input?55:priority.has(key)?215:120;
  if(t-(last.get(key)??-Infinity)<debounce||input&&t-lastInput<52||!input&&!priority.has(key)&&t-lastBoard<110)return false;
  const active=[...playing].filter(([,x])=>x.lane===l).sort((a,b)=>a[1].order-b[1].order);
  if(input&&active.length>=2||!input&&active.length>=2&&!priority.has(key))return false;
  if(!input&&active.length>=2)stop(active.find(([,x])=>!priority.has(x.key))?.[0]??active[0][0]);
  try{
   const index=take.get(key)??0,source=ctx.createBufferSource(),gain=ctx.createGain();
   source.buffer=data[index%data.length];take.set(key,index+1);
   gain.gain.value=level[key]*Math.max(0,Math.min(1,strength));
   source.connect(gain);gain.connect(ctx.destination);
   playing.set(source,{lane:l,key,order:order++});
   source.onended=()=>{playing.delete(source);source.disconnect();gain.disconnect();};
   source.start();
   last.set(key,t);if(input)lastInput=t;else lastBoard=t;
   return true;
  }catch{return false;}
 }
 return {
  activate,
  play(key:AudioCue,strength=1){
   if(disposed||!enabled||hidden())return false;
   if(inputCues.has(key as InputCue)){
    if(!context||context.state!=='running'||!buffers.has(key)){
     // At most one first click while the browser unlocks. Never replay delayed game events.
     pending={key:key as InputCue,at:now()};activate();return false;
    }
   }
   return sound(key,strength);
  },
  stopBoard(){stopLane('board');},
  setEnabled(value:boolean){enabled=value;if(!value){pending=null;stopLane();}},
  dispose(){
   if(disposed)return;
   disposed=true;pending=null;stopLane();buffers.clear();loading.clear();
   try{if(context&&context.state!=='closed')void context.close().catch(()=>{});}catch{/* Optional audio. */}
   context=null;
  },
 };
}
