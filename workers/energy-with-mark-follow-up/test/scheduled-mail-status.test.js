import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyScheduledMailFailure } from '../src/index.js';

test('known mailbox access failures are visible as blocked or reauthorization-required', () => {
  assert.equal(classifyScheduledMailFailure('mailbox_not_connected'), 'blocked');
  assert.equal(classifyScheduledMailFailure('lark_scope_missing'), 'reauthorization_required');
  assert.equal(classifyScheduledMailFailure('mail_99991679'), 'reauthorization_required');
  assert.equal(classifyScheduledMailFailure('lark_mailbox_profile_http_400_99991679'), 'reauthorization_required');
  assert.equal(classifyScheduledMailFailure('refresh_http_400_20064'), 'reauthorization_required');
});

test('a concurrent refresh is deferred while unknown errors remain fatal', () => {
  assert.equal(classifyScheduledMailFailure('refresh_in_progress'), 'deferred');
  assert.equal(classifyScheduledMailFailure('d1_busy'), 'failed');
  assert.equal(classifyScheduledMailFailure('unclassified_infrastructure_error'), 'failed');
});
