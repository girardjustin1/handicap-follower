import { describe, expect, it } from 'vitest';
import { insertMention, mentionMatches, mentionQuery, startMention } from './social';
import { splitMentions } from '../domain/mentions';
import type { Person } from '../domain/types';

const p = (id: string, name: string, handle: string, kind: Person['kind'] = 'user'): Person => ({ id, name, handle, hue: '#000', kind });
const kostos = p('kostos', 'Nick Kostos', 'TheKostos', 'handicapper');
const maya = p('u1', 'Maya Ortiz', 'mayabets');
const marc = p('u2', 'Marcus Lee', 'mlee');
const tom = p('u3', 'Tom Ma', 'tommy');
const engine = p('engine', 'ROAR', 'roar', 'engine');

describe('mentionQuery: the @partial at the end of the text', () => {
  it('finds it at the start or after a space', () => {
    expect(mentionQuery('@')).toBe('');
    expect(mentionQuery('@ma')).toBe('ma');
    expect(mentionQuery('good call @the')).toBe('the');
  });
  it('ignores emails, finished mentions and plain text', () => {
    expect(mentionQuery('me@ma')).toBeNull();
    expect(mentionQuery('@maya ')).toBeNull();
    expect(mentionQuery('no mention')).toBeNull();
  });
});

describe('mentionMatches: who you can mention', () => {
  const people = [kostos, maya, marc, tom, engine, maya];
  it('just "@" lists everyone in the conversation once, never the engine', () => {
    expect(mentionMatches(people, '').map((x) => x.id)).toEqual(['kostos', 'u1', 'u2', 'u3']);
  });
  it('filters by handle or any word of the name, prefixes first', () => {
    expect(mentionMatches(people, 'ma').map((x) => x.id)).toEqual(['u1', 'u2', 'u3']);
    expect(mentionMatches(people, 'kos').map((x) => x.id)).toEqual(['kostos']);
    expect(mentionMatches(people, 'BETS').map((x) => x.id)).toEqual(['u1']);
    expect(mentionMatches(people, 'zz')).toEqual([]);
  });
  it('caps the list', () => {
    expect(mentionMatches(people, '', 2)).toHaveLength(2);
  });
});

describe('inserting a mention', () => {
  it('swaps the @partial for @handle and a space', () => {
    expect(insertMention('nice @ma', 'mayabets')).toBe('nice @mayabets ');
    expect(insertMention('@', 'TheKostos')).toBe('@TheKostos ');
  });
  it('the @ button adds an @, with a space after a word', () => {
    expect(startMention('')).toBe('@');
    expect(startMention('agree')).toBe('agree @');
    expect(startMention('agree ')).toBe('agree @');
  });
});

describe('splitMentions: @handles in a posted take or reply', () => {
  const join = (text: string) => splitMentions(text).map((p) => (p.kind === 'text' ? p.text : `@${p.handle}`)).join('');
  it('finds mentions at the start or after whitespace, like the composer', () => {
    expect(splitMentions('@tony agreed, cc @TheKostos')).toEqual([
      { kind: 'mention', handle: 'tony' },
      { kind: 'text', text: ' agreed, cc ' },
      { kind: 'mention', handle: 'TheKostos' },
    ]);
    expect(splitMentions('line 1\n@dana')).toEqual([{ kind: 'text', text: 'line 1\n' }, { kind: 'mention', handle: 'dana' }]);
  });
  it('a trailing dot is punctuation; a dot inside stays', () => {
    expect(splitMentions('nice call @tony.')).toEqual([{ kind: 'text', text: 'nice call ' }, { kind: 'mention', handle: 'tony' }, { kind: 'text', text: '.' }]);
    expect(splitMentions('@a.b')).toEqual([{ kind: 'mention', handle: 'a.b' }]);
  });
  it('ignores emails, a bare @ and plain text', () => {
    expect(splitMentions('me@tony.com')).toEqual([{ kind: 'text', text: 'me@tony.com' }]);
    expect(splitMentions('@ and @.')).toEqual([{ kind: 'text', text: '@ and @.' }]);
    expect(splitMentions('no mentions')).toEqual([{ kind: 'text', text: 'no mentions' }]);
    expect(splitMentions('')).toEqual([]);
  });
  it('never loses text', () => {
    for (const t of ['@tony.', 'a @b @c. d', ' @x\t@y', 'me@x @y..', '@@z']) expect(join(t)).toBe(t);
  });
});
