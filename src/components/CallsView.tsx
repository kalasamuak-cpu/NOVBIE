import React from 'react';
import { Phone, PhoneIncoming, PhoneOutgoing, Video } from 'lucide-react';
import { formatCallDuration, formatRelativeDate } from '../logic/timestamp';
import type { CallSession, FriendLink, UserProfile } from '../types/novbie';
import { Avatar } from './Avatar';

interface CallsViewProps {
  currentUser: UserProfile;
  calls: CallSession[];
  friends: FriendLink[];
  onStartCall: (friendUid: string, kind: 'voice' | 'video') => void;
}

export const CallsView: React.FC<CallsViewProps> = ({
  currentUser,
  calls,
  friends,
  onStartCall,
}) => {
  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-[#F5F6FC]">Voice &amp; Video Calls</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#929BAE]">
            Real-time WebRTC calls between friends. Configure a TURN server (`VITE_TURN_URL`) for strict mobile carrier NATs.
          </p>
        </div>

        {friends.length > 0 && (
          <div className="rounded-2xl novbie-glass p-4 space-y-3">
            <h2 className="text-xs font-semibold text-slate-700 dark:text-[#F5F6FC]">Quick Call a Friend</h2>
            <div className="flex flex-wrap gap-2">
              {friends.map((f) => (
                <div
                  key={f.friendUid}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-[#080D19]/70 px-3 py-2"
                >
                  <Avatar name={f.displayName} photoURL={f.photoURL} size="xs" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-[#F5F6FC]">
                    {f.displayName}
                  </span>
                  <button
                    type="button"
                    aria-label={`Voice call ${f.displayName}`}
                    onClick={() => onStartCall(f.friendUid, 'voice')}
                    className="w-8 h-8 rounded-lg bg-[#3478FF]/15 text-[#3478FF] flex items-center justify-center"
                  >
                    <Phone className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Video call ${f.displayName}`}
                    onClick={() => onStartCall(f.friendUid, 'video')}
                    className="w-8 h-8 rounded-lg bg-[#E83F59]/15 text-[#E83F59] flex items-center justify-center"
                  >
                    <Video className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {calls.length === 0 ? (
          <div className="rounded-3xl novbie-glass p-10 text-center">
            <div className="mx-auto w-14 h-14 rounded-2xl novbie-gradient-bg flex items-center justify-center text-[#F5F6FC]">
              <Phone className="w-6 h-6" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-[#F5F6FC]">No call history yet.</h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-[#929BAE]">
              Your voice and video call records will appear here once you call a friend.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-2xl novbie-glass overflow-hidden">
            {calls.map((c) => {
              const outgoing = c.callerId === currentUser.uid;
              const peerName = outgoing ? c.calleeName || 'NOVBIE User' : c.callerName || 'NOVBIE User';
              const peerPhoto = outgoing ? c.calleePhoto : c.callerPhoto;
              const peerUid = outgoing ? c.calleeId : c.callerId;
              const durText = formatCallDuration(c.durationSec);
              const timeText = formatRelativeDate(c.createdAt);
              return (
                <div key={c.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={peerName} photoURL={peerPhoto} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-[#F5F6FC] truncate">
                        {peerName}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#929BAE]">
                        {outgoing ? (
                          <PhoneOutgoing className="w-3.5 h-3.5 text-[#3478FF]" />
                        ) : (
                          <PhoneIncoming className="w-3.5 h-3.5 text-[#E83F59]" />
                        )}
                        <span className="capitalize">{c.kind}</span>
                        <span>·</span>
                        <span className="capitalize">{c.status}</span>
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
                    onClick={() => onStartCall(peerUid, c.kind)}
                    className="w-10 h-10 rounded-xl novbie-gradient-bg text-[#F5F6FC] flex items-center justify-center shrink-0"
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
