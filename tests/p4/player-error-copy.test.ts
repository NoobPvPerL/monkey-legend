import { describe, expect, it } from 'vitest';
import { playerError } from '../../apps/client/src/player-error-copy';

describe('玩家看到的操作提示', () => {
  it('不改空消息、未知错误和带具体数值的反馈，也不做子串匹配', () => {
    for (const original of ['', '  ', 'toString', '__proto__', '新规则：房间已满', 'AP不足：需要3 AP，当前2 AP']) {
      expect(playerError(original)).toBe(original);
    }
  });

  it('没有回执时只重试原操作，不声称成功或失败', () => {
    const uncertain = playerError('操作结果尚未确认，请重试原请求');
    expect(uncertain).toContain('还没收到');
    expect(uncertain).toContain('「重试原操作」');
    expect(uncertain).not.toMatch(/重新提交|失败|成功|没生效/);
    expect(playerError(uncertain)).toBe(uncertain);
    expect(playerError('消息结果尚未确认，请重试原请求')).toContain('「重试原消息」');
    expect(playerError('连接结果尚未确认，请重试原入房请求')).toContain('原来的入房请求');
  });

  it('区分重复操作、同编号换内容、明确未提交和局面变化', () => {
    expect(playerError('重复命令')).toContain('没有重复执行');
    for (const error of ['同一请求编号不能替换内容', '同一请求编号不能更换内容']) {
      expect(playerError(error)).toContain('内容不一样');
      expect(playerError(error)).not.toMatch(/重试|重发|再次提交/);
    }
    expect(playerError('操作未提交，服务暂不可用')).toContain('没提交');
    expect(playerError('状态已更新，本次操作未发送，请重新确认')).toContain('没发出去');
    expect(playerError('对局状态已更新，本次操作未执行；请查看后重新确认。')).toContain('没生效');
  });

  it('区分续座、观战与被另一页面接管，不让玩家清理记录', () => {
    expect(playerError('该房间已有同名玩家，请使用原凭据恢复或换名')).toContain('恢复房间');
    expect(playerError('观众席已满（32人）')).toContain('32');
    expect(playerError('连接已被新页面接管，请停止重连')).toContain('另一个页面');
    expect(playerError('恢复凭据或玩家名不匹配，座位可能已释放')).toContain('可能');
    expect(playerError('进行中不释放座位；关闭页面后仍按原时限推进')).toContain('继续计时');
  });

  it('保留人数、时间、费用及落点限制，不把有多个原因的报错写成唯一原因', () => {
    expect(playerError('需要四人在线且全部准备')).toMatch(/4.*都在线.*都点了准备/);
    expect(playerError('发送过快，请间隔2秒')).toContain('2 秒');
    expect(playerError('X必须为正整数')).toContain('1 或更大的整数');
    expect(playerError('插队费用不足或须保留移动结算AP')).toContain('移动要花的 AP');
    expect(playerError('传送须为距离≤3的空陆地')).toContain('距离不超过 3 的空陆地');
    expect(playerError('同行对象或落点不合法')).toMatch(/人.*或.*落点/);
    expect(playerError('选择窗口或操作者无效')).toMatch(/失效.*或.*别人选/);
  });
});
