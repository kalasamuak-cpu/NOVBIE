import type { ChatMessage, Conversation, FriendRequestStatus } from '../types/novbie';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const USERNAME_PATTERN = /^[a-z0-9._]{3,24}$/;
export const NOVBIE_ID_PATTERN = /^NVB-[A-Z0-9]{6,12}$/;
export const MAX_DISPLAY_NAME_LENGTH = 60;
export const MAX_BIO_LENGTH = 160;
export const MAX_MESSAGE_TEXT_LENGTH = 4000;
export const MAX_GROUP_NAME_LENGTH = 80;
export const MAX_GROUP_DESC_LENGTH = 240;

export const EMPTY_USER_STATE_COPY = {
  homeTitle: 'Welcome to NOVBIE.',
  homeSubtitle: 'Your conversations start here.',
  homeDescription: 'Connect with people and start your first conversation.',
  chatsTitle: 'Your conversations start here.',
  chatsDescription: 'Nothing here yet. Your conversations will appear here once you connect with someone.',
  friendsTitle: 'Your circle is waiting.',
  friendsDescription: 'No friends yet. Find someone using their NOVBIE username.',
  notificationsTitle: "You're all caught up.",
  notificationsDescription: 'No notifications yet.',
  searchPrompt: 'Find someone by username.',
} as const;

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, '');
}

export function validateUsername(raw: string): { valid: boolean; clean: string; error?: string } {
  const clean = normalizeUsername(raw);
  if (!clean) {
    return { valid: false, clean, error: 'Username is required.' };
  }
  if (clean.length < 3 || clean.length > 24) {
    return { valid: false, clean, error: 'Username must be 3 to 24 characters.' };
  }
  if (!USERNAME_PATTERN.test(clean)) {
    return {
      valid: false,
      clean,
      error: 'Use lowercase letters, numbers, dots (.), or underscores (_) only.',
    };
  }
  if (clean.startsWith('.') || clean.endsWith('.') || clean.includes('..')) {
    return {
      valid: false,
      clean,
      error: 'Username cannot start/end with a dot or contain consecutive dots.',
    };
  }
  return { valid: true, clean };
}

export function validateDisplayName(raw: string): { valid: boolean; clean: string; error?: string } {
  const clean = raw.trim();
  if (!clean) {
    return { valid: false, clean, error: 'Display name is required.' };
  }
  if (clean.length > MAX_DISPLAY_NAME_LENGTH) {
    return { valid: false, clean, error: `Display name max ${MAX_DISPLAY_NAME_LENGTH} characters.` };
  }
  return { valid: true, clean };
}

export function validateRegistrationForm(input: {
  displayName: string;
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
}): { valid: boolean; error?: string } {
  const dn = validateDisplayName(input.displayName);
  if (!dn.valid) return { valid: false, error: dn.error };

  const un = validateUsername(input.username);
  if (!un.valid) return { valid: false, error: un.error };

  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, error: 'Enter a valid email address.' };
  }
  if (input.password.length < 6) {
    return { valid: false, error: 'Password must be at least 6 characters.' };
  }
  if (input.password !== input.confirmPassword) {
    return { valid: false, error: 'Passwords do not match.' };
  }
  return { valid: true };
}

export function generateNovbieId(seed = ''): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const cleanSeed = seed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  for (let i = 0; i < 8; i++) {
    if (i < cleanSeed.length && chars.includes(cleanSeed[i])) {
      out += cleanSeed[i];
    } else {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `NVB-${out}`;
}

export const VALID_DOC_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export function deterministicPairId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

export function isParticipantInPairId(pairId: string, uid: string): boolean {
  if (!VALID_DOC_ID_PATTERN.test(pairId) || !VALID_DOC_ID_PATTERN.test(uid)) {
    return false;
  }
  if (pairId === `${uid}_${uid}`) {
    return false;
  }
  const leftPattern = new RegExp(`^${uid}_[a-zA-Z0-9_\\-]+$`);
  const rightPattern = new RegExp(`^[a-zA-Z0-9_\\-]+_${uid}$`);
  return leftPattern.test(pairId) || rightPattern.test(pairId);
}

export function canReadFriendRequestDoc(params: {
  requestId: string;
  actorUid: string | null;
  existingDoc: { fromUid: string; toUid: string } | null;
}): boolean {
  if (!params.actorUid || !VALID_DOC_ID_PATTERN.test(params.requestId)) {
    return false;
  }
  if (params.existingDoc === null) {
    return isParticipantInPairId(params.requestId, params.actorUid);
  }
  return (
    params.existingDoc.fromUid === params.actorUid ||
    params.existingDoc.toUid === params.actorUid
  );
}

export function buildFriendRequestPayloads(params: {
  reqId: string;
  notifId: string;
  fromUser: { uid: string; username: string; displayName: string; photoURL?: string };
  toUser: { uid: string; username: string; displayName: string; photoURL?: string };
}) {
  const fromName =
    params.fromUser.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH) ||
    params.fromUser.username;
  const toName =
    params.toUser.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH) ||
    params.toUser.username;

  return {
    friendRequest: {
      id: params.reqId,
      fromUid: params.fromUser.uid,
      fromUsername: params.fromUser.username,
      fromName,
      fromPhoto: (params.fromUser.photoURL || '').slice(0, 1000),
      toUid: params.toUser.uid,
      toUsername: params.toUser.username,
      toName,
      toPhoto: (params.toUser.photoURL || '').slice(0, 1000),
      status: 'pending' as const,
    },
    notification: {
      id: params.notifId,
      userId: params.toUser.uid,
      fromUid: params.fromUser.uid,
      fromName,
      type: 'friend_request' as const,
      title: 'New Friend Request',
      body: `@${params.fromUser.username} wants to connect with you on NOVBIE.`.slice(0, 300),
      refId: params.reqId,
      read: false,
    },
  };
}

export function canTransitionFriendRequest(
  currentStatus: FriendRequestStatus,
  nextStatus: FriendRequestStatus,
  actorUid: string,
  fromUid: string,
  toUid: string
): boolean {
  if (currentStatus !== 'pending') return false;
  if (nextStatus === 'accepted' || nextStatus === 'declined') {
    return actorUid === toUid;
  }
  if (nextStatus === 'cancelled') {
    return actorUid === fromUid;
  }
  return false;
}

export function formatConversationPreview(msg: Pick<ChatMessage, 'type' | 'text' | 'fileName' | 'deleted'>): string {
  if (msg.deleted) return 'Message removed';
  if (msg.type === 'image') return msg.text ? `Photo · ${msg.text}` : 'Photo';
  if (msg.type === 'video') return msg.text ? `Video · ${msg.text}` : 'Video';
  if (msg.type === 'document') return `File · ${msg.fileName || 'Document'}`;
  if (msg.type === 'voice') return 'Voice note';
  if (msg.type === 'sticker') return 'Sticker';
  if (msg.type === 'gif') return 'GIF';
  return msg.text.slice(0, 120);
}

export function filterConversations(
  conversations: Conversation[],
  filter: 'all' | 'unread' | 'groups',
  queryText: string,
  currentUid: string,
  peerNames: Record<string, string>
): Conversation[] {
  const q = queryText.trim().toLowerCase();
  return conversations.filter((conv) => {
    if (filter === 'groups' && conv.type !== 'group') return false;
    if (filter === 'unread' && !(conv.unreadCounts?.[currentUid] && conv.unreadCounts[currentUid] > 0)) {
      return false;
    }
    if (!q) return true;
    const title =
      conv.type === 'group'
        ? conv.name || 'Group'
        : peerNames[conv.participantIds.find((id) => id !== currentUid) || ''] || '';
    return (
      title.toLowerCase().includes(q) ||
      (conv.lastMessageText || '').toLowerCase().includes(q)
    );
  });
}

export function searchMessagesInList(messages: ChatMessage[], queryText: string): ChatMessage[] {
  const q = queryText.trim().toLowerCase();
  if (!q) return [];
  return messages.filter((m) => !m.deleted && m.text.toLowerCase().includes(q));
}

export function toggleReactionMap(
  current: Record<string, string[]> | undefined,
  emoji: string,
  uid: string
): Record<string, string[]> {
  const next: Record<string, string[]> = { ...(current || {}) };
  const list = next[emoji] ? [...next[emoji]] : [];
  if (list.includes(uid)) {
    const filtered = list.filter((id) => id !== uid);
    if (filtered.length === 0) {
      delete next[emoji];
    } else {
      next[emoji] = filtered;
    }
  } else {
    next[emoji] = [...list, uid];
  }
  return next;
}
