import {expect,it,vi} from 'vitest';
import {createGameAudio,soundCredits,type AudioCue} from '../../apps/client/src/game-audio';
import {buttonSound} from '../../apps/client/src/AudioControls';
import {tabletopSound} from '../../apps/client/src/table-sound-events';
import type {RoomSnapshot} from '../../packages/online/src/protocol';

async function settle(){for(let i=0;i<12;i++)await Promise.resolve();}
function fixture(state='suspended'){
 let now=0,hidden=false;
 const starts:{sample:string;gain:number;stopped:boolean}[]=[];
 const context={state,destination:{},resume:vi.fn(async()=>{context.state='running';}),close:vi.fn(async()=>{context.state='closed';}),
  createBufferSource:()=>{const voice={sample:'',gain:0,stopped:false};return {
   set buffer(b:{id:string}){voice.sample=b.id;},connect(g:{gain:{value:number}}){voice.gain=g.gain.value;},
   start:()=>{starts.push(voice);},stop:()=>{voice.stopped=true;},disconnect:vi.fn(),
  };},
  createGain:()=>({connect:vi.fn(),disconnect:vi.fn(),gain:{value:0}})};
 const create=vi.fn(()=>context as unknown as AudioContext);
 const decode=vi.fn(async(_ctx:AudioContext,key:AudioCue)=>
  (key==='play'?[{id:'play'},{id:'play-2'}]:[{id:key}]) as unknown as AudioBuffer[]);
 const audio=createGameAudio(create,{now:()=>now,hidden:()=>hidden,decode});
 return {audio,context,create,decode,starts,advance:(ms:number)=>{now+=ms;},setHidden:()=>{hidden=true;}};
}
it('a passive board update never unlocks audio; the first click survives the browser unlock',async()=>{
 const f=fixture();f.audio.play('play');expect(f.create).not.toHaveBeenCalled();
 f.audio.play('tap');await settle();
 expect(f.create).toHaveBeenCalledTimes(1);expect(f.context.resume).toHaveBeenCalledTimes(1);
 expect(f.starts.map(x=>x.sample)).toEqual(['tap']);
});
it('never plays a stale click or queued public action after late decode',async()=>{
 const f=fixture();f.audio.play('confirm');f.audio.play('dice');f.advance(500);await settle();
 expect(f.starts).toEqual([]);
 expect(f.audio.play('tap')).toBe(true);
});
it('alternates recorded clips, caps simultaneous voices and avoids repeat click bursts',async()=>{
 const f=fixture('running');f.audio.activate();await settle();
 expect(f.audio.play('play',.7)).toBe(true);expect(f.audio.play('play')).toBe(false);
 f.advance(200);expect(f.audio.play('play')).toBe(true);
 f.advance(200);expect(f.audio.play('pawn')).toBe(false);
 expect(f.audio.play('dice')).toBe(true);
 expect(f.starts.map(x=>x.sample)).toEqual(['play','play-2','dice']);
 expect(f.starts[0].stopped).toBe(true);expect(f.starts[0].gain).toBeLessThan(f.starts[1].gain);
});
it('stops output when muted, and muting never queues audio to replay later',async()=>{
 const f=fixture('running');f.audio.activate();await settle();
 expect(f.audio.play('ready')).toBe(true);f.audio.setEnabled(false);
 expect(f.starts[0].stopped).toBe(true);
 expect(f.audio.play('dice')).toBe(false);f.audio.setEnabled(true);
 expect(f.starts).toHaveLength(1);f.setHidden();expect(f.audio.play('play')).toBe(false);
 f.audio.dispose();f.audio.dispose();expect(f.context.close).toHaveBeenCalledTimes(1);
});
it('retries after blocked autoplay and never throws on an unsupported browser',async()=>{
 const f=fixture();f.context.resume.mockRejectedValueOnce(new Error('blocked'));
 f.audio.activate();await settle();expect(f.audio.play('play')).toBe(false);
 f.audio.activate();await settle();expect(f.audio.play('play')).toBe(true);
 expect(f.context.resume).toHaveBeenCalledTimes(2);
 const unavailable=createGameAudio(()=>{throw new Error('no audio');});
 expect(()=>{unavailable.play('tap');unavailable.play('dice');unavailable.dispose();}).not.toThrow();
});
function button({attrs={},matches=[],inert=false}:{attrs?:Record<string,string>;matches?:string[];inert?:boolean}={}){
 return {getAttribute:(key:string)=>attrs[key]??null,closest:()=>inert?{}:null,matches:(selector:string)=>selector.split(',').some(x=>matches.includes(x))} as unknown as Element;
}
it('gives accepted UI clicks distinct sounds without depending on button text',()=>{
 expect(buttonSound(button())).toBe('tap');
 expect(buttonSound(button({attrs:{role:'switch','aria-checked':'false'}}))).toBe('on');
 expect(buttonSound(button({attrs:{role:'switch','aria-checked':'true'}}))).toBe('off');
 expect(buttonSound(button({matches:['.primary']}))).toBe('confirm');
 expect(buttonSound(button({matches:['.ml-leave']}))).toBe('back');
 expect(buttonSound(button({attrs:{'data-sfx':'ready'}}))).toBe('ready');
 for(const b of [button({matches:[':disabled']}),button({matches:['[role="gridcell"]']}),button({inert:true}),button({attrs:{'data-sfx':'mute'}})]) expect(buttonSound(b)).toBeNull();
});
type Scene={revision?:number;active?:number;turn?:number;epoch?:number;noGame?:boolean;events?:{seq:number;type:string;roll?:number}[];cells?:string[];hiddenChoice?:boolean;watch?:boolean;god?:boolean};
function scene({revision=3,active=1,turn=1,epoch=1,noGame=false,events=[],cells=['r1c1','r2c2'],hiddenChoice=false,watch=false,god=false}:Scene={}):RoomSnapshot{
 const neverRead=()=>{throw Error('audio must not consult private/irrelevant data');};
 const players=cells.map((cell,seat)=>({cell,seat,character:god?'god-001':'character-001',
  get hand(){return neverRead();},get handCount(){return neverRead();}}));
 return {roomId:'room',matchId:'match',status:noGame?'drafting':'playing',seat:watch?null:0,role:watch?'spectator':'player',epoch,
  get draft(){return neverRead();},
  game:noGame?null:{version:god?'web-v0.1.29':'web-v0.1.25',revision,active,stage3:{turn},phase:hiddenChoice?'choice':'action',result:null,players,round:1,
   choice:hiddenChoice?{get cards(){return neverRead();},get kind(){return neverRead();}}:null,
   events:events.map(e=>({...e,get text(){return neverRead();}}))},
 } as unknown as RoomSnapshot;
}
const frame=(room:RoomSnapshot|null,visible=true,hotseatGate=false,now=0)=>({room,visible,hotseatGate,now});
const d1={type:'dice',seq:10,roll:6},d2={type:'dice',seq:11,roll:3};
it('dedupes public dice across broadcasts and skips existing history on both mount and resume',()=>{
 const first=tabletopSound(null,frame(scene({events:[d1]})));
 expect(first.cue).toBeNull();
 const next=tabletopSound(first.cursor,frame(scene({events:[d1,d2],revision:4})));
 expect(next.cue).toBe('dice');
 const again=tabletopSound(next.cursor,frame(scene({events:[d1,d2],revision:4})));
 expect(again.cue).toBeNull();
 const reconnected=tabletopSound(again.cursor,frame(scene({epoch:2,events:[d1,d2,{...d2,seq:12}],revision:5})));
 expect(reconnected.cue).toBeNull();
});
it('ignores private draft and choice data; reveals a god only when the character is public',()=>{
 const draft=tabletopSound(null,frame(scene({noGame:true})));
 const revealed=tabletopSound(draft.cursor,frame(scene({revision:0,god:true,hiddenChoice:true})));
 expect(revealed.cue).toBe('god');
 const privateChoice=tabletopSound(revealed.cursor,frame(scene({revision:1,hiddenChoice:true})));
 expect(privateChoice.cue).toBeNull();
 expect(tabletopSound(null,frame(scene({god:true})))).toMatchObject({cue:null});
});
it('uses actual public position changes and keeps routine observer play quieter',()=>{
 const a=tabletopSound(null,frame(scene({watch:true})));
 const moved=tabletopSound(a.cursor,frame(scene({watch:true,revision:4,cells:['r1c2','r2c2']})));
 expect(moved.cue).toBe('pawn');expect(moved.strength).toBeLessThan(1);
 const drawn=tabletopSound(moved.cursor,frame(scene({watch:true,revision:5,cells:['r1c2','r2c2'],events:[{type:'draw',seq:1}]})));
 expect(drawn.cue).toBe('draw');
 const played=tabletopSound(drawn.cursor,frame(scene({watch:true,revision:6,cells:['r1c2','r2c2'],events:[{type:'play',seq:2},{type:'draw',seq:3}]})));
 expect(played.cue).toBe('play');
});
it('stays silent behind a hotseat curtain, skips stale events there, and rings once on a real turn',()=>{
 const a=tabletopSound(null,frame(scene()));
 const masked=tabletopSound(a.cursor,frame(null,false,true,100));
 expect(masked.cue).toBeNull();
 const reveal=tabletopSound(masked.cursor,frame(scene({active:0,turn:2,revision:4,events:[d1]}),true,false,4000));
 expect(reveal.cue).toBe('turn');
 expect(tabletopSound(reveal.cursor,frame(scene({active:0,turn:2,revision:5,events:[d1]})))).toMatchObject({cue:null});
 const cover=tabletopSound(a.cursor,frame(null,false,true,100));
 expect(tabletopSound(cover.cursor,frame(scene({revision:4,cells:['r1c2','r2c2']}),true,false,4000))).toMatchObject({cue:null});
});
it('carries reusable CC0 credit information independently of network access',()=>{
 expect(soundCredits.license).toBe('CC0-1.0');
 expect(soundCredits.sources).toHaveLength(7);
});
