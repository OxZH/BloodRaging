import { describe, expect, it } from 'vitest';
import { adjustMarchGroup } from './queries';

describe('adjustMarchGroup', () => {
  const pool = ['a', 'b', 'c', 'd'];

  it('adds one figure at a time and stops at the whole pool', () => {
    expect(adjustMarchGroup(pool, ['a'], 'more')).toEqual(['a', 'b']);
    expect(adjustMarchGroup(pool, ['b'], 'more')).toEqual(['b', 'a']);
    expect(adjustMarchGroup(pool, pool, 'more')).toEqual(pool);
  });

  it('removes the last picked figure and can empty the selection', () => {
    expect(adjustMarchGroup(pool, ['a', 'c', 'b'], 'less')).toEqual(['a', 'c']);
    expect(adjustMarchGroup(pool, ['a'], 'less')).toEqual([]);
  });

  it('selects everything for "all" and ignores ids that cannot march any more', () => {
    expect(adjustMarchGroup(pool, ['b'], 'all')).toEqual(pool);
    expect(adjustMarchGroup(pool, ['gone', 'a'], 'more')).toEqual(['a', 'b']);
  });
});
