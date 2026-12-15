import {describe, expect, it} from 'vitest';
import {runtimeForVersion} from '../../packages/game-data/src/index';
import {rolePlayerText} from '../../apps/client/src/role-readable';

describe('P4 ordinary role explanations', () => {
  const current = runtimeForVersion('web-v0.1.29').characters;
  const entries = Object.values(current).filter(role => role.id.startsWith('character-'));
  it.each([25, 26, 27, 28, 29])('covers the same 53 ordinary roles in v%i', n => {
    const version = 'web-v0.1.' + n;
    const catalog = runtimeForVersion(version).characters;
    expect(entries).toHaveLength(53);
    for (const {id, text} of entries) {
      expect(catalog[id].text, id).toBe(text);
      const shown = rolePlayerText(id, text, version);
      expect(shown, id).not.toBe(text);
      expect(shown, id).toMatch(/[一-龥]/);
      expect(shown, id).not.toMatch(/暂定|待验收|逻辑牌|位移链|N-0\d|FFA/);
    }
  });
  it('keeps old games, god cards and unknown IDs unchanged', () => {
    for (const version of ['web-v0.1.1', 'web-v0.1.20', 'web-v0.1.24', 'unknown']) {
      expect(rolePlayerText('character-037', '原文', version)).toBe('原文');
    }
    for (const id of ['god-001', 'character-099', 'toString']) {
      expect(rolePlayerText(id, '原文', 'web-v0.1.29')).toBe('原文');
    }
  });
  it('keeps P4-specific exceptions visible in the explanations', () => {
    const show = (id: string) => rolePlayerText('character-' + id, '', 'web-v0.1.29');
    expect(show('031')).toMatch(/十佳学子.*7/);
    expect(show('040')).toMatch(/通校.*云上学府/);
    expect(show('043')).toMatch(/十佳学子.*8/);
    expect(show('036')).toMatch(/护盾.*生命上限/);
    expect(show('015')).toContain('并列');
  });
});
