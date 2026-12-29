import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  Mic,
  MicOff,
  PhoneIncoming,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatCallDuration, normalizeCallSession } from '../logic/timestamp';
import { createMissedCallNotification } from '../services/novbieData';
import type { CallSession, UserProfile } from '../types/novbie';
import { Avatar } from './Avatar';

interface WebRTCCallModalProps {
  call: CallSession;
  currentUser: UserProfile;
  onClose: () => void;
}

const RING_TIMEOUT_MS = 45_000;

function getIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined;
  const turnUser = import.meta.env.VITE_TURN_USERNAME as string | undefined;
  const turnCred = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: turnUser || undefined,
      credential: turnCred || undefined,
    });
  }
  return servers;
}

function formatMediaError(err: unknown): string {
  const name = (err as { name?: string })?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera or microphone permission was denied. Allow access in your browser settings and try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone or camera was found on this device.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your camera or microphone is currently in use by another app.';
  }
  return err instanceof Error ? err.message : 'Unable to initialize WebRTC media.';
}

export const WebRTCCallModal: React.FC<WebRTCCallModalProps> = ({
  call,
  currentUser,
  onClose,
}) => {
  const isCaller = call.callerId === currentUser.uid;
  const peerName = isCaller ? call.calleeName || 'NOVBIE User' : call.callerName || 'NOVBIE User';
  const peerPhoto = isCaller ? call.calleePhoto : call.callerPhoto;

  const [liveCall, setLiveCall] = useState<CallSession>(call);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(call.kind === 'voice');
  const [speakerOn, setSpeakerOn] = useState(true);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [rtcError, setRtcError] = useState('');
  const [connecting, setConnecting] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const remoteCandUnsubRef = useRef<Unsubscribe | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const latestCallRef = useRef<CallSession>(call);
  const initializedRef = useRef(false);
  const closedRef = useRef(false);
  const elapsedRef = useRef(0);
  const ringTimerRef = useRef<number | null>(null);

  const hasTurnConfigured = Boolean(import.meta.env.VITE_TURN_URL);

  useEffect(() => {
    elapsedRef.current = elapsedSec;
  }, [elapsedSec]);

  const cleanupMedia = useCallback(() => {
    if (ringTimerRef.current) {
      window.clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (remoteCandUnsubRef.current) {
      remoteCandUnsubRef.current();
      remoteCandUnsubRef.current = null;
    }
    localStreamRef.current?.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore track stop error
      }
    });
    localStreamRef.current = null;
    remoteStreamRef.current?.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });
    remoteStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.close();
      } catch {
        // ignore close error
      }
      pcRef.current = null;
    }
    pendingIceRef.current = [];
  }, []);

  const safeClose = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    cleanupMedia();
    onClose();
  }, [cleanupMedia, onClose]);

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    if (!pc.currentRemoteDescription) return;
    const queued = pendingIceRef.current.splice(0, pendingIceRef.current.length);
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // ignore duplicate/stale ICE candidate
      }
    }
  }, []);

  // Subscribe to call session document
  useEffect(() => {
    const callRef = doc(db, 'calls', call.id);
    const unsub = onSnapshot(
      callRef,
      (snap) => {
        if (!snap.exists()) {
          safeClose();
          return;
        }
        const normalized = normalizeCallSession(snap.id, snap.data());
        if (!normalized) return;
        latestCallRef.current = normalized;
        setLiveCall(normalized);
        if (
          normalized.status === 'ended' ||
          normalized.status === 'declined' ||
          normalized.status === 'missed'
        ) {
          safeClose();
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `calls/${call.id}`);
      }
    );
    return () => {
      unsub();
    };
  }, [call.id, safeClose]);

  // Active call duration timer
  useEffect(() => {
    if (liveCall.status !== 'active') return;
    if (ringTimerRef.current) {
      window.clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [liveCall.status]);

  // Outgoing unanswered ringing timeout -> mark missed + create notification
  useEffect(() => {
    if (!isCaller || liveCall.status !== 'ringing') return;
    ringTimerRef.current = window.setTimeout(() => {
      if (latestCallRef.current.status !== 'ringing') return;
      void (async () => {
        try {
          await updateDoc(doc(db, 'calls', call.id), {
            status: 'missed',
            durationSec: 0,
            updatedAt: serverTimestamp(),
          });
          await createMissedCallNotification(latestCallRef.current, currentUser);
        } catch {
          // ignore if call already changed
        } finally {
          safeClose();
        }
      })();
    }, RING_TIMEOUT_MS);

    return () => {
      if (ringTimerRef.current) {
        window.clearTimeout(ringTimerRef.current);
        ringTimerRef.current = null;
      }
    };
  }, [isCaller, call.id, currentUser, liveCall.status, safeClose]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, [cleanupMedia]);

  const setupPeerConnection = useCallback(async () => {
    if (initializedRef.current || closedRef.current) return;
    initializedRef.current = true;
    setConnecting(true);
    setRtcError('');

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This browser does not support WebRTC microphone/camera access.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.kind === 'video' ? { facingMode } : false,
      });
      if (closedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
      }

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        const tracks = event.streams[0]?.getTracks() || (event.track ? [event.track] : []);
        tracks.forEach((track) => {
          if (!remoteStream.getTracks().some((existing) => existing.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
      };

      const callDoc = doc(db, 'calls', call.id);
      const localCandCol = collection(
        db,
        'calls',
        call.id,
        isCaller ? 'callerCandidates' : 'calleeCandidates'
      );
      const remoteCandCol = collection(
        db,
        'calls',
        call.id,
        isCaller ? 'calleeCandidates' : 'callerCandidates'
      );

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void addDoc(localCandCol, {
            candidate: event.candidate.candidate,
            sdpMid: event.candidate.sdpMid || '',
            sdpMLineIndex: event.candidate.sdpMLineIndex ?? 0,
            createdAt: serverTimestamp(),
          }).catch(() => {
            // ignore candidate write after hangup
          });
        }
      };

      // Subscribe to remote ICE candidates with proper unsubscribe tracking
      remoteCandUnsubRef.current = onSnapshot(
        remoteCandCol,
        (snap) => {
          snap.docChanges().forEach((change) => {
            if (change.type !== 'added') return;
            const data = change.doc.data();
            if (!data?.candidate) return;
            const candInit: RTCIceCandidateInit = {
              candidate: data.candidate,
              sdpMid: typeof data.sdpMid === 'string' ? data.sdpMid : '',
              sdpMLineIndex: typeof data.sdpMLineIndex === 'number' ? data.sdpMLineIndex : 0,
            };
            if (pc.currentRemoteDescription) {
              void pc.addIceCandidate(new RTCIceCandidate(candInit)).catch(() => {});
            } else {
              pendingIceRef.current.push(candInit);
            }
          });
        },
        () => {
          // ignore if call closed
        }
      );

      if (isCaller) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await updateDoc(callDoc, {
          offer: { type: offer.type, sdp: offer.sdp || '' },
          updatedAt: serverTimestamp(),
        });
      } else {
        const latestOffer = latestCallRef.current.offer;
        if (!latestOffer?.sdp) {
          throw new Error('Waiting for caller signaling offer. Please try accepting again.');
        }
        await pc.setRemoteDescription(
          new RTCSessionDescription({
            type: latestOffer.type as RTCSdpType,
            sdp: latestOffer.sdp,
          })
        );
        await flushPendingIce(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await updateDoc(callDoc, {
          answer: { type: answer.type, sdp: answer.sdp || '' },
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      initializedRef.current = false;
      setRtcError(formatMediaError(err));
    } finally {
      setConnecting(false);
    }
  }, [call.id, call.kind, facingMode, flushPendingIce, isCaller]);

  // Caller sets remote answer when callee responds & flushes queued ICE candidates
  useEffect(() => {
    const pc = pcRef.current;
    if (isCaller && pc && liveCall.answer?.sdp && !pc.currentRemoteDescription) {
      void (async () => {
        try {
          await pc.setRemoteDescription(
            new RTCSessionDescription({
              type: liveCall.answer!.type as RTCSdpType,
              sdp: liveCall.answer!.sdp,
            })
          );
          await flushPendingIce(pc);
        } catch {
          // ignore race if connection closed
        }
      })();
    }
  }, [isCaller, liveCall.answer, flushPendingIce]);

  // Auto-init outgoing call media
  useEffect(() => {
    if (isCaller) {
      void setupPeerConnection();
    }
  }, [isCaller, setupPeerConnection]);

  const handleAcceptIncoming = async () => {
    await setupPeerConnection();
  };

  const handleDeclineOrEnd = async () => {
    const prevStatus = latestCallRef.current.status;
    const nextStatus =
      !isCaller && prevStatus === 'ringing'
        ? 'declined'
        : isCaller && prevStatus === 'ringing'
        ? 'missed'
        : 'ended';
    try {
      await updateDoc(doc(db, 'calls', call.id), {
        status: nextStatus,
        durationSec: elapsedRef.current,
        updatedAt: serverTimestamp(),
      });
      if (nextStatus === 'missed') {
        await createMissedCallNotification(latestCallRef.current, currentUser);
      }
    } catch {
      // ignore if already ended
    } finally {
      safeClose();
    }
  };

  const toggleMic = () => {
    const next = !micMuted;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMicMuted(next);
  };

  const toggleCamera = () => {
    const next = !camOff;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCamOff(next);
  };

  const switchCamera = async () => {
    if (call.kind !== 'video') return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode },
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) return;
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
      const oldStream = localStreamRef.current;
      if (oldStream) {
        oldStream.getVideoTracks().forEach((t) => {
          t.stop();
          oldStream.removeTrack(t);
        });
        oldStream.addTrack(newTrack);
        if (localVideoRef.current) localVideoRef.current.srcObject = oldStream;
      } else {
        localStreamRef.current = newStream;
        if (localVideoRef.current) localVideoRef.current.srcObject = newStream;
      }
    } catch {
      setRtcError('Could not switch camera on this device.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#080D19]/95 backdrop-blur-xl flex flex-col justify-between p-6 pt-safe pb-safe text-[#F5F6FC]"
      role="dialog"
      aria-modal="true"
      aria-label={`${call.kind} call with ${peerName}`}
    >
      {/* Hidden audio element ensures voice call playback works cleanly on mobile browsers */}
      {call.kind === 'voice' && (
        <audio ref={remoteAudioRef} autoPlay playsInline muted={!speakerOn} />
      )}

      <div className="flex items-center justify-between text-xs text-[#929BAE]">
        <span className="capitalize">{call.kind} Call · WebRTC</span>
        <span className="tabular-nums">
          {liveCall.status === 'active'
            ? formatCallDuration(elapsedSec) || '0:00'
            : connecting
            ? 'connecting...'
            : liveCall.status}
        </span>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center relative my-4">
        {call.kind === 'video' ? (
          <div className="relative w-full max-w-2xl aspect-video rounded-3xl overflow-hidden bg-[#101A2D] border border-white/10">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              muted={!speakerOn}
              className="w-full h-full object-cover"
            />
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="w-28 sm:w-36 aspect-[3/4] object-cover rounded-2xl border border-white/20 absolute bottom-3 right-3 bg-[#080D19]"
            />
          </div>
        ) : (
          <div className="text-center space-y-4">
            <div className="relative inline-flex items-center justify-center">
              {liveCall.status === 'ringing' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 -m-3 rounded-full border-2 border-[#3478FF]/50 animate-ping"
                />
              )}
              <Avatar name={peerName} photoURL={peerPhoto} size="xl" />
            </div>
            <h2 className="text-2xl font-bold">{peerName}</h2>
            <p className="text-sm text-[#929BAE]">
              {liveCall.status === 'active'
                ? formatCallDuration(elapsedSec) || '0:00'
                : isCaller
                ? 'Calling...'
                : 'Incoming voice call'}
            </p>
          </div>
        )}

        {!hasTurnConfigured && (
          <p className="mt-4 max-w-md text-center text-[11px] text-[#929BAE]">
            Using STUN signaling. Calls across strict cellular/symmetric NATs require configuring a TURN relay (`VITE_TURN_URL`).
          </p>
        )}

        {rtcError && (
          <div className="mt-3 max-w-md text-center rounded-xl bg-[#E83F59]/20 border border-[#E83F59]/40 px-4 py-2 text-xs text-[#FF7185]">
            {rtcError}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center gap-4 pb-2">
        {!isCaller && liveCall.status === 'ringing' ? (
          <>
            <button
              type="button"
              onClick={() => void handleDeclineOrEnd()}
              className="w-14 h-14 rounded-full bg-[#E83F59] flex items-center justify-center shadow-lg"
              aria-label="Decline call"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleAcceptIncoming()}
              className="w-14 h-14 rounded-full bg-[#3478FF] flex items-center justify-center shadow-lg disabled:opacity-60"
              aria-label="Accept call"
            >
              <PhoneIncoming className="w-6 h-6" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMic}
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`w-12 h-12 rounded-full flex items-center justify-center ${
                micMuted ? 'bg-[#E83F59]' : 'bg-white/10'
              }`}
            >
              {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => setSpeakerOn((s) => !s)}
              aria-label="Toggle speaker"
              className={`w-12 h-12 rounded-full flex items-center justify-center ${
                speakerOn ? 'bg-[#3478FF]' : 'bg-white/10'
              }`}
            >
              <Volume2 className="w-5 h-5" />
            </button>
            {call.kind === 'video' && (
              <>
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
                  className={`w-12 h-12 rounded-full flex items-center justify-center ${
                    camOff ? 'bg-[#E83F59]' : 'bg-white/10'
                  }`}
                >
                  {camOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void switchCamera()}
                  aria-label="Switch camera"
                  className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center"
                >
                  <RefreshCw className="w-5 h-5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void handleDeclineOrEnd()}
              aria-label="End call"
              className="w-14 h-14 rounded-full bg-[#E83F59] flex items-center justify-center shadow-lg"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
