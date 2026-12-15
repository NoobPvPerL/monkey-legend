import {useState} from 'react';
import {hasP4G4Rules,mapForVersion,runtimeForVersion} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame} from '../../../packages/online/src/protocol';
import Dialog from './Dialog';
import {g4ActionReason,g4CellChoice,g4ChoiceKind,g4ChoiceLabels,g4TargetChoice,isDying} from './p4-g4-controls';

type Props={game:OnlineGame;seat:number;blocked:boolean;send:(intent:Intent)=>void};
const seatLabel=(game:OnlineGame,i:number)=>'S'+(i+1)+' · '+runtimeForVersion(game.version).characters[game.players[i].character].name;
export function G4Rules({game}:{game:OnlineGame}){
 if(!hasP4G4Rules(game.version))return null;
 return <div className="g4-rules"><h4>第四批神牌</h4>
  <p>有救援机会时，0 生命只是临危，不等于淘汰。Q博确认觉醒后恢复 1 生命，不再受有限生命上限；重装是独立可选项，额外回合结束后续接原回合。</p>
  <p>嚎可以消耗 howl 治疗或临危恢复，也可花 2 AP 推开或封禁其他席位。真正的man 发动连肘要支付当下全部 AP 和手牌；只有实际伤害和合法撞位才能续击，最多涉及三个不同席位。</p>
  <p>生活委员的虚构棋子不属于 191 张牌。只显示当前位置，移动、放置与补放由拥有选择权的人操作；水域结算不会在该格留下棋子。</p>
 </div>;
}
export function G4Status({game,seat}:{game:OnlineGame;seat:number}){
 if(!hasP4G4Rules(game.version)||!game.g4)return null;
 const g=game.g4,player=game.players[seat],uncapped=player.character==='god-004'&&player.uncappedHp;
 const dying=g.dying.includes(seat),seal=g.silence[seat],howl=g.howl[seat],vulnerable=g.vulnerability[seat];
 if(!dying&&!uncapped&&!seal&&howl==null&&!vulnerable)return null;
 return <div className="g4-status" aria-label={`S${seat+1} 神牌状态`}>
  {dying&&<span title="归零流程未完成，尚未确认淘汰">临危</span>}
  {uncapped&&<span title="Q博已经觉醒，不受有限生命上限">无生命上限</span>}
  {vulnerable&&<span title="受到的适用正伤害增加">易伤</span>}
  {seal>0&&<span title="暂不能使用主动技能">封禁 {seal}</span>}
  {howl!=null&&<span title="可用于嚎的治疗与临危恢复">howl {howl}</span>}
 </div>;
}
export function G4Suspended({game}:{game:OnlineGame}){
 if(!hasP4G4Rules(game.version)||!game.choice||game.clock.since!==null||!g4ChoiceKind(game.choice.kind))return null;
 return <span className="g4-suspended" title="等待当前选择；结束后由规则恢复结算或原行动">原行动暂停</span>;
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
 if(g4TargetChoice(c.kind))return <div className="g4-choice"><span>{title}。{c.kind==='g4-elbow-first'?'发动将支付当前全部 AP 和实体手牌。':'无需重复支付。'}</span>
  <div className="g4-picker" role="group" aria-label="可选连肘目标">{(c.targets??[]).map(target=><button key={target} type="button" disabled={blocked} onClick={()=>pick({target})}>{seatLabel(game,target)}</button>)}</div>{decline}</div>;
 const confirm=c.kind==='g4-awaken'?'确认觉醒 · 恢复 1 生命':c.kind==='g4-reload'?'确认重装 · 弃现有手牌':'消耗 3 howl · 临危恢复';
 const note=c.kind==='g4-awaken'?'恢复后不设有限生命上限。重装会另行提示。':c.kind==='g4-reload'?'弃掉现有手牌，从真实牌堆补至多 5 张，补足标准 AP。需要时在安全处插入个人回合。':'消耗 3 howl 尝试恢复 1 生命。';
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
   <p>{mode==='man'?`本次支付 ${p.ap} AP 和 ${p.handCount} 张实体手牌。只有实际伤害且完成合法撞位才能续击。`:'至多推开三席，可另选一席封禁主动技能；至少选择一项。'}</p>
   {mode==='howl'&&<fieldset><legend>推开 · 已选 {targets.length}/3</legend><div className="g4-picker">{a.howl.targets.map(i=><button key={i} type="button" aria-pressed={targets.includes(i)} disabled={blocked||!targets.includes(i)&&targets.length===3} onClick={()=>setTargets(prev=>prev.includes(i)?prev.filter(j=>j!==i):[...prev,i])}>{seatLabel(game,i)}</button>)}</div></fieldset>}
   <fieldset><legend>{mode==='man'?'首个目标':'封禁 · 可选 1 席'}</legend><div className="g4-picker">{(mode==='man'?a.man.targets:a.howl.sealTargets).map(i=><button key={i} type="button" disabled={blocked} aria-pressed={target===i} onClick={()=>setTarget(x=>x===i?undefined:i)}>{seatLabel(game,i)}</button>)}</div></fieldset>
   <footer><button type="button" className="primary" disabled={blocked||!!g4ActionReason(game,seat,intent)} onClick={()=>submit(intent)}>{mode==='man'?'确认支付并发动连肘':'确认 howl · 2 AP'}</button></footer>
  </Dialog>}
 </>;
}
