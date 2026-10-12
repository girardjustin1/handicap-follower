import { describe, expect, it } from 'vitest';
import { forgetAll, recall, remember } from './screenMemory';

describe('screen memory', () => {
  it('keeps each history entry apart: Back finds what you left, a new visit starts clean', () => {
    forgetAll();
    remember('feed-1', 'feed.tab', 'ideas');
    remember('feed-1', 'scroll:ideas', 840);
    expect(recall('feed-1', 'feed.tab')).toBe('ideas');
    expect(recall('feed-1', 'scroll:ideas')).toBe(840);
    expect(recall('feed-2', 'feed.tab')).toBeUndefined();
  });
  it('remembers nothing without an entry (Storybook)', () => {
    remember(null, 'feed.tab', 'ideas');
    expect(recall(null, 'feed.tab')).toBeUndefined();
  });
  it('drops the oldest entries past the limit', () => {
    forgetAll();
    for (let i = 0; i < 61; i++) remember(`e${i}`, 'x', i);
    expect(recall('e0', 'x')).toBeUndefined();
    expect(recall('e60', 'x')).toBe(60);
  });
});
