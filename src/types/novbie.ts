export type ThemeMode = 'dark' | 'light';

export type AppTab =
  | 'home'
  | 'chats'
  | 'friends'
  | 'calls'
  | 'notifications'
  | 'profile'
  | 'download';

export interface UserProfile {
  uid: string;
  novbieId: string;
  username: string;
  displayName: string;
  bio: string;
  photoURL: string;
  online: boolean;
  showOnline: boolean;
  showLastSeen: boolean;
  readReceipts: boolean;
  lastSeen?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FriendRequestStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

export interface FriendRequest {
  id: string;
  fromUid: string;
  fromUsername: string;
  fromName: string;
  fromPhoto: string;
  toUid: string;
  toUsername: string;
  toName: string;
  toPhoto: string;
  status: FriendRequestStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FriendLink {
  uid: string;
  friendUid: string;
  username: string;
  displayName: string;
  photoURL: string;
  createdAt?: unknown;
}

export interface BlockedUser {
  uid: string;
  blockedUid: string;
  username?: string;
  displayName?: string;
  createdAt?: unknown;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  participantIds: string[];
  adminIds: string[];
  name?: string;
  description?: string;
  photoURL?: string;
  allowMembersInvite?: boolean;
  lastMessageText?: string;
  lastMessageSenderId?: string;
  pinnedMessageId?: string;
  unreadCounts?: Record<string, number>;
  createdBy: string;
  lastMessageAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MessageKind =
  | 'text'
  | 'image'
  | 'video'
  | 'document'
  | 'voice'
  | 'sticker'
  | 'gif'
  | 'system';

export interface MessageReplyPreview {
  id: string;
  senderName: string;
  text: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName?: string;
  type: MessageKind;
  text: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: string;
  duration?: string;
  stickerId?: string;
  gifId?: string;
  replyTo?: MessageReplyPreview;
  forwarded?: boolean;
  edited?: boolean;
  deleted?: boolean;
  starredBy?: string[];
  readBy?: string[];
  reactions?: Record<string, string[]>;
  createdAt?: unknown;
  updatedAt?: unknown;
  _pending?: boolean;
  _failed?: boolean;
  _error?: string;
}

export interface TypingStatus {
  uid: string;
  displayName?: string;
  isTyping: boolean;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  userId: string;
  fromUid: string;
  fromName?: string;
  type: 'friend_request' | 'friend_accepted' | 'message' | 'group_invite' | 'call';
  title: string;
  body: string;
  refId?: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CallSession {
  id: string;
  callerId: string;
  callerName?: string;
  callerPhoto?: string;
  calleeId: string;
  calleeName?: string;
  calleePhoto?: string;
  participantIds: string[];
  kind: 'voice' | 'video';
  status: 'ringing' | 'active' | 'ended' | 'declined' | 'missed';
  offer?: { type: string; sdp: string };
  answer?: { type: string; sdp: string };
  durationSec?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}
