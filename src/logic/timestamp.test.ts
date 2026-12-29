import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESENCE_STALE_MS,
  TYPING_STALE_MS,
  formatCallDuration,
  formatDateSeparator,
  formatRelativeDate,
  formatShortTime,
  isPresenceOnline,
  isTypingFresh,
  normalizeCallSession,
  normalizeChatMessage,
  normalizeConversation,
  normalizeNotificationItem,
  normalizeUserProfile,
  safeTimestampToMillis,
  sortByTimestampDesc,
  sortMessagesChronologically,
} from './timestamp';

// Simulates Firestore Timestamp prototype method where unbound calls throw
// `TypeError: Cannot read properties of undefined (reading 'seconds')`.
class MockFirestoreTimestamp {
  seconds: number;
  nanoseconds: number;
  constructor(seconds: number, nanoseconds = 0) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }
  toMillis(): number {
    return this.seconds * 1000 + this.nanoseconds / 1e6;
  }
  toDate(): Date {
    return new Date(this.toMillis());
  }
}

test('safeTimestampToMillis handles Firestore Timestamp (bound toMillis), Date, numbers, plain objects, and invalid values', () => {
  const sec = 1_735_000_000;
  const expectedMs = sec * 1000;

  // Firestore Timestamp class instance (would crash if detached from `this`)
  const mockTs = new MockFirestoreTimestamp(sec, 250_000_000);
  assert.equal(safeTimestampToMillis(mockTs), expectedMs + 250);

  // Object with bound toDate() only
  const toDateOnly = {
    seconds: sec,
    toDate() {
      return new Date(this.seconds * 1000);
    },
  };
  assert.equal(safeTimestampToMillis(toDateOnly), expectedMs);

  // JS Date
  assert.equal(safeTimestampToMillis(new Date(expectedMs)), expectedMs);
  assert.equal(safeTimestampToMillis(new Date('invalid')), 0);

  // Numbers (ms vs seconds)
  assert.equal(safeTimestampToMillis(expectedMs), expectedMs);
  assert.equal(safeTimestampToMillis(sec), expectedMs);
  assert.equal(safeTimestampToMillis(0), 0);
  assert.equal(safeTimestampToMillis(-123), 0);
  assert.equal(safeTimestampToMillis(Number.NaN), 0);
  assert.equal(safeTimestampToMillis(Number.POSITIVE_INFINITY), 0);

  // Plain serialized objects
  assert.equal(safeTimestampToMillis({ seconds: sec, nanoseconds: 0 }), expectedMs);
  assert.equal(safeTimestampToMillis({ _seconds: sec, _nanoseconds: 500_000_000 }), expectedMs + 500);
  assert.equal(safeTimestampToMillis({ nanoseconds: 500 }), 0);
  assert.equal(safeTimestampToMillis({}), 0);

  // ISO string & numeric string
  assert.equal(safeTimestampToMillis(new Date(expectedMs).toISOString()), expectedMs);
  assert.equal(safeTimestampToMillis('not-a-date'), 0);
  assert.equal(safeTimestampToMillis(''), 0);

  // Null, undefined, pending FieldValue sentinel
  assert.equal(safeTimestampToMillis(null), 0);
  assert.equal(safeTimestampToMillis(undefined), 0);
  assert.equal(safeTimestampToMillis({ _methodName: 'serverTimestamp' }), 0);

  // Formatter safety
  assert.equal(formatShortTime(undefined), '');
  assert.equal(formatRelativeDate(null), '');
  assert.equal(formatRelativeDate({}), '');
  assert.equal(formatDateSeparator(undefined), '');
  assert.ok(formatShortTime(mockTs).length > 0);
  assert.equal(formatRelativeDate(Date.now() - 120_000, Date.now()), '2m ago');
  assert.equal(formatDateSeparator(Date.now(), Date.now()), 'Today');
  assert.equal(formatDateSeparator(Date.now() - 86_400_000, Date.now()), 'Yesterday');
  assert.equal(formatCallDuration(125), '2:05');
  assert.equal(formatCallDuration(undefined), '');
  assert.equal(formatCallDuration(Number.NaN), '');
});

test('normalizeNotificationItem and sorting handle empty, Firestore Timestamp, undefined, null, missing seconds, and mixed formats without crashing', () => {
  const emptyList: unknown[] = [];
  assert.equal(emptyList.length, 0);

  const nowSec = Math.floor(Date.now() / 1000);
  const rawDocs: Array<{ id: string; data: unknown }> = [
    { id: 'n_null_doc', data: null },
    {
      id: 'n_ts',
      data: {
        id: 'n_ts',
        userId: 'u1',
        fromUid: 'u2',
        type: 'friend_request',
        title: 'New Friend Request',
        body: '@raka wants to connect',
        read: false,
        createdAt: new MockFirestoreTimestamp(nowSec - 10),
      },
    },
    {
      id: 'n_undef',
      data: {
        id: 'n_undef',
        userId: 'u1',
        fromUid: 'u2',
        type: 'message',
        title: 'New Message',
        body: 'Hi',
        read: false,
        createdAt: undefined,
      },
    },
    {
      id: 'n_null_ts',
      data: {
        id: 'n_null_ts',
        userId: 'u1',
        fromUid: 'u2',
        type: 'call',
        title: 'Missed Call',
        body: 'Missed voice call',
        read: true,
        createdAt: null,
      },
    },
    {
      id: 'n_no_seconds',
      data: {
        id: 'n_no_seconds',
        userId: 'u1',
        fromUid: 'u2',
        type: 'friend_accepted',
        title: 'Accepted',
        body: 'Accepted your request',
        read: false,
        createdAt: { nanoseconds: 100 },
      },
    },
    {
      id: 'n_invalid_ts',
      data: {
        id: 'n_invalid_ts',
        userId: 'u1',
        fromUid: 'u2',
        type: 'unknown_legacy_type',
        read: false,
        createdAt: 'garbage',
      },
    },
    {
      id: 'n_date_latest',
      data: {
        userId: 'u1',
        fromUid: 'u3',
        type: 'group_invite',
        title: 'Group Invite',
        body: 'Added to group',
        read: false,
        createdAt: new Date((nowSec - 2) * 1000),
      },
    },
  ];

  const normalized = rawDocs
    .map((d) => normalizeNotificationItem(d.id, d.data))
    .filter((n): n is NonNullable<typeof n> => n !== null);

  assert.equal(normalized.length, 6);
  // Rendering relative date for every single normalized item never throws
  for (const n of normalized) {
    assert.equal(typeof formatRelativeDate(n.createdAt), 'string');
    assert.ok(n.title.length > 0);
  }

  // Fallback for unknown legacy type
  const legacy = normalized.find((n) => n.id === 'n_invalid_ts');
  assert.equal(legacy?.type, 'message');
  assert.equal(legacy?.title, 'NOVBIE Alert');

  // Sorting places newest valid timestamps first and invalid/missing timestamps last without NaN
  const sorted = sortByTimestampDesc(normalized, (n) => n.createdAt);
  assert.equal(sorted[0].id, 'n_date_latest');
  assert.equal(sorted[1].id, 'n_ts');
});

test('normalizeChatMessage and sortMessagesChronologically deduplicate and keep pending messages at bottom', () => {
  const m1 = normalizeChatMessage('m1', {
    senderId: 'u1',
    type: 'text',
    text: 'First',
    createdAt: new MockFirestoreTimestamp(1_735_000_000),
  });
  const m2DupOld = normalizeChatMessage('m2', {
    senderId: 'u2',
    type: 'text',
    text: 'Second old',
    createdAt: new MockFirestoreTimestamp(1_735_000_010),
  });
  const m2DupNew = normalizeChatMessage('m2', {
    senderId: 'u2',
    type: 'text',
    text: 'Second fresh',
    createdAt: new MockFirestoreTimestamp(1_735_000_010),
    readBy: ['u1', 'u2'],
  });
  const mPending = normalizeChatMessage(
    'm3',
    {
      senderId: 'u1',
      type: 'text',
      text: 'Sending now',
      createdAt: null,
    },
    true
  );

  assert.ok(m1 && m2DupOld && m2DupNew && mPending);
  assert.equal(mPending._pending, true);
  assert.deepEqual(m1.readBy, []);

  const ordered = sortMessagesChronologically([mPending, m2DupOld, m1, m2DupNew]);
  assert.equal(ordered.length, 3);
  assert.deepEqual(
    ordered.map((m) => m.id),
    ['m1', 'm2', 'm3']
  );
  assert.equal(ordered[1].text, 'Second fresh');
});

test('isPresenceOnline and isTypingFresh enforce privacy and stale expiration', () => {
  const now = 1_735_000_000_000;

  assert.equal(
    isPresenceOnline({ online: true, showOnline: true, lastSeen: now - 30_000 }, now),
    true
  );
  assert.equal(
    isPresenceOnline({ online: true, showOnline: false, lastSeen: now - 1_000 }, now),
    false
  );
  assert.equal(
    isPresenceOnline(
      { online: true, showOnline: true, lastSeen: now - PRESENCE_STALE_MS - 10_000 },
      now
    ),
    false
  );
  assert.equal(
    isPresenceOnline({ online: false, showOnline: true, lastSeen: now - 1_000 }, now),
    false
  );

  assert.equal(isTypingFresh({ isTyping: true, updatedAt: now - 2_000 }, now), true);
  assert.equal(
    isTypingFresh({ isTyping: true, updatedAt: now - TYPING_STALE_MS - 1_000 }, now),
    false
  );
  assert.equal(isTypingFresh({ isTyping: false, updatedAt: now - 1_000 }, now), false);
  assert.equal(isTypingFresh({ isTyping: true, updatedAt: undefined }, now), true);
});

test('normalizeConversation and normalizeCallSession handle missing or malformed fields safely', () => {
  const conv = normalizeConversation('dm_u1_u2', {
    participantIds: ['u1', 'u2', 123],
    unreadCounts: { u1: 2 },
    createdAt: new MockFirestoreTimestamp(1_735_000_000),
    lastMessageAt: undefined,
  });
  assert.ok(conv);
  assert.equal(conv.type, 'direct');
  assert.deepEqual(conv.participantIds, ['u1', 'u2']);

  const call = normalizeCallSession('call_1', {
    callerId: 'u1',
    calleeId: 'u2',
    participantIds: ['u1', 'u2'],
    kind: 'video',
    status: 'weird_status',
    durationSec: -5,
    createdAt: undefined,
  });
  assert.ok(call);
  assert.equal(call.status, 'ended');
  assert.equal(call.durationSec, 0);
  assert.equal(call.createdAt, undefined);
});

test('normalizeUserProfile and throwing toMillis/toDate methods never crash', () => {
  const throwingTs = {
    toMillis() {
      throw new TypeError("Cannot read properties of undefined (reading 'seconds')");
    },
    toDate() {
      throw new TypeError("Cannot read properties of undefined (reading 'seconds')");
    },
  };
  assert.equal(safeTimestampToMillis(throwingTs), 0);

  const throwingWithFallback = {
    seconds: 1_735_000_000,
    nanoseconds: 0,
    toMillis() {
      throw new TypeError('detached this');
    },
  };
  assert.equal(safeTimestampToMillis(throwingWithFallback), 1_735_000_000_000);

  assert.equal(normalizeUserProfile('u_bad', null), null);
  const p = normalizeUserProfile('u_legacy', {
    username: 'alex',
    online: true,
    lastSeen: throwingTs,
    createdAt: undefined,
  });
  assert.ok(p);
  assert.equal(p.uid, 'u_legacy');
  assert.equal(p.displayName, 'alex');
  assert.equal(p.showOnline, true);
  assert.equal(p.showLastSeen, true);
  assert.equal(p.readReceipts, true);
  assert.equal(p.lastSeen, undefined);
  assert.equal(p.createdAt, undefined);
  assert.ok(p.novbieId.startsWith('NVB-'));
});
