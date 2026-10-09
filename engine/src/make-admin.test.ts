/** Who `pnpm make-admin` accepts, and how it prints a user. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describeUser, parseWho } from './make-admin.ts';

describe('parseWho', () => {
  it('reads an email (lowercased)', () => {
    assert.deepEqual(parseWho('  Owner@Example.com '), { kind: 'email', value: 'owner@example.com' });
  });
  it('reads US phone numbers in the usual shapes as E.164', () => {
    for (const p of ['(201) 555-0100', '201-555-0100', '2015550100', '1 201 555 0100', '+1 201 555 0100']) {
      assert.deepEqual(parseWho(p), { kind: 'phone', value: '+12015550100' }, p);
    }
  });
  it('keeps an international number that starts with +', () => {
    assert.deepEqual(parseWho('+44 20 7946 0958'), { kind: 'phone', value: '+442079460958' });
  });
  it('reads a Clerk user id', () => {
    assert.deepEqual(parseWho('user_2abcDEF123'), { kind: 'id', value: 'user_2abcDEF123' });
  });
  it('refuses anything else', () => {
    for (const p of ['', 'owner', '12345', 'owner@', 'user_', 'user_abc-def']) assert.equal(parseWho(p), null, p);
  });
});

describe('describeUser', () => {
  it('name · contact · id', () => {
    assert.equal(
      describeUser({ id: 'user_1', first_name: 'Jo', last_name: 'Smith', email_addresses: [{ email_address: 'jo@example.com' }] }),
      'Jo Smith · jo@example.com · user_1',
    );
  });
  it('falls back to the phone, and says when there is no name', () => {
    assert.equal(describeUser({ id: 'user_2', first_name: null, last_name: null, phone_numbers: [{ phone_number: '+12015550100' }] }), '(no name) · +12015550100 · user_2');
  });
});
