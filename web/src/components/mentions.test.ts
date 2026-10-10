import { describe, expect, it } from 'vitest';
import { insertMention, mentionMatches, mentionQuery, startMention } from './social';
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
