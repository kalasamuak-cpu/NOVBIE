import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  Copy,
  Edit3,
  FileText,
  Forward,
  Image as ImageIcon,
  Mic,
  Paperclip,
  Phone,
  Pin,
  Plus,
  Reply,
  RotateCcw,
  Search,
  Send,
  Smile,
  Square,
  Star,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  formatDateSeparator,
  formatShortTime,
  getDayKey,
  isPresenceOnline,
  isTypingFresh,
  normalizeChatMessage,
  sortMessagesChronologically,
} from '../logic/timestamp';
import { EMPTY_USER_STATE_COPY, filterConversations, searchMessagesInList } from '../logic/chatEngine';
import {
  editChatMessage,
  makeDocId,
  markMessageRead,
  resetConversationUnread,
  sendChatMessage,
  setPinnedMessage,
  setTypingStatus,
  softDeleteChatMessage,
  toggleMessageReaction,
  toggleMessageStar,
  uploadMediaFile,
} from '../services/novbieData';
import type {
  ChatMessage,
  Conversation,
  FriendLink,
  MessageReplyPreview,
  TypingStatus,
  UserProfile,
} from '../types/novbie';
import { Avatar } from './Avatar';
import { CreateGroupModal, GroupSettingsModal } from './GroupModals';

const QUICK_EMOJIS = ['❤️', '👍', '🔥', '😂', '😮', '👏', '✨', '🎉'];

const BUILTIN_STICKERS = [
  { id: 'stk-hi', label: 'Wave Hi', accent: '#E83F59', text: 'Hey!' },
  { id: 'stk-spark', label: 'Connect', accent: '#3478FF', text: 'Connected' },
  { id: 'stk-cheers', label: 'Cheers', accent: '#FF7185', text: 'Awesome!' },
  { id: 'stk-omw', label: 'On my way', accent: '#173B83', text: 'On the way' },
];

const BUILTIN_GIFS = [
  { id: 'gif-pulse', label: 'Heart Pulse', text: 'Sending good vibes' },
  { id: 'gif-orbit', label: 'Orbit Signal', text: 'Incoming signal!' },
  { id: 'gif-rocket', label: 'Launch', text: 'Let’s go!' },
];

interface ChatWorkspaceProps {
  currentUser: UserProfile;
  conversations: Conversation[];
  activeConvId: string | null;
  onSelectConversation: (convId: string | null) => void;
  friends: FriendLink[];
  profiles: Record<string, UserProfile>;
  onGoToFriends: () => void;
  onStartCall: (peerUid: string, kind: 'voice' | 'video') => void;
  onConversationViewed?: (convId: string) => void;
}

const INITIAL_MSG_LIMIT = 80;
const MSG_PAGE_STEP = 60;
const TYPING_THROTTLE_MS = 3000;

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  currentUser,
  conversations,
  activeConvId,
  onSelectConversation,
  friends,
  profiles,
  onGoToFriends,
  onStartCall,
  onConversationViewed,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread' | 'groups'>('all');
  const [listSearch, setListSearch] = useState('');
  const [serverMessages, setServerMessages] = useState<ChatMessage[]>([]);
  const [optimisticMessages, setOptimisticMessages] = useState<ChatMessage[]>([]);
  const [msgLimit, setMsgLimit] = useState(INITIAL_MSG_LIMIT);
  const [msgsLoading, setMsgsLoading] = useState(false);
  const [rawTypingUsers, setRawTypingUsers] = useState<TypingStatus[]>([]);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [composerText, setComposerText] = useState('');
  const [replyTo, setReplyTo] = useState<MessageReplyPreview | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<ChatMessage | null>(null);
  const [selectedMsgActions, setSelectedMsgActions] = useState<string | null>(null);
  const [msgSearchOpen, setMsgSearchOpen] = useState(false);
  const [msgSearchQuery, setMsgSearchQuery] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);
  const [pickerTab, setPickerTab] = useState<'none' | 'emoji' | 'sticker' | 'gif'>('none');
  const [attachOpen, setAttachOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [groupSettingsOpen, setGroupSettingsOpen] = useState(false);
  const [composerError, setComposerError] = useState('');
  const [uploading, setUploading] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);

  const feedScrollRef = useRef<HTMLDivElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const nearBottomRef = useRef(true);
  const prevConvIdRef = useRef<string | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastTypingWriteRef = useRef<number>(0);
  const lastTypingConvRef = useRef<string | null>(null);
  const markingReadRef = useRef<Set<string>>(new Set());

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  // Merge confirmed/pending server messages with local optimistic/failed messages (deduped by id)
  const messages = useMemo(() => {
    const serverIds = new Set(serverMessages.map((m) => m.id));
    const remainingLocal = optimisticMessages.filter((m) => !serverIds.has(m.id));
    return sortMessagesChronologically([...serverMessages, ...remainingLocal]);
  }, [serverMessages, optimisticMessages]);

  // Periodically expire stale typing indicators & presence dots without extra Firestore reads
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 4000);
    return () => window.clearInterval(timer);
  }, []);

  const typingUsers = useMemo(
    () => rawTypingUsers.filter((t) => isTypingFresh(t, nowTick)),
    [rawTypingUsers, nowTick]
  );

  const peerNames = useMemo(() => {
    const map: Record<string, string> = {};
    Object.values(profiles).forEach((p) => {
      map[p.uid] = p.displayName;
    });
    friends.forEach((f) => {
      if (!map[f.friendUid]) map[f.friendUid] = f.displayName;
    });
    return map;
  }, [profiles, friends]);

  const filteredConversations = useMemo(
    () => filterConversations(conversations, filter, listSearch, currentUser.uid, peerNames),
    [conversations, filter, listSearch, currentUser.uid, peerNames]
  );

  // Reset pagination & clear previous chat's typing indicator when switching conversations
  useEffect(() => {
    const prevConv = lastTypingConvRef.current;
    if (prevConv && prevConv !== activeConvId) {
      if (typingTimerRef.current) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      void setTypingStatus(prevConv, currentUser, false).catch(() => {});
      lastTypingWriteRef.current = 0;
    }
    lastTypingConvRef.current = activeConvId;
    setMsgLimit(INITIAL_MSG_LIMIT);
    setOptimisticMessages([]);
    setSelectedMsgActions(null);
    setReplyTo(null);
    setEditingMsg(null);
    nearBottomRef.current = true;
    markingReadRef.current.clear();

    return () => {
      if (typingTimerRef.current) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    };
  }, [activeConvId, currentUser.uid]);

  // Subscribe to messages for active conversation (with pagination & pending-write metadata)
  useEffect(() => {
    if (!activeConvId) {
      setServerMessages([]);
      setMsgsLoading(false);
      return;
    }
    setMsgsLoading(true);
    setComposerError('');
    const path = `conversations/${activeConvId}/messages`;
    const q = query(
      collection(db, 'conversations', activeConvId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(msgLimit)
    );
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        setMsgsLoading(false);
        const list = snap.docs
          .map((d) => normalizeChatMessage(d.id, d.data(), d.metadata.hasPendingWrites))
          .filter((m): m is ChatMessage => m !== null);
        setServerMessages(sortMessagesChronologically(list));
      },
      (err) => {
        setMsgsLoading(false);
        setComposerError(
          err instanceof Error ? err.message : 'Unable to sync messages right now.'
        );
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [activeConvId, msgLimit]);

  // Subscribe to typing indicator for active conversation
  useEffect(() => {
    if (!activeConvId) {
      setRawTypingUsers([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'conversations', activeConvId, 'typing'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as TypingStatus)
          .filter((t) => t && t.uid !== currentUser.uid && t.isTyping);
        setRawTypingUsers(list);
      },
      () => {
        // Non-fatal: typing indicator failure should never crash chat
      }
    );
    return unsub;
  }, [activeConvId, currentUser.uid]);

  // Reset unread count, clear matching message notifications, & mark read receipts race-safely
  useEffect(() => {
    if (!activeConv) return;
    if (activeConv.unreadCounts?.[currentUser.uid]) {
      void resetConversationUnread(activeConv, currentUser.uid).catch(() => {});
    }
    onConversationViewed?.(activeConv.id);

    if (currentUser.readReceipts) {
      serverMessages.forEach((m) => {
        if (m._pending || m.senderId === currentUser.uid) return;
        if ((m.readBy || []).includes(currentUser.uid)) return;
        if (markingReadRef.current.has(m.id)) return;
        markingReadRef.current.add(m.id);
        void markMessageRead(activeConv.id, m, currentUser.uid).catch(() => {
          markingReadRef.current.delete(m.id);
        });
      });
    }
  }, [activeConv, serverMessages, currentUser.uid, currentUser.readReceipts, onConversationViewed]);

  // Smart auto-scroll: only scroll if near bottom or switched to a different conversation
  useEffect(() => {
    const switched = prevConvIdRef.current !== activeConvId;
    prevConvIdRef.current = activeConvId;
    if (switched || nearBottomRef.current) {
      feedEndRef.current?.scrollIntoView({ behavior: switched ? 'auto' : 'smooth' });
    }
  }, [messages.length, activeConvId]);

  const getConversationMeta = (conv: Conversation) => {
    if (conv.type === 'group') {
      return {
        title: conv.name || 'Group',
        photo: conv.photoURL || 'preset:deep-ocean',
        subtitle: `${conv.participantIds.length} members`,
        online: false,
        peerUid: null as string | null,
      };
    }
    const peerUid = conv.participantIds.find((id) => id !== currentUser.uid) || '';
    const peerProfile = profiles[peerUid];
    const friendRecord = friends.find((f) => f.friendUid === peerUid);
    const title = peerProfile?.displayName || friendRecord?.displayName || 'NOVBIE User';
    const photo = peerProfile?.photoURL || friendRecord?.photoURL || '';
    const online = isPresenceOnline(peerProfile, nowTick);
    const lastSeenText =
      peerProfile?.showLastSeen && peerProfile?.lastSeen
        ? formatShortTime(peerProfile.lastSeen)
        : '';
    const subtitle = online
      ? 'Online'
      : lastSeenText
      ? `Last seen ${lastSeenText}`
      : `@${peerProfile?.username || friendRecord?.username || 'user'}`;
    return { title, photo, subtitle, online, peerUid };
  };

  // Throttled typing indicator write (max once per 3 seconds while typing)
  const handleTypingChange = (val: string) => {
    setComposerText(val);
    if (!activeConv) return;
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);

    const hasText = val.trim().length > 0;
    const now = Date.now();
    if (hasText) {
      if (now - lastTypingWriteRef.current >= TYPING_THROTTLE_MS) {
        lastTypingWriteRef.current = now;
        void setTypingStatus(activeConv.id, currentUser, true).catch(() => {});
      }
      typingTimerRef.current = window.setTimeout(() => {
        lastTypingWriteRef.current = 0;
        void setTypingStatus(activeConv.id, currentUser, false).catch(() => {});
      }, 3500);
    } else {
      lastTypingWriteRef.current = 0;
      void setTypingStatus(activeConv.id, currentUser, false).catch(() => {});
    }
  };

  const dispatchOptimisticMessage = async (opts: {
    conv: Conversation;
    type: ChatMessage['type'];
    text: string;
    stickerId?: string;
    gifId?: string;
    reply?: MessageReplyPreview;
    existingClientMsgId?: string;
  }) => {
    const clientMsgId = opts.existingClientMsgId || makeDocId('msg');
    const localMsg: ChatMessage = {
      id: clientMsgId,
      senderId: currentUser.uid,
      senderName: currentUser.displayName,
      type: opts.type,
      text: opts.text,
      stickerId: opts.stickerId,
      gifId: opts.gifId,
      replyTo: opts.reply,
      readBy: [currentUser.uid],
      starredBy: [],
      reactions: {},
      createdAt: Date.now(),
      _pending: true,
      _failed: false,
      _error: undefined,
    };

    setOptimisticMessages((prev) => {
      const filtered = prev.filter((m) => m.id !== clientMsgId);
      return [...filtered, localMsg];
    });
    nearBottomRef.current = true;
    setComposerError('');

    try {
      await sendChatMessage({
        conversation: opts.conv,
        sender: currentUser,
        type: opts.type,
        text: opts.text,
        clientMsgId,
        stickerId: opts.stickerId,
        gifId: opts.gifId,
        replyTo: opts.reply,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send message.';
      setOptimisticMessages((prev) =>
        prev.map((m) =>
          m.id === clientMsgId ? { ...m, _pending: false, _failed: true, _error: msg } : m
        )
      );
      setComposerError('Message failed to send. Tap Retry on the message.');
    }
  };

  const handleSendText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeConv) return;
    const text = composerText.trim();
    if (!text) return;

    setComposerText('');
    setPickerTab('none');
    lastTypingWriteRef.current = 0;
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    void setTypingStatus(activeConv.id, currentUser, false).catch(() => {});

    if (editingMsg) {
      const targetId = editingMsg.id;
      setEditingMsg(null);
      try {
        await editChatMessage(activeConv.id, targetId, text);
      } catch (err) {
        setComposerError(err instanceof Error ? err.message : 'Unable to edit message.');
      }
      return;
    }

    const replySnapshot = replyTo || undefined;
    setReplyTo(null);
    await dispatchOptimisticMessage({
      conv: activeConv,
      type: 'text',
      text,
      reply: replySnapshot,
    });
  };

  const handleSendSticker = async (sticker: (typeof BUILTIN_STICKERS)[number]) => {
    if (!activeConv) return;
    setPickerTab('none');
    await dispatchOptimisticMessage({
      conv: activeConv,
      type: 'sticker',
      text: sticker.text,
      stickerId: sticker.id,
    });
  };

  const handleSendGif = async (gif: (typeof BUILTIN_GIFS)[number]) => {
    if (!activeConv) return;
    setPickerTab('none');
    await dispatchOptimisticMessage({
      conv: activeConv,
      type: 'gif',
      text: gif.text,
      gifId: gif.id,
    });
  };

  const handleFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'video' | 'document'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachOpen(false);
    if (!file || !activeConv) return;

    if (file.size > 15 * 1024 * 1024) {
      setComposerError('Files must be 15 MB or smaller.');
      return;
    }

    setUploading(true);
    setComposerError('');
    try {
      const url = await uploadMediaFile('chat', currentUser.uid, file, file.name);
      const sizeKb = Math.max(1, Math.round(file.size / 1024));
      await sendChatMessage({
        conversation: activeConv,
        sender: currentUser,
        type: kind,
        text: kind === 'document' ? file.name : '',
        mediaUrl: url,
        fileName: file.name,
        fileSize: sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`,
      });
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const startVoiceRecording = async () => {
    if (!activeConv) return;
    setComposerError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: 'audio/webm' });
        const dur = recSeconds;
        setRecSeconds(0);
        if (blob.size < 200 || !activeConv) return;
        setUploading(true);
        try {
          const url = await uploadMediaFile('voice', currentUser.uid, blob, `voice_${Date.now()}.webm`);
          const mm = String(Math.floor(dur / 60)).padStart(1, '0');
          const ss = String(dur % 60).padStart(2, '0');
          await sendChatMessage({
            conversation: activeConv,
            sender: currentUser,
            type: 'voice',
            text: `Voice note (${mm}:${ss})`,
            mediaUrl: url,
            duration: `${mm}:${ss}`,
          });
        } catch (err) {
          setComposerError(err instanceof Error ? err.message : 'Voice note upload failed.');
        } finally {
          setUploading(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecSeconds(0);
      recTimerRef.current = window.setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setComposerError('Microphone access was denied or unavailable.');
    }
  };

  const stopVoiceRecording = () => {
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    mediaRecorderRef.current?.stop();
    setRecording(false);
  };

  const handleForwardTo = async (targetConv: Conversation) => {
    if (!forwardingMsg) return;
    try {
      await sendChatMessage({
        conversation: targetConv,
        sender: currentUser,
        type: forwardingMsg.type,
        text: forwardingMsg.text,
        mediaUrl: forwardingMsg.mediaUrl,
        fileName: forwardingMsg.fileName,
        fileSize: forwardingMsg.fileSize,
        duration: forwardingMsg.duration,
        stickerId: forwardingMsg.stickerId,
        gifId: forwardingMsg.gifId,
        forwarded: true,
      });
      setForwardingMsg(null);
      onSelectConversation(targetConv.id);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Unable to forward message.');
    }
  };

  const visibleMessages = useMemo(() => {
    let list = messages;
    if (starredOnly) {
      list = list.filter((m) => (m.starredBy || []).includes(currentUser.uid));
    }
    if (msgSearchOpen && msgSearchQuery.trim()) {
      list = searchMessagesInList(list, msgSearchQuery);
    }
    return list;
  }, [messages, starredOnly, msgSearchOpen, msgSearchQuery, currentUser.uid]);

  const pinnedMsg = activeConv?.pinnedMessageId
    ? messages.find((m) => m.id === activeConv.pinnedMessageId)
    : undefined;

  const activeMeta = activeConv ? getConversationMeta(activeConv) : null;

  return (
    <div className="h-full flex overflow-hidden">
      {/* Left Conversation List Column */}
      <aside
        className={`${
          activeConvId ? 'hidden lg:flex' : 'flex'
        } w-full lg:w-[340px] xl:w-[380px] shrink-0 flex-col border-r border-slate-200 dark:border-white/10 bg-white/70 dark:bg-[#0B1221]/80`}
      >
        <div className="p-4 space-y-3 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-[#F5F6FC]">Chats</h1>
            <button
              type="button"
              onClick={() => setCreateGroupOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl novbie-gradient-bg px-3 py-2 text-xs font-semibold text-[#F5F6FC] shadow-sm whitespace-nowrap min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              <span>New Group</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              placeholder="Search conversations"
              aria-label="Search conversations"
              className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2D] pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF]"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#101A2D]" role="tablist">
            {[
              { id: 'all' as const, label: 'All' },
              { id: 'unread' as const, label: 'Unread' },
              { id: 'groups' as const, label: 'Groups' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={filter === t.id}
                onClick={() => setFilter(t.id)}
                className={`rounded-lg py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
                  filter === t.id
                    ? 'bg-white dark:bg-[#173B83]/60 text-slate-900 dark:text-[#F5F6FC] shadow-sm'
                    : 'text-slate-600 dark:text-[#929BAE]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Conversations List or Empty State */}
        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center">
              <div className="w-14 h-14 rounded-2xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC]">
                <UserPlus className="w-6 h-6" />
              </div>
              <h2 className="mt-4 text-base font-bold text-slate-900 dark:text-[#F5F6FC]">
                {EMPTY_USER_STATE_COPY.chatsTitle}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-[#929BAE] max-w-xs">
                {EMPTY_USER_STATE_COPY.chatsDescription}
              </p>
              <button
                type="button"
                onClick={onGoToFriends}
                className="mt-5 rounded-xl novbie-gradient-bg px-5 py-2.5 text-xs font-semibold text-[#F5F6FC] min-h-[44px]"
              >
                Find Friends
              </button>
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-[#929BAE]">
              No matching conversations.
            </div>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/5">
              {filteredConversations.map((conv) => {
                const meta = getConversationMeta(conv);
                const unread = conv.unreadCounts?.[currentUser.uid] || 0;
                const isSelected = conv.id === activeConvId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors min-h-[68px] ${
                      isSelected
                        ? 'bg-[#3478FF]/12 dark:bg-[#173B83]/40'
                        : 'hover:bg-slate-100/80 dark:hover:bg-white/5'
                    }`}
                  >
                    <Avatar name={meta.title} photoURL={meta.photo} size="md" online={meta.online} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                          {meta.title}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-[#929BAE] tabular-nums shrink-0">
                          {formatShortTime(conv.lastMessageAt || conv.updatedAt)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-600 dark:text-[#929BAE] truncate">
                          {conv.lastMessageText || 'Start the conversation'}
                        </span>
                        {unread > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full novbie-gradient-bg text-[11px] font-bold text-[#F5F6FC] flex items-center justify-center tabular-nums shrink-0">
                            {unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Right Active Chat Pane */}
      <section
        className={`${
          activeConvId ? 'flex' : 'hidden lg:flex'
        } flex-1 flex-col min-w-0 bg-slate-50/70 dark:bg-[#080D19]`}
      >
        {!activeConv || !activeMeta ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-16 h-16 rounded-3xl novbie-glass flex items-center justify-center text-[#3478FF]">
              <Users className="w-7 h-7" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900 dark:text-[#F5F6FC]">
              {conversations.length === 0 ? EMPTY_USER_STATE_COPY.chatsTitle : 'Select a conversation'}
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-[#929BAE] max-w-md">
              {conversations.length === 0
                ? EMPTY_USER_STATE_COPY.chatsDescription
                : 'Choose a friend or group from the left panel to message or start a call.'}
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <header className="px-4 py-3 border-b border-slate-200 dark:border-white/10 bg-white/90 dark:bg-[#101A2D]/90 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  aria-label="Back to chats list"
                  onClick={() => onSelectConversation(null)}
                  className="lg:hidden w-10 h-10 rounded-xl flex items-center justify-center text-slate-700 dark:text-[#F5F6FC] hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <Avatar
                  name={activeMeta.title}
                  photoURL={activeMeta.photo}
                  size="sm"
                  online={activeMeta.online}
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-[#F5F6FC] truncate">
                    {activeMeta.title}
                  </div>
                  <div className="text-xs text-[#3478FF] truncate flex items-center gap-1.5">
                    {typingUsers.length > 0 ? (
                      <>
                        <span>
                          {typingUsers.map((t) => t.displayName || 'Someone').join(', ')} typing
                        </span>
                        <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                          <span className="w-1 h-1 rounded-full bg-[#3478FF] animate-bounce" />
                          <span className="w-1 h-1 rounded-full bg-[#3478FF] animate-bounce [animation-delay:120ms]" />
                          <span className="w-1 h-1 rounded-full bg-[#3478FF] animate-bounce [animation-delay:240ms]" />
                        </span>
                      </>
                    ) : (
                      activeMeta.subtitle
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label="Search messages in chat"
                  onClick={() => setMsgSearchOpen((v) => !v)}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                    msgSearchOpen
                      ? 'bg-[#3478FF]/15 text-[#3478FF]'
                      : 'text-slate-600 dark:text-[#929BAE] hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  <Search className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Filter starred messages"
                  onClick={() => setStarredOnly((v) => !v)}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                    starredOnly
                      ? 'bg-[#E83F59]/15 text-[#E83F59]'
                      : 'text-slate-600 dark:text-[#929BAE] hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  <Star className="w-4 h-4" />
                </button>
                {activeConv.type === 'direct' && activeMeta.peerUid ? (
                  <>
                    <button
                      type="button"
                      aria-label="Start voice call"
                      onClick={() => onStartCall(activeMeta.peerUid!, 'voice')}
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-700 dark:text-[#F5F6FC] hover:bg-slate-100 dark:hover:bg-white/10"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Start video call"
                      onClick={() => onStartCall(activeMeta.peerUid!, 'video')}
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-700 dark:text-[#F5F6FC] hover:bg-slate-100 dark:hover:bg-white/10"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    aria-label="Group settings"
                    onClick={() => setGroupSettingsOpen(true)}
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-700 dark:text-[#F5F6FC] hover:bg-slate-100 dark:hover:bg-white/10"
                  >
                    <Users className="w-4 h-4" />
                  </button>
                )}
              </div>
            </header>

            {/* Optional Search / Pinned Bar */}
            {msgSearchOpen && (
              <div className="px-4 py-2 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#101A2D] flex items-center gap-2">
                <input
                  type="search"
                  value={msgSearchQuery}
                  onChange={(e) => setMsgSearchQuery(e.target.value)}
                  placeholder="Search messages in this chat..."
                  className="flex-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080D19] px-3 py-1.5 text-xs text-slate-900 dark:text-[#F5F6FC]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setMsgSearchOpen(false);
                    setMsgSearchQuery('');
                  }}
                  className="text-xs font-semibold text-[#3478FF] px-2"
                >
                  Done
                </button>
              </div>
            )}

            {pinnedMsg && (
              <div className="px-4 py-2 border-b border-slate-200 dark:border-white/10 bg-[#3478FF]/10 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Pin className="w-3.5 h-3.5 text-[#3478FF] shrink-0" />
                  <span className="font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                    {pinnedMsg.text}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Unpin message"
                  onClick={() =>
                    void setPinnedMessage(activeConv.id, '').catch(() =>
                      setComposerError('Unable to unpin message right now.')
                    )
                  }
                  className="text-slate-500 hover:text-[#E83F59]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Message Feed */}
            <div
              ref={feedScrollRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
              }}
              className="flex-1 overflow-y-auto p-4 space-y-3"
            >
              {serverMessages.length >= msgLimit && !starredOnly && !msgSearchOpen && (
                <div className="text-center pb-2">
                  <button
                    type="button"
                    onClick={() => setMsgLimit((l) => l + MSG_PAGE_STEP)}
                    className="rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-[#101A2D] px-4 py-1.5 text-xs font-semibold text-[#3478FF] hover:bg-slate-50 dark:hover:bg-white/5"
                  >
                    Load older messages
                  </button>
                </div>
              )}

              {msgsLoading && visibleMessages.length === 0 ? (
                <div className="space-y-3 py-4 animate-pulse" aria-label="Loading messages">
                  <div className="h-12 w-2/3 rounded-2xl bg-slate-200 dark:bg-white/10" />
                  <div className="h-10 w-1/2 rounded-2xl bg-[#3478FF]/20 ml-auto" />
                  <div className="h-14 w-3/4 rounded-2xl bg-slate-200 dark:bg-white/10" />
                </div>
              ) : visibleMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6">
                  <p className="text-sm font-medium text-slate-600 dark:text-[#929BAE]">
                    {starredOnly
                      ? 'No starred messages in this conversation.'
                      : 'Say hello to start your conversation.'}
                  </p>
                </div>
              ) : (
                visibleMessages.map((msg, idx) => {
                  const prevDay = idx > 0 ? getDayKey(visibleMessages[idx - 1].createdAt) : '';
                  const currDay = getDayKey(msg.createdAt);
                  const dateLabel =
                    currDay && currDay !== prevDay ? formatDateSeparator(msg.createdAt) : '';

                  if (msg.type === 'system') {
                    return (
                      <React.Fragment key={msg.id}>
                        {dateLabel && (
                          <div className="text-center py-1">
                            <span className="inline-block rounded-full bg-slate-200/80 dark:bg-white/10 px-3 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-[#929BAE]">
                              {dateLabel}
                            </span>
                          </div>
                        )}
                        <div className="text-center py-1">
                          <span className="text-[11px] font-medium text-slate-500 dark:text-[#929BAE]">
                            {msg.text}
                          </span>
                        </div>
                      </React.Fragment>
                    );
                  }

                  const isMe = msg.senderId === currentUser.uid;
                  const isStarred = (msg.starredBy || []).includes(currentUser.uid);
                  const isRead = (msg.readBy || []).some((id) => id !== msg.senderId);
                  const stickerObj = BUILTIN_STICKERS.find((s) => s.id === msg.stickerId);
                  const gifObj = BUILTIN_GIFS.find((g) => g.id === msg.gifId);

                  return (
                    <React.Fragment key={msg.id}>
                      {dateLabel && (
                        <div className="text-center py-1">
                          <span className="inline-block rounded-full bg-slate-200/80 dark:bg-white/10 px-3 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-[#929BAE]">
                            {dateLabel}
                          </span>
                        </div>
                      )}
                      <div
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                      <div className="group relative max-w-[82%] sm:max-w-[70%]">
                        {!isMe && activeConv.type === 'group' && (
                          <div className="mb-1 ml-1 text-[11px] font-semibold text-[#3478FF]">
                            {msg.senderName || 'Member'}
                          </div>
                        )}

                        <div
                          onClick={() =>
                            setSelectedMsgActions((prev) => (prev === msg.id ? null : msg.id))
                          }
                          className={`rounded-2xl px-4 py-2.5 shadow-sm cursor-pointer transition-transform ${
                            isMe
                              ? 'novbie-gradient-bg text-[#F5F6FC] rounded-br-md'
                              : 'bg-white dark:bg-[#101A2D] text-slate-900 dark:text-[#F5F6FC] border border-slate-200 dark:border-white/10 rounded-bl-md'
                          }`}
                        >
                          {msg.forwarded && (
                            <div className="mb-1 text-[10px] opacity-80 italic">Forwarded</div>
                          )}

                          {msg.replyTo && (
                            <div className="mb-2 rounded-xl bg-black/15 px-2.5 py-1.5 text-xs border border-white/15">
                              <div className="font-semibold opacity-90">{msg.replyTo.senderName}</div>
                              <div className="opacity-80 truncate">{msg.replyTo.text}</div>
                            </div>
                          )}

                          {msg.deleted ? (
                            <p className="text-xs italic opacity-75">{msg.text}</p>
                          ) : msg.type === 'sticker' && stickerObj ? (
                            <div className="py-1 text-center">
                              <div
                                style={{ backgroundColor: stickerObj.accent }}
                                className="inline-block rounded-2xl px-5 py-3 text-base font-bold text-[#F5F6FC] shadow-md"
                              >
                                {stickerObj.text}
                              </div>
                            </div>
                          ) : msg.type === 'gif' && gifObj ? (
                            <div className="rounded-xl bg-black/20 p-3 text-center">
                              <div className="text-xs font-bold tracking-wide uppercase text-[#FF7185] animate-pulse">
                                {gifObj.label}
                              </div>
                              <div className="mt-1 text-sm font-semibold">{gifObj.text}</div>
                            </div>
                          ) : msg.type === 'image' && msg.mediaUrl ? (
                            <div className="space-y-1.5">
                              <img
                                src={msg.mediaUrl}
                                alt={msg.fileName || 'Shared image'}
                                referrerPolicy="no-referrer"
                                className="rounded-xl max-h-64 object-cover"
                              />
                              {msg.text && <p className="text-sm whitespace-pre-wrap">{msg.text}</p>}
                            </div>
                          ) : msg.type === 'video' && msg.mediaUrl ? (
                            <video
                              src={msg.mediaUrl}
                              controls
                              playsInline
                              className="rounded-xl max-h-64 w-full"
                            />
                          ) : msg.type === 'voice' && msg.mediaUrl ? (
                            <div className="space-y-1">
                              <div className="text-xs font-semibold">Voice Note · {msg.duration || '0:05'}</div>
                              <audio controls src={msg.mediaUrl} className="max-w-full h-9" />
                            </div>
                          ) : msg.type === 'document' && msg.mediaUrl ? (
                            <a
                              href={msg.mediaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2.5 underline-offset-2 hover:underline"
                            >
                              <FileText className="w-5 h-5 shrink-0" />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold truncate">{msg.fileName || msg.text}</div>
                                {msg.fileSize && <div className="text-[10px] opacity-80">{msg.fileSize}</div>}
                              </div>
                            </a>
                          ) : (
                            <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                              {msg.text}
                            </p>
                          )}

                          <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] opacity-85">
                            {isStarred && <Star className="w-3 h-3 fill-current" />}
                            {msg.edited && !msg.deleted && <span>edited</span>}
                            <span className="tabular-nums">{formatShortTime(msg.createdAt)}</span>
                            {isMe && (
                              msg._failed ? (
                                <AlertCircle className="w-3.5 h-3.5 text-[#FFDFDF]" aria-label="Failed to send" />
                              ) : msg._pending ? (
                                <Clock className="w-3 h-3 opacity-80" aria-label="Sending" />
                              ) : isRead ? (
                                <CheckCheck className="w-3.5 h-3.5 text-[#A7E6FF]" aria-label="Read" />
                              ) : (
                                <Check className="w-3.5 h-3.5" aria-label="Sent" />
                              )
                            )}
                          </div>
                        </div>

                        {isMe && msg._failed && activeConv && (
                          <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-[#E83F59]">
                            <span>Failed to send</span>
                            <button
                              type="button"
                              onClick={() =>
                                void dispatchOptimisticMessage({
                                  conv: activeConv,
                                  type: msg.type,
                                  text: msg.text,
                                  stickerId: msg.stickerId,
                                  gifId: msg.gifId,
                                  reply: msg.replyTo,
                                  existingClientMsgId: msg.id,
                                })
                              }
                              className="inline-flex items-center gap-1 font-semibold underline"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Retry</span>
                            </button>
                          </div>
                        )}

                        {/* Reactions row */}
                        {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                          <div className={`mt-1 flex flex-wrap gap-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                            {Object.entries(msg.reactions).map(([emoji, uids]) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() =>
                                  void toggleMessageReaction(activeConv.id, msg, emoji, currentUser.uid).catch(() =>
                                    setComposerError('Unable to update reaction.')
                                  )
                                }
                                className="rounded-full bg-white dark:bg-[#101A2D] border border-slate-200 dark:border-white/15 px-2 py-0.5 text-xs shadow-sm"
                              >
                                {emoji} {uids.length}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Action Bar on tap/click */}
                        {selectedMsgActions === msg.id && !msg.deleted && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1 rounded-xl bg-white dark:bg-[#101A2D] border border-slate-200 dark:border-white/15 p-1.5 shadow-lg">
                            {QUICK_EMOJIS.slice(0, 5).map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => {
                                  void toggleMessageReaction(activeConv.id, msg, em, currentUser.uid).catch(() =>
                                    setComposerError('Unable to update reaction.')
                                  );
                                  setSelectedMsgActions(null);
                                }}
                                className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-sm"
                              >
                                {em}
                              </button>
                            ))}
                            <button
                              type="button"
                              aria-label="Reply"
                              onClick={() => {
                                setReplyTo({
                                  id: msg.id,
                                  senderName: msg.senderName || 'User',
                                  text: msg.text.slice(0, 80),
                                });
                                setSelectedMsgActions(null);
                              }}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-[#F5F6FC]"
                            >
                              <Reply className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Forward"
                              onClick={() => {
                                setForwardingMsg(msg);
                                setSelectedMsgActions(null);
                              }}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-[#F5F6FC]"
                            >
                              <Forward className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Star"
                              onClick={() => {
                                void toggleMessageStar(activeConv.id, msg, currentUser.uid).catch(() =>
                                  setComposerError('Unable to star message.')
                                );
                                setSelectedMsgActions(null);
                              }}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-[#F5F6FC]"
                            >
                              <Star className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Pin"
                              onClick={() => {
                                void setPinnedMessage(activeConv.id, msg.id).catch(() =>
                                  setComposerError('Unable to pin message.')
                                );
                                setSelectedMsgActions(null);
                              }}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-[#F5F6FC]"
                            >
                              <Pin className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Copy"
                              onClick={() => {
                                void navigator.clipboard?.writeText(msg.text);
                                setSelectedMsgActions(null);
                              }}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-slate-600 dark:text-[#F5F6FC]"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {isMe && msg.type === 'text' && (
                              <button
                                type="button"
                                aria-label="Edit"
                                onClick={() => {
                                  setEditingMsg(msg);
                                  setComposerText(msg.text);
                                  setSelectedMsgActions(null);
                                }}
                                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-[#3478FF]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isMe && (
                              <button
                                type="button"
                                aria-label="Delete"
                                onClick={() => {
                                  void softDeleteChatMessage(activeConv.id, msg.id).catch(() =>
                                    setComposerError('Unable to delete message.')
                                  );
                                  setSelectedMsgActions(null);
                                }}
                                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 text-[#E83F59]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={feedEndRef} />
            </div>

            {/* Composer Area */}
            <footer className="border-t border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#101A2D]/95 p-3 pb-safe shrink-0 space-y-2 relative">
              {composerError && (
                <div className="rounded-xl bg-[#E83F59]/12 border border-[#E83F59]/30 px-3 py-2 text-xs text-[#E83F59] flex items-center justify-between gap-2">
                  <span>{composerError}</span>
                  <button type="button" onClick={() => setComposerError('')}>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {(replyTo || editingMsg) && (
                <div className="rounded-xl bg-slate-100 dark:bg-[#080D19] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#3478FF]">
                      {editingMsg ? 'Editing message' : `Replying to ${replyTo?.senderName}`}
                    </span>
                    <div className="text-slate-600 dark:text-[#929BAE] truncate">
                      {editingMsg ? editingMsg.text : replyTo?.text}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null);
                      setEditingMsg(null);
                      if (editingMsg) setComposerText('');
                    }}
                    className="p-1 text-slate-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Emoji / Sticker / GIF Picker Popover */}
              {pickerTab !== 'none' && (
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] p-3 shadow-xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex gap-1">
                      {(['emoji', 'sticker', 'gif'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setPickerTab(t)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${
                            pickerTab === t
                              ? 'novbie-gradient-bg text-[#F5F6FC]'
                              : 'text-slate-600 dark:text-[#929BAE]'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                    <button type="button" onClick={() => setPickerTab('none')} className="p-1 text-slate-500">
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {pickerTab === 'emoji' && (
                    <div className="flex flex-wrap gap-2">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setComposerText((c) => `${c}${em}`)}
                          className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[#101A2D] text-lg hover:scale-110 transition-transform"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}

                  {pickerTab === 'sticker' && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {BUILTIN_STICKERS.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => void handleSendSticker(s)}
                          style={{ backgroundColor: s.accent }}
                          className="rounded-xl py-2.5 px-3 text-xs font-bold text-[#F5F6FC]"
                        >
                          {s.text}
                        </button>
                      ))}
                    </div>
                  )}

                  {pickerTab === 'gif' && (
                    <div className="grid grid-cols-3 gap-2">
                      {BUILTIN_GIFS.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => void handleSendGif(g)}
                          className="rounded-xl border border-[#3478FF]/30 bg-[#3478FF]/10 py-2.5 px-2 text-xs font-semibold text-slate-900 dark:text-[#F5F6FC]"
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Attachment Menu */}
              {attachOpen && (
                <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D19] p-3 shadow-xl">
                  <label className="inline-flex items-center gap-2 rounded-xl bg-[#3478FF]/12 text-[#3478FF] px-3.5 py-2 text-xs font-semibold cursor-pointer">
                    <ImageIcon className="w-4 h-4" />
                    <span>Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleFileUpload(e, 'image')}
                      className="hidden"
                    />
                  </label>
                  <label className="inline-flex items-center gap-2 rounded-xl bg-[#E83F59]/12 text-[#E83F59] px-3.5 py-2 text-xs font-semibold cursor-pointer">
                    <Video className="w-4 h-4" />
                    <span>Video</span>
                    <input
                      type="file"
                      accept="video/*"
                      onChange={(e) => void handleFileUpload(e, 'video')}
                      className="hidden"
                    />
                  </label>
                  <label className="inline-flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-[#F5F6FC] px-3.5 py-2 text-xs font-semibold cursor-pointer">
                    <FileText className="w-4 h-4" />
                    <span>Document</span>
                    <input
                      type="file"
                      onChange={(e) => void handleFileUpload(e, 'document')}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              <form onSubmit={handleSendText} className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Open emoji, sticker, and GIF picker"
                  onClick={() => setPickerTab((p) => (p === 'none' ? 'emoji' : 'none'))}
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:text-[#3478FF] hover:bg-slate-100 dark:hover:bg-white/10 shrink-0"
                >
                  <Smile className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Attach photo, video, or document"
                  onClick={() => setAttachOpen((v) => !v)}
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:text-[#E83F59] hover:bg-slate-100 dark:hover:bg-white/10 shrink-0"
                >
                  <Paperclip className="w-5 h-5" />
                </button>

                <textarea
                  rows={1}
                  value={composerText}
                  onChange={(e) => handleTypingChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendText();
                    }
                  }}
                  placeholder={uploading ? 'Uploading...' : 'Message on NOVBIE...'}
                  disabled={uploading || recording}
                  aria-label="Message input"
                  className="flex-1 min-w-0 max-h-28 resize-none rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#080D19] px-3.5 py-2.5 text-sm leading-snug text-slate-900 dark:text-[#F5F6FC] focus:outline-none focus:ring-2 focus:ring-[#3478FF] min-h-[44px]"
                />

                {composerText.trim().length > 0 ? (
                  <button
                    type="submit"
                    aria-label="Send message"
                    className="w-11 h-11 rounded-xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC] shadow-md shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : recording ? (
                  <button
                    type="button"
                    aria-label="Stop and send voice note"
                    onClick={stopVoiceRecording}
                    className="inline-flex items-center gap-1.5 px-3 h-11 rounded-xl bg-[#E83F59] text-[#F5F6FC] text-xs font-semibold shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span className="tabular-nums">{recSeconds}s</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label="Record voice note"
                    onClick={() => void startVoiceRecording()}
                    className="w-11 h-11 rounded-xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC] shadow-md shrink-0"
                  >
                    <Mic className="w-4 h-4" />
                  </button>
                )}
              </form>
            </footer>
          </>
        )}
      </section>

      {createGroupOpen && (
        <CreateGroupModal
          currentUser={currentUser}
          friends={friends}
          onClose={() => setCreateGroupOpen(false)}
          onCreated={(convId) => {
            setCreateGroupOpen(false);
            onSelectConversation(convId);
          }}
        />
      )}

      {groupSettingsOpen && activeConv && activeConv.type === 'group' && (
        <GroupSettingsModal
          conversation={activeConv}
          currentUser={currentUser}
          friends={friends}
          profiles={profiles}
          onClose={() => setGroupSettingsOpen(false)}
          onLeftGroup={() => {
            setGroupSettingsOpen(false);
            onSelectConversation(null);
          }}
        />
      )}

      {forwardingMsg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#101A2D] border border-slate-200 dark:border-white/10 p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F5F6FC]">Forward Message</h3>
              <button type="button" onClick={() => setForwardingMsg(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-1.5">
              {conversations.map((c) => {
                const m = getConversationMeta(c);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void handleForwardTo(c)}
                    className="w-full flex items-center gap-3 rounded-xl border border-slate-200 dark:border-white/10 p-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/5"
                  >
                    <Avatar name={m.title} photoURL={m.photo} size="xs" />
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                      {m.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
