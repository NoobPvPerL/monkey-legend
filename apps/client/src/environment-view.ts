import {hasClassicPatch,mapForVersion} from '../../../packages/game-data/src/index';
interface EnvironmentView {version:string;round:number;classic?:{poison:string[];bombs:string[];bombRound?:number};events:{type:string;text:string}[]}
// Last-round history is a display record, never a forecast or damage input.
export function lastBombing(game:EnvironmentView):{regions:string[];round:number;label:string}{
 const event=game.events.findLast(e=>e.type==='environment'),match=event?.text.match(/第(\d+)轮末，轰炸：(.*)/);
 const allowed=mapForVersion(game.version).regions;
 const recovered=(match?.[2].split('、')??[]).filter(r=>Object.hasOwn(allowed,r));
 const regions=[...(game.classic?.bombs.length?game.classic.bombs:recovered)];
 const round=game.classic?.bombs.length&&game.classic.bombRound?game.classic.bombRound:Number(match?.[1]??0);
 return {regions,round,label:regions.length?`最近第${round}轮轰炸：${regions.join('、')}；本轮轮末重新抽取`:'尚未进行轮末轰炸'};
}
export const poisonLimit=(version:string)=>hasClassicPatch(version)?11:8;
export const classicEnvironmentText=(version:string)=>hasClassicPatch(version)?'每轮开始，最多再有 2 个地区永久变成毒区。山洞、教学楼、操场和办公室永远不进毒圈。其余 11 个地区都变成毒区后，教学楼、操场和办公室也可能被炸。每轮结束随机轰炸 2 个地区，通常不提前公布。\n连续 3 个自己的回合都在山洞结束，就扣 2 AP（最低扣到 0），再受 1 点伤害，护盾能挡。离开山洞就重新计数。\n连续几轮在同一区域被环境伤害打掉血，伤害会翻倍。换区或有一轮没因此掉血，就重新算。第 5 轮高唐农场封闭。不限 12 轮，活到最后的人或队伍获胜。':'每轮开始新增 2 个永久室内毒区，轮末随机轰炸 2 个不同的室外地区，不提前公布。环境伤害从 1 点算起，护盾能挡。在同一区域连续几轮因此掉血，伤害就会翻倍。换区或有一轮没因此掉血，就重新算。\n山洞不受影响。第 5 轮高唐农场封闭，已经在里面的人可以留下，也可以离开。不限 12 轮，活到最后的人或队伍获胜。';
