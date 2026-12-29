import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_USER_STATE_COPY,
  MAX_DISPLAY_NAME_LENGTH,
  NOVBIE_ID_PATTERN,
  USERNAME_PATTERN,
  VALID_DOC_ID_PATTERN,
  buildFriendRequestPayloads,
  canReadFriendRequestDoc,
  canTransitionFriendRequest,
  deterministicPairId,
  filterConversations,
  formatConversationPreview,
  generateNovbieId,
  isParticipantInPairId,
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

test('isParticipantInPairId and canReadFriendRequestDoc enforce safe non-existent and existing read rules', () => {
  const uidA = 'abc123UID';
  const uidB = 'xyz789UID';
  const uidOther = 'otherUID999';
  const pairId = deterministicPairId(uidA, uidB);

  // Reading non-existent friend request by legitimate participant is allowed
  assert.equal(isParticipantInPairId(pairId, uidA), true);
  assert.equal(isParticipantInPairId(pairId, uidB), true);
  assert.equal(canReadFriendRequestDoc({ requestId: pairId, actorUid: uidA, existingDoc: null }), true);
  assert.equal(canReadFriendRequestDoc({ requestId: pairId, actorUid: uidB, existingDoc: null }), true);

  // Reading friend request belonging to other users is denied (both missing and existing)
  assert.equal(isParticipantInPairId(pairId, uidOther), false);
  assert.equal(canReadFriendRequestDoc({ requestId: pairId, actorUid: uidOther, existingDoc: null }), false);
  assert.equal(
    canReadFriendRequestDoc({
      requestId: pairId,
      actorUid: uidOther,
      existingDoc: { fromUid: uidA, toUid: uidB },
    }),
    false
  );

  // Unauthenticated reads are always denied
  assert.equal(canReadFriendRequestDoc({ requestId: pairId, actorUid: null, existingDoc: null }), false);

  // Prefix/suffix UID collisions are denied
  assert.equal(isParticipantInPairId('u10_u2', 'u1'), false);
  assert.equal(isParticipantInPairId('u1_u20', 'u2'), false);
  assert.equal(isParticipantInPairId('u10', 'u1'), false);

  // Self-request pair IDs and malformed IDs are denied
  assert.equal(isParticipantInPairId(`${uidA}_${uidA}`, uidA), false);
  assert.equal(isParticipantInPairId(`_${uidA}`, uidA), false);
  assert.equal(isParticipantInPairId(`${uidA}_`, uidA), false);
  assert.equal(isParticipantInPairId(`${uidA}_bad.id`, uidA), false);
  assert.equal(
    canReadFriendRequestDoc({
      requestId: `${uidA}_${uidA}`,
      actorUid: uidA,
      existingDoc: null,
    }),
    false
  );

  // Existing docs with underscore UIDs verify strictly fromUid/toUid
  assert.equal(
    canReadFriendRequestDoc({
      requestId: 'user_a_user_b',
      actorUid: 'user',
      existingDoc: { fromUid: 'user_a', toUid: 'user_b' },
    }),
    false
  );
  assert.equal(
    canReadFriendRequestDoc({
      requestId: 'user_a_user_b',
      actorUid: 'user_a',
      existingDoc: { fromUid: 'user_a', toUid: 'user_b' },
    }),
    true
  );
});

test('buildFriendRequestPayloads produces Firestore-rules-compliant payloads with bounded strings', () => {
  const fromUid = 'alphaUser123';
  const toUid = 'betaUser456';
  const reqId = deterministicPairId(fromUid, toUid);
  const notifId = 'notif_1700000000000_abcd1234';
  const longName = 'A'.repeat(120);
  const longPhoto = `https://example.com/${'p'.repeat(1200)}`;

  const { friendRequest, notification } = buildFriendRequestPayloads({
    reqId,
    notifId,
    fromUser: {
      uid: fromUid,
      username: 'alpha.user',
      displayName: longName,
      photoURL: longPhoto,
    },
    toUser: {
      uid: toUid,
      username: 'beta_user',
      displayName: '   ',
      photoURL: '',
    },
  });

  // friendRequests doc constraints (mirrors isValidFriendRequest)
  assert.equal(friendRequest.id, reqId);
  assert.match(friendRequest.id, VALID_DOC_ID_PATTERN);
  assert.equal(friendRequest.fromUid, fromUid);
  assert.equal(friendRequest.toUid, toUid);
  assert.notEqual(friendRequest.fromUid, friendRequest.toUid);
  assert.match(friendRequest.fromUsername, USERNAME_PATTERN);
  assert.match(friendRequest.toUsername, USERNAME_PATTERN);
  assert.equal(friendRequest.fromName.length, MAX_DISPLAY_NAME_LENGTH);
  assert.equal(friendRequest.toName, 'beta_user');
  assert.equal(friendRequest.fromPhoto.length, 1000);
  assert.equal(friendRequest.toPhoto, '');
  assert.equal(friendRequest.status, 'pending');
  assert.deepEqual(Object.keys(friendRequest).sort(), [
    'fromName',
    'fromPhoto',
    'fromUid',
    'fromUsername',
    'id',
    'status',
    'toName',
    'toPhoto',
    'toUid',
    'toUsername',
  ]);

  // notifications doc constraints (mirrors isValidNotification)
  assert.equal(notification.id, notifId);
  assert.match(notification.id, VALID_DOC_ID_PATTERN);
  assert.equal(notification.userId, toUid);
  assert.equal(notification.fromUid, fromUid);
  assert.equal(notification.type, 'friend_request');
  assert.equal(notification.refId, reqId);
  assert.equal(notification.read, false);
  assert.ok(notification.title.length >= 1 && notification.title.length <= 100);
  assert.ok(notification.body.length >= 1 && notification.body.length <= 300);
  assert.deepEqual(Object.keys(notification).sort(), [
    'body',
    'fromName',
    'fromUid',
    'id',
    'read',
    'refId',
    'title',
    'type',
    'userId',
  ]);
});

test('canTransitionFriendRequest enforces accept, decline, cancel, duplicate, and third-party rules', () => {
  // Duplicate pending -> pending disallowed
  assert.equal(canTransitionFriendRequest('pending', 'pending', 'u1', 'u1', 'u2'), false);
  // Accept: only recipient (u2) allowed
  assert.equal(canTransitionFriendRequest('pending', 'accepted', 'u1', 'u1', 'u2'), false);
  assert.equal(canTransitionFriendRequest('pending', 'accepted', 'u3', 'u1', 'u2'), false);
  assert.equal(canTransitionFriendRequest('pending', 'accepted', 'u2', 'u1', 'u2'), true);
  // Decline: only recipient (u2) allowed
  assert.equal(canTransitionFriendRequest('pending', 'declined', 'u1', 'u1', 'u2'), false);
  assert.equal(canTransitionFriendRequest('pending', 'declined', 'u3', 'u1', 'u2'), false);
  assert.equal(canTransitionFriendRequest('pending', 'declined', 'u2', 'u1', 'u2'), true);
  // Cancel: only sender (u1) allowed
  assert.equal(canTransitionFriendRequest('pending', 'cancelled', 'u2', 'u1', 'u2'), false);
  assert.equal(canTransitionFriendRequest('pending', 'cancelled', 'u3', 'u1', 'u2'), false);
  assert.equal(canTransitionFriendRequest('pending', 'cancelled', 'u1', 'u1', 'u2'), true);
  // Completed requests cannot transition again
  assert.equal(canTransitionFriendRequest('declined', 'accepted', 'u2', 'u1', 'u2'), false);
  assert.equal(canTransitionFriendRequest('cancelled', 'accepted', 'u2', 'u1', 'u2'), false);
  assert.equal(canTransitionFriendRequest('accepted', 'cancelled', 'u1', 'u1', 'u2'), false);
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
