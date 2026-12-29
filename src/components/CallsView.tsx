import React from 'react';
import { Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react';
import { formatCallDuration, formatRelativeDate, isPresenceOnline } from '../logic/timestamp';
import type { CallSession, FriendLink, UserProfile } from '../types/novbie';
import { Avatar } from './Avatar';

interface CallsViewProps {
  currentUser: UserProfile;
  calls: CallSession[];
  friends: FriendLink[];
  profiles?: Record<string, UserProfile>;
  onStartCall: (friendUid: string, kind: 'voice' | 'video') => void;
}

export const CallsView: React.FC<CallsViewProps> = ({
  currentUser,
  calls,
  friends,
  profiles = {},
  onStartCall,
}) => {
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-[#F5F6FC]">Voice &amp; Video Calls</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#929BAE]">
            Real-time WebRTC calls between friends. Configure a TURN server for strict mobile carrier NATs.
          </p>
        </div>

        {friends.length > 0 && (
          <div className="rounded-2xl novbie-glass p-4 sm:p-5 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#929BAE]">
              Quick Call a Friend
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {friends.map((f) => {
                const live = profiles[f.friendUid];
                const name = live?.displayName || f.displayName;
                const online = isPresenceOnline(live);
                return (
                  <div
                    key={f.friendUid}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white/75 dark:bg-[#080D19]/70 px-3 py-2.5 hover:border-[#3478FF]/40 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={name} photoURL={live?.photoURL || f.photoURL} size="sm" online={online} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                          {name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#929BAE] truncate">
                          {online ? 'Online' : `@${live?.username || f.username}`}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Voice call ${name}`}
                        title={`Voice call ${name}`}
                        onClick={() => onStartCall(f.friendUid, 'voice')}
                        className="w-9 h-9 rounded-lg bg-[#3478FF]/15 text-[#3478FF] hover:bg-[#3478FF]/25 flex items-center justify-center transition-colors"
                      >
                        <Phone className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Video call ${name}`}
                        title={`Video call ${name}`}
                        onClick={() => onStartCall(f.friendUid, 'video')}
                        className="w-9 h-9 rounded-lg bg-[#E83F59]/15 text-[#E83F59] hover:bg-[#E83F59]/25 flex items-center justify-center transition-colors"
                      >
                        <Video className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {calls.length === 0 ? (
          <div className="rounded-3xl novbie-glass p-10 text-center space-y-3">
            <div className="mx-auto w-14 h-14 rounded-2xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC] shadow-lg">
              <Phone className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-[#F5F6FC]">No call history yet.</h2>
            <p className="text-sm text-slate-600 dark:text-[#929BAE] max-w-sm mx-auto">
              Your voice and video call records will appear here once you call a friend.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl novbie-glass overflow-hidden">
            {calls.map((c) => {
              const outgoing = c.callerId === currentUser.uid;
              const isMissed = c.status === 'missed' || c.status === 'declined';
              const peerName = outgoing ? c.calleeName || 'NOVBIE User' : c.callerName || 'NOVBIE User';
              const peerPhoto = outgoing ? c.calleePhoto : c.callerPhoto;
              const peerUid = outgoing ? c.calleeId : c.callerId;
              const durText = formatCallDuration(c.durationSec);
              const timeText = formatRelativeDate(c.createdAt);
              return (
                <div
                  key={c.id}
                  className="p-4 flex items-center justify-between gap-3 hover:bg-slate-100/60 dark:hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={peerName} photoURL={peerPhoto} size="md" />
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-semibold truncate ${
                          isMissed && !outgoing
                            ? 'text-[#E83F59] dark:text-[#FF7185]'
                            : 'text-slate-900 dark:text-[#F5F6FC]'
                        }`}
                      >
                        {peerName}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#929BAE]">
                        {isMissed ? (
                          <PhoneMissed className="w-3.5 h-3.5 text-[#E83F59]" />
                        ) : outgoing ? (
                          <PhoneOutgoing className="w-3.5 h-3.5 text-[#3478FF]" />
                        ) : (
                          <PhoneIncoming className="w-3.5 h-3.5 text-sky-400" />
                        )}
                        <span className="capitalize">{c.kind}</span>
                        <span>·</span>
                        <span className={`capitalize ${isMissed ? 'text-[#E83F59] font-medium' : ''}`}>
                          {c.status}
                        </span>
                        {durText ? <span>· {durText}</span> : null}
                        {timeText ? (
                          <>
                            <span>·</span>
                            <span>{timeText}</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Call ${peerName} again`}
                    title={`Call ${peerName} again`}
                    onClick={() => onStartCall(peerUid, c.kind)}
                    className="w-10 h-10 rounded-xl novbie-gradient-bg text-[#F5F6FC] flex items-center justify-center shrink-0 shadow-sm hover:opacity-95 transition-opacity"
                  >
                    {c.kind === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
