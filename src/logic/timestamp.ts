import type {
  CallSession,
  ChatMessage,
  Conversation,
  MessageKind,
  NotificationItem,
  UserProfile,
} from '../types/novbie';

export const PRESENCE_STALE_MS = 3 * 60 * 1000; // 3 minutes best-effort Firestore heartbeat window
export const TYPING_STALE_MS = 8 * 1000; // 8 seconds typing indicator auto-expiry
export const CALL_RING_STALE_MS = 90 * 1000; // 90 seconds max ringing window for incoming popups

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null;
}

/**
 * Converts any Firestore/JS timestamp representation into Unix milliseconds safely.
 * Always calls `toMillis()` / `toDate()` bound to the owning object so ES module strict mode
 * never loses `this` (which otherwise throws `Cannot read properties of undefined (reading 'seconds')`).
 * Returns `0` for missing, pending, or invalid timestamps. Never throws and never returns NaN.
 */
export function safeTimestampToMillis(value: unknown): number {
  if (value === null || value === undefined) return 0;

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0;
    // Heuristic: Unix seconds (< 1e11) vs Unix milliseconds (>= 1e11)
    const ms = value < 1e11 ? value * 1000 : value;
    return Number.isFinite(ms) ? ms : 0;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 0;
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric) && numeric > 0) {
      return numeric < 1e11 ? numeric * 1000 : numeric;
    }
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }

  if (isPlainObject(value)) {
    // 1. Firestore Timestamp-like object with bound toMillis()
    if (typeof value.toMillis === 'function') {
      try {
        const ms = (value as { toMillis: () => unknown }).toMillis();
        if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
          return ms;
        }
      } catch {
        // Fallback to seconds/nanoseconds inspection below
      }
    }

    // 2. Object with bound toDate()
    if (typeof value.toDate === 'function') {
      try {
        const d = (value as { toDate: () => unknown }).toDate();
        if (d instanceof Date) {
          const ms = d.getTime();
          if (Number.isFinite(ms) && ms > 0) return ms;
        }
      } catch {
        // Fallback below
      }
    }

    // 3. Plain serialized Firestore Timestamp: { seconds, nanoseconds } or { _seconds, _nanoseconds }
    const rawSeconds =
      typeof value.seconds === 'number'
        ? value.seconds
        : typeof value._seconds === 'number'
        ? value._seconds
        : undefined;
    const rawNanos =
      typeof value.nanoseconds === 'number'
        ? value.nanoseconds
        : typeof value._nanoseconds === 'number'
        ? value._nanoseconds
        : 0;

    if (rawSeconds !== undefined && Number.isFinite(rawSeconds)) {
      const safeNanos = Number.isFinite(rawNanos) ? rawNanos : 0;
      const ms = Math.floor(rawSeconds * 1000 + safeNanos / 1e6);
      return Number.isFinite(ms) && ms > 0 ? ms : 0;
    }
  }

  return 0;
}

export function formatShortTime(value: unknown): string {
  const ms = safeTimestampToMillis(value);
  if (!ms) return '';
  try {
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function formatRelativeDate(value: unknown, nowMs = Date.now()): string {
  const ms = safeTimestampToMillis(value);
  if (!ms) return '';
  try {
    const diff = nowMs - ms;
    if (diff < 0 || diff < 60_000) return 'Just now';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export function formatDateSeparator(value: unknown, nowMs = Date.now()): string {
  const ms = safeTimestampToMillis(value);
  if (!ms) return '';
  try {
    const target = new Date(ms);
    if (Number.isNaN(target.getTime())) return '';
    const now = new Date(nowMs);
    const sameDay =
      target.getFullYear() === now.getFullYear() &&
      target.getMonth() === now.getMonth() &&
      target.getDate() === now.getDate();
    if (sameDay) return 'Today';

    const yesterday = new Date(nowMs - 86_400_000);
    const isYesterday =
      target.getFullYear() === yesterday.getFullYear() &&
      target.getMonth() === yesterday.getMonth() &&
      target.getDate() === yesterday.getDate();
    if (isYesterday) return 'Yesterday';

    return target.toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: target.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });
  } catch {
    return '';
  }
}

export function getDayKey(value: unknown): string {
  const ms = safeTimestampToMillis(value);
  if (!ms) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function formatCallDuration(sec: unknown): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function isPresenceOnline(
  profile: { online?: boolean; showOnline?: boolean; lastSeen?: unknown } | undefined,
  nowMs = Date.now()
): boolean {
  if (!profile || profile.showOnline === false || !profile.online) return false;
  const lastSeenMs = safeTimestampToMillis(profile.lastSeen);
  // If lastSeen is missing/pending on a freshly written online doc, trust online flag.
  if (!lastSeenMs) return true;
  return nowMs - lastSeenMs <= PRESENCE_STALE_MS;
}

export function isTypingFresh(
  typing: { isTyping?: boolean; updatedAt?: unknown } | undefined,
  nowMs = Date.now()
): boolean {
  if (!typing || !typing.isTyping) return false;
  const ts = safeTimestampToMillis(typing.updatedAt);
  if (!ts) return true; // local pending write
  return nowMs - ts <= TYPING_STALE_MS;
}

const VALID_NOTIF_TYPES = new Set<NotificationItem['type']>([
  'friend_request',
  'friend_accepted',
  'message',
  'group_invite',
  'call',
]);

export function normalizeNotificationItem(
  docId: string,
  raw: unknown
): NotificationItem | null {
  if (!docId || !isPlainObject(raw)) return null;
  const rawType = typeof raw.type === 'string' ? raw.type : 'message';
  const type = VALID_NOTIF_TYPES.has(rawType as NotificationItem['type'])
    ? (rawType as NotificationItem['type'])
    : 'message';

  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId;
  const userId = typeof raw.userId === 'string' ? raw.userId : '';
  const fromUid = typeof raw.fromUid === 'string' ? raw.fromUid : '';
  const title =
    typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'NOVBIE Alert';
  const body = typeof raw.body === 'string' ? raw.body : '';

  return {
    id,
    userId,
    fromUid,
    fromName: typeof raw.fromName === 'string' ? raw.fromName : undefined,
    type,
    title,
    body,
    refId: typeof raw.refId === 'string' ? raw.refId : undefined,
    read: Boolean(raw.read),
    createdAt: safeTimestampToMillis(raw.createdAt) > 0 ? raw.createdAt : undefined,
    updatedAt: safeTimestampToMillis(raw.updatedAt) > 0 ? raw.updatedAt : undefined,
  };
}

export function normalizeConversation(docId: string, raw: unknown): Conversation | null {
  if (!docId || !isPlainObject(raw)) return null;
  const participantIds = Array.isArray(raw.participantIds)
    ? raw.participantIds.filter((v): v is string => typeof v === 'string' && v.length > 0)
    : [];
  const adminIds = Array.isArray(raw.adminIds)
    ? raw.adminIds.filter((v): v is string => typeof v === 'string' && v.length > 0)
    : [];

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId,
    type: raw.type === 'group' ? 'group' : 'direct',
    participantIds,
    adminIds,
    name: typeof raw.name === 'string' ? raw.name : undefined,
    description: typeof raw.description === 'string' ? raw.description : undefined,
    photoURL: typeof raw.photoURL === 'string' ? raw.photoURL : undefined,
    allowMembersInvite:
      typeof raw.allowMembersInvite === 'boolean' ? raw.allowMembersInvite : undefined,
    lastMessageText: typeof raw.lastMessageText === 'string' ? raw.lastMessageText : '',
    lastMessageSenderId:
      typeof raw.lastMessageSenderId === 'string' ? raw.lastMessageSenderId : undefined,
    pinnedMessageId: typeof raw.pinnedMessageId === 'string' ? raw.pinnedMessageId : undefined,
    unreadCounts: isPlainObject(raw.unreadCounts)
      ? (raw.unreadCounts as Record<string, number>)
      : {},
    createdBy: typeof raw.createdBy === 'string' ? raw.createdBy : '',
    lastMessageAt: safeTimestampToMillis(raw.lastMessageAt) > 0 ? raw.lastMessageAt : undefined,
    createdAt: safeTimestampToMillis(raw.createdAt) > 0 ? raw.createdAt : undefined,
    updatedAt: safeTimestampToMillis(raw.updatedAt) > 0 ? raw.updatedAt : undefined,
  };
}

const VALID_MSG_TYPES = new Set<MessageKind>([
  'text',
  'image',
  'video',
  'document',
  'voice',
  'sticker',
  'gif',
  'system',
]);

export function normalizeChatMessage(
  docId: string,
  raw: unknown,
  hasPendingWrites = false
): ChatMessage | null {
  if (!docId || !isPlainObject(raw)) return null;
  const rawType = typeof raw.type === 'string' ? raw.type : 'text';
  const type = VALID_MSG_TYPES.has(rawType as MessageKind) ? (rawType as MessageKind) : 'text';

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId,
    senderId: typeof raw.senderId === 'string' ? raw.senderId : '',
    senderName: typeof raw.senderName === 'string' ? raw.senderName : undefined,
    type,
    text: typeof raw.text === 'string' ? raw.text : '',
    mediaUrl: typeof raw.mediaUrl === 'string' ? raw.mediaUrl : undefined,
    fileName: typeof raw.fileName === 'string' ? raw.fileName : undefined,
    fileSize: typeof raw.fileSize === 'string' ? raw.fileSize : undefined,
    duration: typeof raw.duration === 'string' ? raw.duration : undefined,
    stickerId: typeof raw.stickerId === 'string' ? raw.stickerId : undefined,
    gifId: typeof raw.gifId === 'string' ? raw.gifId : undefined,
    replyTo: isPlainObject(raw.replyTo)
      ? {
          id: typeof raw.replyTo.id === 'string' ? raw.replyTo.id : '',
          senderName:
            typeof raw.replyTo.senderName === 'string' ? raw.replyTo.senderName : 'User',
          text: typeof raw.replyTo.text === 'string' ? raw.replyTo.text : '',
        }
      : undefined,
    forwarded: Boolean(raw.forwarded),
    edited: Boolean(raw.edited),
    deleted: Boolean(raw.deleted),
    starredBy: Array.isArray(raw.starredBy)
      ? raw.starredBy.filter((v): v is string => typeof v === 'string')
      : [],
    readBy: Array.isArray(raw.readBy)
      ? raw.readBy.filter((v): v is string => typeof v === 'string')
      : [],
    reactions: isPlainObject(raw.reactions)
      ? (raw.reactions as Record<string, string[]>)
      : {},
    createdAt: safeTimestampToMillis(raw.createdAt) > 0 ? raw.createdAt : undefined,
    updatedAt: safeTimestampToMillis(raw.updatedAt) > 0 ? raw.updatedAt : undefined,
    _pending: hasPendingWrites,
  };
}

const VALID_CALL_STATUSES = new Set<CallSession['status']>([
  'ringing',
  'active',
  'ended',
  'declined',
  'missed',
]);

export function normalizeCallSession(docId: string, raw: unknown): CallSession | null {
  if (!docId || !isPlainObject(raw)) return null;
  const rawStatus = typeof raw.status === 'string' ? raw.status : 'ended';
  const status = VALID_CALL_STATUSES.has(rawStatus as CallSession['status'])
    ? (rawStatus as CallSession['status'])
    : 'ended';

  const participantIds = Array.isArray(raw.participantIds)
    ? raw.participantIds.filter((v): v is string => typeof v === 'string' && v.length > 0)
    : [];

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : docId,
    callerId: typeof raw.callerId === 'string' ? raw.callerId : '',
    callerName: typeof raw.callerName === 'string' ? raw.callerName : undefined,
    callerPhoto: typeof raw.callerPhoto === 'string' ? raw.callerPhoto : undefined,
    calleeId: typeof raw.calleeId === 'string' ? raw.calleeId : '',
    calleeName: typeof raw.calleeName === 'string' ? raw.calleeName : undefined,
    calleePhoto: typeof raw.calleePhoto === 'string' ? raw.calleePhoto : undefined,
    participantIds,
    kind: raw.kind === 'video' ? 'video' : 'voice',
    status,
    offer:
      isPlainObject(raw.offer) &&
      typeof raw.offer.type === 'string' &&
      typeof raw.offer.sdp === 'string'
        ? { type: raw.offer.type, sdp: raw.offer.sdp }
        : undefined,
    answer:
      isPlainObject(raw.answer) &&
      typeof raw.answer.type === 'string' &&
      typeof raw.answer.sdp === 'string'
        ? { type: raw.answer.type, sdp: raw.answer.sdp }
        : undefined,
    durationSec:
      typeof raw.durationSec === 'number' && Number.isFinite(raw.durationSec) && raw.durationSec >= 0
        ? raw.durationSec
        : 0,
    createdAt: safeTimestampToMillis(raw.createdAt) > 0 ? raw.createdAt : undefined,
    updatedAt: safeTimestampToMillis(raw.updatedAt) > 0 ? raw.updatedAt : undefined,
  };
}

export function normalizeUserProfile(docId: string, raw: unknown): UserProfile | null {
  if (!docId || !isPlainObject(raw)) return null;
  const uid = typeof raw.uid === 'string' && raw.uid.trim() ? raw.uid : docId;
  const username = typeof raw.username === 'string' ? raw.username.trim() : '';
  const displayName =
    typeof raw.displayName === 'string' && raw.displayName.trim()
      ? raw.displayName.trim()
      : username || 'NOVBIE User';
  const novbieId =
    typeof raw.novbieId === 'string' && raw.novbieId.trim()
      ? raw.novbieId.trim()
      : `NVB-${uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8)}`;

  return {
    uid,
    novbieId,
    username,
    displayName,
    bio: typeof raw.bio === 'string' ? raw.bio : '',
    photoURL: typeof raw.photoURL === 'string' ? raw.photoURL : '',
    online: Boolean(raw.online),
    showOnline: raw.showOnline !== false,
    showLastSeen: raw.showLastSeen !== false,
    readReceipts: raw.readReceipts !== false,
    lastSeen: safeTimestampToMillis(raw.lastSeen) > 0 ? raw.lastSeen : undefined,
    createdAt: safeTimestampToMillis(raw.createdAt) > 0 ? raw.createdAt : undefined,
    updatedAt: safeTimestampToMillis(raw.updatedAt) > 0 ? raw.updatedAt : undefined,
  };
}

export function sortByTimestampDesc<T>(items: T[], getTs: (item: T) => unknown): T[] {
  return [...items].sort((a, b) => safeTimestampToMillis(getTs(b)) - safeTimestampToMillis(getTs(a)));
}

export function sortMessagesChronologically<
  T extends { id: string; createdAt?: unknown; _pending?: boolean }
>(items: T[]): T[] {
  const byId = new Map<string, T>();
  for (const item of items) {
    if (item && item.id) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values()).sort((a, b) => {
    const ta = safeTimestampToMillis(a.createdAt);
    const tb = safeTimestampToMillis(b.createdAt);
    // Keep pending messages with unresolved server timestamps at the bottom
    if (ta === 0 && tb === 0) return a.id.localeCompare(b.id);
    if (ta === 0) return a._pending ? 1 : -1;
    if (tb === 0) return b._pending ? -1 : 1;
    if (ta !== tb) return ta - tb;
    return a.id.localeCompare(b.id);
  });
}
