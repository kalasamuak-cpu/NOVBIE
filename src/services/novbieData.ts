import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import {
  buildFriendRequestPayloads,
  deterministicPairId,
  formatConversationPreview,
  generateNovbieId,
  MAX_BIO_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_GROUP_DESC_LENGTH,
  MAX_GROUP_NAME_LENGTH,
  MAX_MESSAGE_TEXT_LENGTH,
  normalizeUsername,
  toggleReactionMap,
  validateUsername,
} from '../logic/chatEngine';
import { normalizeUserProfile } from '../logic/timestamp';
import type {
  CallSession,
  ChatMessage,
  Conversation,
  FriendRequest,
  MessageKind,
  MessageReplyPreview,
  NotificationItem,
  UserProfile,
} from '../types/novbie';

export function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function checkUsernameAvailable(
  rawUsername: string
): Promise<{ available: boolean; clean: string; error?: string }> {
  const checked = validateUsername(rawUsername);
  if (!checked.valid) {
    return { available: false, clean: checked.clean, error: checked.error };
  }
  const path = `usernames/${checked.clean}`;
  try {
    const snap = await getDoc(doc(db, 'usernames', checked.clean));
    return { available: !snap.exists(), clean: checked.clean };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function claimUsernameAndCreateProfile(params: {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  photoURL?: string;
}): Promise<UserProfile> {
  const cleanUser = normalizeUsername(params.username);
  const validUser = validateUsername(cleanUser);
  if (!validUser.valid) {
    throw new Error(validUser.error || 'Invalid username.');
  }
  const cleanName = params.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH) || 'NOVBIE User';
  const novbieId = generateNovbieId(params.uid);
  const photo = (params.photoURL || 'preset:crimson-electric').slice(0, 1000);

  const profilePayload: UserProfile = {
    uid: params.uid,
    novbieId,
    username: cleanUser,
    displayName: cleanName,
    bio: '',
    photoURL: photo,
    online: true,
    showOnline: true,
    showLastSeen: true,
    readReceipts: true,
  };

  try {
    const existingClaim = await getDoc(doc(db, 'usernames', cleanUser));
    if (existingClaim.exists() && existingClaim.data()?.uid !== params.uid) {
      throw new Error(`Username @${cleanUser} is already taken.`);
    }

    const batch = writeBatch(db);
    if (!existingClaim.exists()) {
      batch.set(doc(db, 'usernames', cleanUser), {
        uid: params.uid,
        createdAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'users', params.uid), {
      ...profilePayload,
      lastSeen: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', params.uid, 'private', 'info'), {
      uid: params.uid,
      email: params.email.trim().slice(0, 160),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return profilePayload;
  } catch (err) {
    if (err instanceof Error && err.message.includes('already taken')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function findUserByUsername(rawUsername: string): Promise<UserProfile | null> {
  const checked = validateUsername(rawUsername);
  if (!checked.valid) return null;

  try {
    const claimSnap = await getDoc(doc(db, 'usernames', checked.clean));
    if (!claimSnap.exists()) return null;
    const targetUid = claimSnap.data()?.uid as string | undefined;
    if (!targetUid) return null;

    const userSnap = await getDoc(doc(db, 'users', targetUid));
    if (!userSnap.exists()) return null;
    return normalizeUserProfile(userSnap.id, userSnap.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `usernames/${checked.clean}`);
  }
}

export async function getUserProfileById(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? normalizeUserProfile(snap.id, snap.data()) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function updateUserProfileFields(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      'displayName' | 'bio' | 'photoURL' | 'online' | 'showOnline' | 'showLastSeen' | 'readReceipts'
    >
  >
): Promise<void> {
  const sanitized: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.displayName !== undefined) {
    sanitized.displayName = updates.displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
  }
  if (updates.bio !== undefined) {
    sanitized.bio = updates.bio.trim().slice(0, MAX_BIO_LENGTH);
  }
  if (updates.photoURL !== undefined) {
    sanitized.photoURL = updates.photoURL.slice(0, 1000);
  }
  if (updates.online !== undefined) {
    sanitized.online = updates.online;
    sanitized.lastSeen = serverTimestamp();
  }
  if (updates.showOnline !== undefined) sanitized.showOnline = updates.showOnline;
  if (updates.showLastSeen !== undefined) sanitized.showLastSeen = updates.showLastSeen;
  if (updates.readReceipts !== undefined) sanitized.readReceipts = updates.readReceipts;

  try {
    await updateDoc(doc(db, 'users', uid), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function changeUserUsername(
  uid: string,
  oldUsername: string,
  newUsernameRaw: string
): Promise<string> {
  const checked = validateUsername(newUsernameRaw);
  if (!checked.valid) {
    throw new Error(checked.error || 'Invalid username.');
  }
  if (checked.clean === oldUsername) return oldUsername;

  try {
    const claimSnap = await getDoc(doc(db, 'usernames', checked.clean));
    if (claimSnap.exists()) {
      throw new Error(`Username @${checked.clean} is already taken.`);
    }

    const batch = writeBatch(db);
    batch.set(doc(db, 'usernames', checked.clean), {
      uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid), {
      username: checked.clean,
      updatedAt: serverTimestamp(),
    });
    if (oldUsername) {
      batch.delete(doc(db, 'usernames', oldUsername));
    }
    await batch.commit();
    return checked.clean;
  } catch (err) {
    if (err instanceof Error && err.message.includes('already taken')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `usernames/${checked.clean}`);
  }
}

export async function sendFriendRequest(
  currentUser: UserProfile,
  targetUser: UserProfile
): Promise<void> {
  if (currentUser.uid === targetUser.uid) {
    throw new Error('You cannot add yourself as a friend.');
  }
  const reqId = deterministicPairId(currentUser.uid, targetUser.uid);
  const friendLinkPath = `users/${currentUser.uid}/friends/${targetUser.uid}`;
  const myBlockedPath = `users/${currentUser.uid}/blocked/${targetUser.uid}`;
  const targetUserPath = `users/${targetUser.uid}`;
  const reqPath = `friendRequests/${reqId}`;

  const friendRef = doc(db, 'users', currentUser.uid, 'friends', targetUser.uid);
  const myBlockedRef = doc(db, 'users', currentUser.uid, 'blocked', targetUser.uid);
  const targetUserRef = doc(db, 'users', targetUser.uid);
  const reqRef = doc(db, 'friendRequests', reqId);

  // 1. Check if already friends
  let existingFriendSnap;
  try {
    existingFriendSnap = await getDoc(friendRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, friendLinkPath);
  }
  if (existingFriendSnap.exists()) {
    throw new Error(`@${targetUser.username} is already your friend.`);
  }

  // 2. Check if current user has blocked target
  let myBlockedSnap;
  try {
    myBlockedSnap = await getDoc(myBlockedRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, myBlockedPath);
  }
  if (myBlockedSnap.exists()) {
    throw new Error(
      `You have blocked @${targetUser.username}. Unblock them first to send a friend request.`
    );
  }

  // 3. Verify target profile still exists and read fresh fields for rule validation
  let freshTargetSnap;
  try {
    freshTargetSnap = await getDoc(targetUserRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, targetUserPath);
  }
  if (!freshTargetSnap.exists()) {
    throw new Error(`User @${targetUser.username} is no longer available.`);
  }
  const freshTarget = freshTargetSnap.data() as UserProfile;

  // 4. Check existing friend request (may not exist yet — allowed by pair-ID get rule)
  let existingReqSnap;
  try {
    existingReqSnap = await getDoc(reqRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, reqPath);
  }

  if (existingReqSnap.exists()) {
    const data = existingReqSnap.data() as FriendRequest;
    if (data.status === 'pending') {
      throw new Error(
        data.fromUid === currentUser.uid
          ? 'Friend request is already pending.'
          : `@${freshTarget.username} already sent you a friend request. Check Incoming Requests.`
      );
    }
    // 5. Remove previous completed/declined/cancelled request before re-creating
    try {
      await deleteDoc(reqRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, reqPath);
    }
  }

  // 6. Atomically create friendRequests/{reqId} and notifications/{notifId}
  const notifId = makeDocId('notif');
  const notifPath = `notifications/${notifId}`;
  const notifRef = doc(db, 'notifications', notifId);
  const payloads = buildFriendRequestPayloads({
    reqId,
    notifId,
    fromUser: currentUser,
    toUser: freshTarget,
  });

  try {
    const batch = writeBatch(db);
    batch.set(reqRef, {
      ...payloads.friendRequest,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(notifRef, {
      ...payloads.notification,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${reqPath} & ${notifPath}`);
  }
}

export async function acceptFriendRequest(
  req: FriendRequest,
  currentUser: UserProfile
): Promise<void> {
  const notifId = makeDocId('notif');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'friendRequests', req.id), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', currentUser.uid, 'friends', req.fromUid), {
      uid: currentUser.uid,
      friendUid: req.fromUid,
      username: req.fromUsername,
      displayName: req.fromName,
      photoURL: req.fromPhoto || '',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', req.fromUid, 'friends', currentUser.uid), {
      uid: req.fromUid,
      friendUid: currentUser.uid,
      username: currentUser.username,
      displayName: currentUser.displayName,
      photoURL: currentUser.photoURL || '',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: req.fromUid,
      fromUid: currentUser.uid,
      fromName: currentUser.displayName,
      type: 'friend_accepted',
      title: 'Friend Request Accepted',
      body: `@${currentUser.username} accepted your friend request.`,
      refId: req.id,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendRequests/${req.id}`);
  }
}

export async function declineFriendRequest(reqId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'friendRequests', reqId), {
      status: 'declined',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendRequests/${reqId}`);
  }
}

export async function cancelFriendRequest(reqId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'friendRequests', reqId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendRequests/${reqId}`);
  }
}

export async function removeFriend(myUid: string, friendUid: string): Promise<void> {
  const pairId = deterministicPairId(myUid, friendUid);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', myUid, 'friends', friendUid));
    batch.delete(doc(db, 'users', friendUid, 'friends', myUid));
    await batch.commit();
    const reqRef = doc(db, 'friendRequests', pairId);
    const reqSnap = await getDoc(reqRef);
    if (reqSnap.exists() && reqSnap.data()?.status !== 'pending') {
      await deleteDoc(reqRef);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${myUid}/friends/${friendUid}`);
  }
}

export async function blockUserAccount(
  myUid: string,
  target: { uid: string; username?: string; displayName?: string }
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', myUid, 'blocked', target.uid), {
      uid: myUid,
      blockedUid: target.uid,
      username: target.username || '',
      displayName: (target.displayName || '').slice(0, MAX_DISPLAY_NAME_LENGTH),
      createdAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'users', myUid, 'friends', target.uid));
    batch.delete(doc(db, 'users', target.uid, 'friends', myUid));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${myUid}/blocked/${target.uid}`);
  }
}

export async function unblockUserAccount(myUid: string, blockedUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', myUid, 'blocked', blockedUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${myUid}/blocked/${blockedUid}`);
  }
}

export async function ensureDirectConversation(
  myUid: string,
  friendUid: string
): Promise<string> {
  if (!myUid || !friendUid) {
    throw new Error('Both user IDs are required to open a conversation.');
  }
  if (myUid === friendUid) {
    throw new Error('You cannot start a direct conversation with yourself.');
  }
  const pair = deterministicPairId(myUid, friendUid);
  const convId = `dm_${pair}`;
  const convPath = `conversations/${convId}`;
  const convRef = doc(db, 'conversations', convId);

  // 1. Check whether the direct conversation already exists
  let snap;
  try {
    snap = await getDoc(convRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, convPath);
  }
  if (snap.exists()) {
    return convId;
  }

  // 2. Verify target profile exists before creating conversation
  let targetSnap;
  try {
    targetSnap = await getDoc(doc(db, 'users', friendUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${friendUid}`);
  }
  if (!targetSnap.exists()) {
    throw new Error('This user account is no longer available.');
  }

  // 3. Create deterministic direct conversation
  const sorted = [myUid, friendUid].sort();
  try {
    await setDoc(convRef, {
      id: convId,
      type: 'direct',
      participantIds: sorted,
      adminIds: sorted,
      unreadCounts: { [myUid]: 0, [friendUid]: 0 },
      lastMessageText: '',
      createdBy: myUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return convId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, convPath);
  }
}

export async function createGroupConversation(params: {
  creator: UserProfile;
  name: string;
  description: string;
  photoURL?: string;
  memberIds: string[];
  allowMembersInvite: boolean;
}): Promise<string> {
  const convId = makeDocId('grp');
  const uniqueMembers = Array.from(new Set([params.creator.uid, ...params.memberIds])).slice(0, 50);
  const unreadCounts: Record<string, number> = {};
  uniqueMembers.forEach((id) => {
    unreadCounts[id] = 0;
  });
  const cleanName = params.name.trim().slice(0, MAX_GROUP_NAME_LENGTH) || 'New Group';
  const cleanDesc = params.description.trim().slice(0, MAX_GROUP_DESC_LENGTH);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'conversations', convId), {
      id: convId,
      type: 'group',
      participantIds: uniqueMembers,
      adminIds: [params.creator.uid],
      name: cleanName,
      description: cleanDesc,
      photoURL: (params.photoURL || 'preset:deep-ocean').slice(0, 1000),
      allowMembersInvite: params.allowMembersInvite,
      lastMessageText: `${params.creator.displayName} created "${cleanName}"`,
      lastMessageSenderId: params.creator.uid,
      unreadCounts,
      createdBy: params.creator.uid,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const sysMsgId = makeDocId('msg');
    batch.set(doc(db, 'conversations', convId, 'messages', sysMsgId), {
      id: sysMsgId,
      senderId: params.creator.uid,
      senderName: params.creator.displayName,
      type: 'system',
      text: `${params.creator.displayName} created group "${cleanName}"`,
      readBy: [params.creator.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    uniqueMembers
      .filter((id) => id !== params.creator.uid)
      .forEach((uid) => {
        const notifId = makeDocId('notif');
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          userId: uid,
          fromUid: params.creator.uid,
          fromName: params.creator.displayName,
          type: 'group_invite',
          title: 'Added to Group',
          body: `${params.creator.displayName} added you to "${cleanName}".`,
          refId: convId,
          read: false,
          createdAt: serverTimestamp(),
        });
      });

    await batch.commit();
    return convId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${convId}`);
  }
}

export async function sendChatMessage(params: {
  conversation: Conversation;
  sender: UserProfile;
  type: MessageKind;
  text: string;
  clientMsgId?: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: string;
  duration?: string;
  stickerId?: string;
  gifId?: string;
  replyTo?: MessageReplyPreview;
  forwarded?: boolean;
}): Promise<string> {
  const msgId = params.clientMsgId || makeDocId('msg');
  const cleanText = params.text.trim().slice(0, MAX_MESSAGE_TEXT_LENGTH);

  const msgPayload: Record<string, unknown> = {
    id: msgId,
    senderId: params.sender.uid,
    senderName: (params.sender.displayName.trim() || params.sender.username).slice(
      0,
      MAX_DISPLAY_NAME_LENGTH
    ),
    type: params.type,
    text: cleanText,
    readBy: [params.sender.uid],
    starredBy: [],
    reactions: {},
    forwarded: Boolean(params.forwarded),
    edited: false,
    deleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.mediaUrl) msgPayload.mediaUrl = params.mediaUrl.slice(0, 2000);
  if (params.fileName) msgPayload.fileName = params.fileName.slice(0, 200);
  if (params.fileSize) msgPayload.fileSize = params.fileSize.slice(0, 40);
  if (params.duration) msgPayload.duration = params.duration.slice(0, 20);
  if (params.stickerId) msgPayload.stickerId = params.stickerId.slice(0, 64);
  if (params.gifId) msgPayload.gifId = params.gifId.slice(0, 64);
  if (params.replyTo) msgPayload.replyTo = params.replyTo;

  const preview = formatConversationPreview({
    type: params.type,
    text: cleanText,
    fileName: params.fileName,
    deleted: false,
  });

  const nextUnread: Record<string, number> = { ...(params.conversation.unreadCounts || {}) };
  const otherRecipients = params.conversation.participantIds.filter(
    (uid) => uid && uid !== params.sender.uid
  );
  params.conversation.participantIds.forEach((uid) => {
    if (uid === params.sender.uid) {
      nextUnread[uid] = 0;
    } else {
      nextUnread[uid] = (nextUnread[uid] || 0) + 1;
    }
  });

  const senderLabel = (params.sender.displayName.trim() || params.sender.username).slice(0, 60);
  const notifTitle =
    params.conversation.type === 'group'
      ? (params.conversation.name || 'Group Chat').slice(0, 100)
      : senderLabel;
  const notifBody = (
    params.conversation.type === 'group'
      ? `${senderLabel}: ${preview || 'Sent a message'}`
      : preview || `${senderLabel} sent you a message.`
  ).slice(0, 300);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'conversations', params.conversation.id, 'messages', msgId), msgPayload);
    batch.update(doc(db, 'conversations', params.conversation.id), {
      lastMessageText: preview.slice(0, 500),
      lastMessageSenderId: params.sender.uid,
      lastMessageAt: serverTimestamp(),
      unreadCounts: nextUnread,
      updatedAt: serverTimestamp(),
    });
    // Include deterministic notification in the same atomic batch for direct chats
    if (params.conversation.type === 'direct' && otherRecipients.length === 1) {
      const recipientUid = otherRecipients[0];
      const notifId = `notif_msg_${msgId}_${recipientUid}`.slice(0, 128);
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: recipientUid,
        fromUid: params.sender.uid,
        fromName: senderLabel,
        type: 'message',
        title: notifTitle,
        body: notifBody,
        refId: params.conversation.id,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `conversations/${params.conversation.id}/messages/${msgId}`
    );
  }

  // Best-effort per-member notifications for group chats (capped to protect Spark write quota;
  // a single blocked member cannot prevent the group message itself from delivering)
  if (params.conversation.type === 'group' && otherRecipients.length > 0) {
    const capped = otherRecipients.slice(0, 15);
    await Promise.allSettled(
      capped.map((recipientUid) => {
        const notifId = `notif_msg_${msgId}_${recipientUid}`.slice(0, 128);
        return setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          userId: recipientUid,
          fromUid: params.sender.uid,
          fromName: senderLabel,
          type: 'message',
          title: notifTitle,
          body: notifBody,
          refId: params.conversation.id,
          read: false,
          createdAt: serverTimestamp(),
        });
      })
    );
  }

  return msgId;
}

export async function editChatMessage(
  convId: string,
  msgId: string,
  newText: string
): Promise<void> {
  const clean = newText.trim().slice(0, MAX_MESSAGE_TEXT_LENGTH);
  if (!clean) return;
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msgId), {
      text: clean,
      edited: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}/messages/${msgId}`);
  }
}

export async function softDeleteChatMessage(convId: string, msgId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msgId), {
      text: 'This message was deleted.',
      deleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}/messages/${msgId}`);
  }
}

export async function toggleMessageReaction(
  convId: string,
  msg: ChatMessage,
  emoji: string,
  uid: string
): Promise<void> {
  const nextReactions = toggleReactionMap(msg.reactions, emoji, uid);
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msg.id), {
      reactions: nextReactions,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}/messages/${msg.id}`);
  }
}

export async function toggleMessageStar(
  convId: string,
  msg: ChatMessage,
  uid: string
): Promise<void> {
  const current = msg.starredBy || [];
  const next = current.includes(uid)
    ? current.filter((id) => id !== uid)
    : [...current, uid].slice(0, 50);
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msg.id), {
      starredBy: next,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}/messages/${msg.id}`);
  }
}

export async function markMessageRead(
  convId: string,
  msg: ChatMessage,
  uid: string
): Promise<void> {
  const current = msg.readBy || [];
  if (current.includes(uid)) return;
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msg.id), {
      readBy: [...current, uid].slice(0, 50),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}/messages/${msg.id}`);
  }
}

export async function resetConversationUnread(
  conv: Conversation,
  uid: string
): Promise<void> {
  if (!conv.unreadCounts?.[uid]) return;
  const next = { ...(conv.unreadCounts || {}), [uid]: 0 };
  try {
    await updateDoc(doc(db, 'conversations', conv.id), {
      unreadCounts: next,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conv.id}`);
  }
}

export async function setPinnedMessage(
  convId: string,
  pinnedMessageId: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', convId), {
      pinnedMessageId: pinnedMessageId.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}`);
  }
}

export async function setTypingStatus(
  convId: string,
  user: UserProfile,
  isTyping: boolean
): Promise<void> {
  try {
    await setDoc(doc(db, 'conversations', convId, 'typing', user.uid), {
      uid: user.uid,
      displayName: user.displayName.slice(0, MAX_DISPLAY_NAME_LENGTH),
      isTyping,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${convId}/typing/${user.uid}`);
  }
}

export async function updateGroupDetails(
  convId: string,
  updates: {
    name?: string;
    description?: string;
    photoURL?: string;
    allowMembersInvite?: boolean;
    participantIds?: string[];
    adminIds?: string[];
  }
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) payload.name = updates.name.trim().slice(0, MAX_GROUP_NAME_LENGTH);
  if (updates.description !== undefined) payload.description = updates.description.trim().slice(0, MAX_GROUP_DESC_LENGTH);
  if (updates.photoURL !== undefined) payload.photoURL = updates.photoURL.slice(0, 1000);
  if (updates.allowMembersInvite !== undefined) payload.allowMembersInvite = updates.allowMembersInvite;
  if (updates.participantIds !== undefined) payload.participantIds = updates.participantIds.slice(0, 50);
  if (updates.adminIds !== undefined) payload.adminIds = updates.adminIds.slice(0, 20);

  try {
    await updateDoc(doc(db, 'conversations', convId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}`);
  }
}

export async function leaveGroupConversation(
  conv: Conversation,
  uid: string
): Promise<void> {
  const nextParticipants = conv.participantIds.filter((id) => id !== uid);
  let nextAdmins = conv.adminIds.filter((id) => id !== uid);
  if (nextParticipants.length === 0) {
    try {
      await deleteDoc(doc(db, 'conversations', conv.id));
      return;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `conversations/${conv.id}`);
    }
  }
  if (nextAdmins.length === 0 && nextParticipants.length > 0) {
    nextAdmins = [nextParticipants[0]];
  }
  try {
    await updateDoc(doc(db, 'conversations', conv.id), {
      participantIds: nextParticipants,
      adminIds: nextAdmins,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conv.id}`);
  }
}

export async function markNotificationRead(notif: NotificationItem): Promise<void> {
  if (notif.read) return;
  try {
    await updateDoc(doc(db, 'notifications', notif.id), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notif.id}`);
  }
}

export async function markAllNotificationsRead(notifications: NotificationItem[]): Promise<void> {
  const unread = notifications.filter((n) => !n.read && n.id);
  if (unread.length === 0) return;
  try {
    // Chunk safely below Firestore 500-operation batch limit
    for (let i = 0; i < unread.length; i += 400) {
      const slice = unread.slice(i, i + 400);
      const batch = writeBatch(db);
      slice.forEach((n) => {
        batch.update(doc(db, 'notifications', n.id), { read: true });
      });
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

export async function markConversationNotificationsRead(
  notifications: NotificationItem[],
  convId: string
): Promise<void> {
  const unread = notifications.filter(
    (n) => !n.read && (n.type === 'message' || n.type === 'group_invite') && n.refId === convId
  );
  if (unread.length === 0) return;
  await markAllNotificationsRead(unread);
}

export async function createMissedCallNotification(
  call: CallSession,
  sender: UserProfile
): Promise<void> {
  const recipientUid = call.callerId === sender.uid ? call.calleeId : call.callerId;
  if (!recipientUid || recipientUid === sender.uid) return;
  const notifId = `notif_call_${call.id}_missed`.slice(0, 128);
  const senderLabel = (sender.displayName.trim() || sender.username).slice(0, 60);
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: recipientUid,
      fromUid: sender.uid,
      fromName: senderLabel,
      type: 'call',
      title: `Missed ${call.kind === 'video' ? 'Video' : 'Voice'} Call`,
      body: `You missed a ${call.kind} call from ${senderLabel}.`,
      refId: call.id,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Best-effort; do not crash call teardown if notification already exists or user blocked
  }
}

export async function deleteNotificationItem(notifId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notifications', notifId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `notifications/${notifId}`);
  }
}

export async function uploadMediaFile(
  folder: 'avatars' | 'chat' | 'voice' | 'groups',
  uid: string,
  file: Blob,
  fileName: string
): Promise<string> {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const path = `novbie/${folder}/${uid}/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, path);
  try {
    await uploadBytes(storageRef, file);
    return await getDownloadURL(storageRef);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (
      code.includes('unauthorized') ||
      code.includes('unknown') ||
      code.includes('retry-limit') ||
      code.includes('bucket-not-found') ||
      code.includes('project-not-found') ||
      code.includes('quota-exceeded')
    ) {
      throw new Error(
        'Firebase Storage is not available or not yet enabled for project "novbie" (new default Storage buckets require Blaze plan in Firebase Console). Avatar presets and text messaging still work normally.'
      );
    }
    throw err;
  }
}

export function createNotificationRef(uid: string) {
  return collection(db, 'notifications');
}
