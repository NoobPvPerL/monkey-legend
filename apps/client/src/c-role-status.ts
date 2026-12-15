import type {OnlineGame} from '../../../packages/online/src/protocol';
export function cRoleStatus(game:OnlineGame,seat:number):string|null {
 const c=game.stage3?.c,p=game.players[seat];if(!c||game.active!==seat)return null;
 if(game.stage3?.h&&p.character==='character-050')return '装备哥：每装好一件装备，可以免费摸 1 张牌。同盟共享装备效果、耐久和冷却，装备仍归原来的人。';
 if(game.stage3?.h&&p.character==='character-041')return '小：你不占格，可以和别人站在一起。每次连续移动时，每经过一名角色，你都能为这个人免费掷一次骰，同一个人只算一次。别人不能用躲避球选你。';
 if(p.character==='character-028'&&game.stage3?.g){const face=game.stage3.g.face[seat];return [null,'魔法有方1：这回合不能主动打攻击牌，仍能响应或打其他牌。','魔法有方2：这回合不能移动、传送或离场。出生、复活和返回棋盘不受影响。','魔法有方3：回合开始正常摸牌时，多摸 2 张。不能摸牌时也不会补发。','魔法有方4：回合开始时多得 2 AP，晓虫仍能截走超出的部分。','魔法有方5：被你打掉血但还活着的人会被标记。下次受伤时，在护盾抵挡前伤害加 1。到你的下回合开始时，标记消失。','魔法有方6：基础移动改为传送到地图上的高亮空格。费用和移动次数不变。'][face]??null;}
 if(game.stage3?.f){if(p.character==='character-007')return '没有手脚：唐车生效时才能移动。斩杀：弃 1 张手牌，选同一地区还剩 1～2 点血的其他角色。掷出奇数就直接淘汰对方。';if(p.character==='character-019')return '你的血量没有上限。“回满”算回 2 点血。每打出一张搏击操就回 1 点血，免费响应也算。';if(p.character==='character-036')return '干枯：基础移动时，起步掷出 6 才能离开水域。致命触须：你造成的伤害无视护盾，扣血时也扣生命上限。血量无上限的人只扣血。';}
 if(p.character==='character-016')return '不动：别人要移动你，得先问你。30 秒不选就算拒绝，自己移动不用确认。';
 if(p.character==='character-024')return '体育部部长：你或别人移动后，你可以免费往上下左右走 1 格。整段移动只触发一次，不是每步都能走。';
 if(p.character==='character-038'&&game.stage3?.e)return game.stage3.e.escapeUsed[seat]?'逃生演习：这回合已经用过了。回合结束时仍会发动「大班级先走」。':'逃生演习：花 2 AP 选一个地区，让其他人依次往那边走 1 格。最后离那里最远的人各受 1 点伤害，你自己不算。';
 if(p.character==='character-053'&&game.stage3?.d)return game.stage3.d.clanUsed[seat]?'鸡犬升天：这回合已经用过了。主动花光 AP 仍能触发「乞讨」。':'鸡犬升天：手里至少有 1 张牌时，可以弃光手牌，让自己和活着的队友各得 2 AP。每回合一次。';
 if(p.character==='character-029')return '准：你的躲避球不用掷命中骰，但对方的防护仍然有效。选一张手牌发动「变」，花 2 AP 当躲避球打出。';
 if(p.character==='character-047')return c.used[seat]?'这回合已经出过牌，不能再发动「睡觉」。':'睡觉：你还没出过牌。这回合一直不出牌也不用牌响应，下回合开始就多拿 2 AP。';
 if(p.character==='character-046')return c.blocked[seat]?'脚短：这回合不能再基础移动。地点传送仍要满足原本的条件。':c.feather[seat]?'手长：这回合用攻击牌不限距离，但仍要看对方是否免疫、这里能不能出这张牌。':null;
 return null;
}
