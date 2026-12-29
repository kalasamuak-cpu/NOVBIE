import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_USER_STATE_COPY,
  NOVBIE_ID_PATTERN,
  canTransitionFriendRequest,
  deterministicPairId,
  filterConversations,
  formatConversationPreview,
  generateNovbieId,
  normalizeUsername,
  searchMessagesInList,
  toggleReactionMap,
  validateRegistrationForm,
  validateUsername,
} from './chatEngine';
import type { ChatMessage, Conversation } from '../types/novbie';

test('normalizeUsername and validateUsername match blueprint rules', () => {
  assert.equal(normalizeUsername('  @Alex.Novbie_01 '), 'alex.novbie_01');
  assert.equal(validateUsername('@alex.novbie_01').valid, true);
  assert.equal(validateUsername('ab').valid, false);
  assert.equal(validateUsername('bad..name').valid, false);
  assert.equal(validateUsername('bad name!').valid, false);
});

test('validateRegistrationForm validates required fields and password match', () => {
  const bad = validateRegistrationForm({
    displayName: '',
    username: 'alex',
    email: 'alex@example.com',
    password: 'password123',
    confirmPassword: 'password123',
  });
  assert.equal(bad.valid, false);

  const mismatch = validateRegistrationForm({
    displayName: 'Alex',
    username: 'alex_24',
    email: 'alex@example.com',
    password: 'password123',
    confirmPassword: 'other',
  });
  assert.equal(mismatch.valid, false);

  const good = validateRegistrationForm({
    displayName: 'Alex',
    username: '@alex_24',
    email: 'alex@example.com',
    password: 'password123',
    confirmPassword: 'password123',
  });
  assert.equal(good.valid, true);
});

test('generateNovbieId and deterministicPairId produce valid deterministic formats', () => {
  const id = generateNovbieId('user12345');
  assert.match(id, NOVBIE_ID_PATTERN);
  assert.equal(deterministicPairId('uid_b', 'uid_a'), 'uid_a_uid_b');
  assert.equal(deterministicPairId('uid_a', 'uid_b'), 'uid_a_uid_b');
});

test('canTransitionFriendRequest prevents sender self-accept and enforces state transitions', () => {
  assert.equal(canTransitionFriendRequest('pending', 'accepted', 'u1', 'u1', 'u2'), false);
  assert.equal(canTransitionFriendRequest('pending', 'accepted', 'u2', 'u1', 'u2'), true);
  assert.equal(canTransitionFriendRequest('pending', 'declined', 'u2', 'u1', 'u2'), true);
  assert.equal(canTransitionFriendRequest('pending', 'cancelled', 'u1', 'u1', 'u2'), true);
  assert.equal(canTransitionFriendRequest('declined', 'accepted', 'u2', 'u1', 'u2'), false);
});

test('filterConversations, searchMessagesInList, toggleReactionMap, and empty copy behave accurately', () => {
  assert.equal(EMPTY_USER_STATE_COPY.homeTitle, 'Welcome to NOVBIE.');

  const convs: Conversation[] = [
    {
      id: 'c1',
      type: 'direct',
      participantIds: ['u1', 'u2'],
      adminIds: ['u1', 'u2'],
      createdBy: 'u1',
      lastMessageText: 'See you at 5pm',
      unreadCounts: { u1: 2, u2: 0 },
    },
    {
      id: 'c2',
      type: 'group',
      name: 'Design Team',
      participantIds: ['u1', 'u2', 'u3'],
      adminIds: ['u1'],
      createdBy: 'u1',
      lastMessageText: 'Specs uploaded',
      unreadCounts: { u1: 0 },
    },
  ];

  assert.equal(filterConversations(convs, 'unread', '', 'u1', { u2: 'Raka' }).length, 1);
  assert.equal(filterConversations(convs, 'groups', '', 'u1', { u2: 'Raka' })[0].id, 'c2');
  assert.equal(filterConversations(convs, 'all', 'raka', 'u1', { u2: 'Raka' })[0].id, 'c1');

  const msgs: ChatMessage[] = [
    { id: 'm1', senderId: 'u1', type: 'text', text: 'Connect beyond distance' },
    { id: 'm2', senderId: 'u2', type: 'text', text: 'Deleted note', deleted: true },
  ];
  assert.equal(searchMessagesInList(msgs, 'beyond').length, 1);
  assert.equal(searchMessagesInList(msgs, 'deleted').length, 0);
  assert.equal(formatConversationPreview(msgs[1]), 'Message removed');

  const added = toggleReactionMap(undefined, '❤️', 'u1');
  assert.deepEqual(added, { '❤️': ['u1'] });
  const removed = toggleReactionMap(added, '❤️', 'u1');
  assert.deepEqual(removed, {});
});
