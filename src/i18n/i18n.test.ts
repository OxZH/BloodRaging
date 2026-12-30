import { describe, expect, it } from 'vitest';
import { ALL_CARDS } from '../engine/effectRegistry';
import { en } from './en';
import { formatLog, tr } from './index';
import { zh } from './zh';

describe('i18n', () => {
  it('English and Chinese define exactly the same keys', () => {
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort());
  });

  it('every card effect has text in both languages', () => {
    for (const c of ALL_CARDS) {
      expect(en[`fx.${c.effect}`], c.effect).toBeTruthy();
      expect(zh[`fx.${c.effect}`], c.effect).toBeTruthy();
    }
  });

  it('formats structured log entries and falls back to the key', () => {
    const line = formatLog('zh', { id: 1, key: 'log.pillageStart', params: { clan: 'wolf', place: 'elvagar' } });
    expect(line).toContain('狼');
    expect(line).toContain('埃尔瓦加');
    expect(tr('en', 'nope.missing')).toBe('nope.missing');
  });
});
