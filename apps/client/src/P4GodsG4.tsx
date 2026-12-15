import {useState} from 'react';
import {hasP4G4Rules,mapForVersion,runtimeForVersion} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame} from '../../../packages/online/src/protocol';
import Dialog from './Dialog';
import {g4ActionReason,g4CellChoice,g4ChoiceKind,g4ChoiceLabels,g4TargetChoice,isDying} from './p4-g4-controls';

type Props={game:OnlineGame;seat:number;blocked:boolean;send:(intent:Intent)=>void};
const seatLabel=(game:OnlineGame,i:number)=>'S'+(i+1)+' · '+runtimeForVersion(game.version).characters[game.players[i].character].name;
export function G4Rules({game}:{game:OnlineGame}){
 if(!hasP4G4Rules(game.version))return null;
 return <div className="g4-rules"><h4>临危、连肘和棋子</h4>
  <p>血量归零时，只要还有人能救你，就不算淘汰。Q博可以觉醒，回到 1 点血，之后生命不再有上限。获救或觉醒后，重装与否由你决定。额外回合结束后，原来的回合继续。</p>
  <p>嚎可以花 3 点 howl 回 1 点血，第一次濒死时也能用它自救。花 2 AP 还能推人或封住主动技能，两招可以一起用。</p>
  <p>真正的man 发动连肘时，用光剩余 AP，弃掉所有手牌。每次肘击让对方掉血并把人撞开一格后，就能换个人接着肘。最多肘 3 人，不能重复。</p>
  <p>生活委员有 3 枚棋子，不占牌堆里的 191 张牌。大家都能看到棋子在哪儿，只有生活委员能放、移动或补放。在水里放棋子，效果立即触发，格子里不会留下棋子。</p>
 </div>;
}
export function G4Status({game,seat}:{game:OnlineGame;seat:number}){
 if(!hasP4G4Rules(game.version)||!game.g4)return null;
 const g=game.g4,player=game.players[seat],uncapped=player.character==='god-004'&&player.uncappedHp;
 const dying=g.dying.includes(seat),seal=g.silence[seat],howl=g.howl[seat],vulnerable=g.vulnerability[seat];
 if(!dying&&!uncapped&&!seal&&howl==null&&!vulnerable)return null;
 return <div className="g4-status" aria-label={`S${seat+1} 神牌状态`}>
  {dying&&<span title="血量归零，但还没被淘汰">临危</span>}
  {uncapped&&<span title="Q博已觉醒，生命不再有上限">无生命上限</span>}
  {vulnerable&&<span title="受到角色造成的伤害时，基础伤害加 1">易伤</span>}
  {seal>0&&<span title="暂不能使用主动技能">封禁 {seal}</span>}
  {howl!=null&&<span title="每 3 点 howl 能回 1 点血，第一次濒死时也能用来自救">howl {howl}</span>}
 </div>;
}
export function G4Suspended({game}:{game:OnlineGame}){
 if(!hasP4G4Rules(game.version)||!game.choice||game.clock.since!==null||!g4ChoiceKind(game.choice.kind))return null;
 return <span className="g4-suspended" title="等这次选择结束，原来的行动会继续">原行动暂停</span>;
}
export function g4TokenLabel(game:OnlineGame,cell:string):string{
 if(!hasP4G4Rules(game.version))return '';
 return (game.g4?.board.tokens??[]).filter(t=>t.cell===cell).map(t=>`S${t.actor+1} 棋子 ${t.id}`).join('、');
}
export function G4MapTokens({game,cell}:{game:OnlineGame;cell:string}){
 const title=g4TokenLabel(game,cell);if(!title)return null;
 return <span className="g4-board-token" aria-hidden="true" title={title}>棋</span>;
}

export function G4Choice({game,seat,blocked,send}:Props){
 const c=game.choice;
 if(!hasP4G4Rules(game.version)||!c||c.actor!==seat||!g4ChoiceKind(c.kind))return null;
 const title=g4ChoiceLabels[c.kind];
 const pick=(data:Omit<Extract<Intent,{type:'choose'}>,'type'|'choice'>)=>{const intent={type:'choose' as const,choice:c.id,...data};if(!blocked&&!g4ActionReason(game,seat,intent))send(intent);};
 const decline=<button type="button" disabled={blocked} onClick={()=>pick({accept:false})}>放弃本次选择</button>;
 if(g4CellChoice(c.kind)){
  const regions=mapForVersion(game.version).map,token=c.kind.startsWith('g4-token-');
  const data=token?c.data as {id?:number}|undefined:undefined;
  return <div className="g4-choice"><span>{title}{typeof data?.id==='number'?' · 棋子 '+data.id:''}。可点棋盘高亮格，也可从下方选择。</span>
   <div className="g4-picker" role="group" aria-label="合法落格">{(c.cells??[]).map(cell=><button key={cell} type="button" disabled={blocked} onClick={()=>pick({cell})}>{cell} · {regions[cell]?.region??''}</button>)}</div>{decline}</div>;
 }
 if(g4TargetChoice(c.kind))return <div className="g4-choice"><span>{title}。{c.kind==='g4-elbow-first'?'发动后会用光所有 AP，弃掉全部手牌。':'接着肘，不用再付 AP 或弃牌。'}</span>
  <div className="g4-picker" role="group" aria-label="可选连肘目标">{(c.targets??[]).map(target=><button key={target} type="button" disabled={blocked} onClick={()=>pick({target})}>{seatLabel(game,target)}</button>)}</div>{decline}</div>;
 const confirm=c.kind==='g4-awaken'?'确认觉醒 · 恢复 1 生命':c.kind==='g4-reload'?'确认重装 · 弃现有手牌':'消耗 3 howl · 临危恢复';
 const note=c.kind==='g4-awaken'?'觉醒后，生命不再有上限。接下来还能选择要不要重装。':c.kind==='g4-reload'?'弃光手牌，重新摸最多 5 张牌，并补足 AP。如果不是你的回合，等当前行动结束，你还能多行动一回合。':'花 3 点 howl 尝试自救，回 1 点血。';
 return <div className="g4-choice"><span>{title}。{note}</span>
  <div className="g4-picker"><button type="button" className="primary" disabled={blocked} onClick={()=>pick({accept:true})}>{confirm}</button>{decline}</div></div>;
}
export function G4Skills({game,seat,blocked,send}:Props){
 const [mode,setMode]=useState<'man'|'howl'|null>(null),[target,setTarget]=useState<number>(),[targets,setTargets]=useState<number[]>([]);
 const a=game.actions.stage4?.g4,p=game.players[seat];
 if(!hasP4G4Rules(game.version)||!a||game.active!==seat||game.phase!=='action'||game.choice||isDying(game,seat))return null;
 const submit=(intent:Intent)=>{if(!blocked&&!g4ActionReason(game,seat,intent)){send(intent);setMode(null);}};
 const close=()=>{setMode(null);setTargets([]);setTarget(undefined);};
 const intent:Intent=mode==='man'?{type:'skill',kind:'g4-man',target}:{type:'skill',kind:'g4-howl',targets,...(target===undefined?{}:{target})};
 return <>
  {p.character==='god-016'&&<button disabled={blocked||!a.man.available} onClick={()=>setMode('man')}>连肘 · 全部 AP 和手牌</button>}
  {p.character==='god-008'&&<><button disabled={blocked||!a.howl.available} onClick={()=>setMode('howl')}>howl · {a.howl.cost} AP</button><button disabled={blocked||!a.howl.healAvailable} onClick={()=>submit({type:'skill',kind:'g4-howl-heal'})}>消耗 3 howl · 治疗</button></>}
  {mode&&<Dialog className="g1-imagine g4-dialog" onClose={close} title={mode==='man'?'选择首位连肘目标':'howl：选择效果目标'}>
   <p>{mode==='man'?`确认后，你会用光剩下的 ${p.ap} AP，弃掉手上全部 ${p.handCount} 张牌。对方掉了血，又被你撞开一格，你就能接着肘下一个。最多肘 3 人，不能重复。`:'最多把 3 个人各推开 1 格，还能封住 1 个人的主动技能，直到对方下次行动机会结束。推人和封技至少选一项，也可以一起用。'}</p>
   {mode==='howl'&&<fieldset><legend>推开 · 已选 {targets.length}/3</legend><div className="g4-picker">{a.howl.targets.map(i=><button key={i} type="button" aria-pressed={targets.includes(i)} disabled={blocked||!targets.includes(i)&&targets.length===3} onClick={()=>setTargets(prev=>prev.includes(i)?prev.filter(j=>j!==i):[...prev,i])}>{seatLabel(game,i)}</button>)}</div></fieldset>}
   <fieldset><legend>{mode==='man'?'首个目标':'封技 · 可选 1 人'}</legend><div className="g4-picker">{(mode==='man'?a.man.targets:a.howl.sealTargets).map(i=><button key={i} type="button" disabled={blocked} aria-pressed={target===i} onClick={()=>setTarget(x=>x===i?undefined:i)}>{seatLabel(game,i)}</button>)}</div></fieldset>
   <footer><button type="button" className="primary" disabled={blocked||!!g4ActionReason(game,seat,intent)} onClick={()=>submit(intent)}>{mode==='man'?'确认支付并发动连肘':'确认 howl · 2 AP'}</button></footer>
  </Dialog>}
 </>;
}
