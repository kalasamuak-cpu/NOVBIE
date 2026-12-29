import React, { useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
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
import type { CallSession, UserProfile } from '../types/novbie';
import { Avatar } from './Avatar';

interface WebRTCCallModalProps {
  call: CallSession;
  currentUser: UserProfile;
  onClose: () => void;
}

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

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const initializedRef = useRef(false);

  const hasTurnConfigured = Boolean(import.meta.env.VITE_TURN_URL);

  useEffect(() => {
    const callRef = doc(db, 'calls', call.id);
    const unsub = onSnapshot(
      callRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as CallSession;
        setLiveCall(data);
        if (data.status === 'ended' || data.status === 'declined' || data.status === 'missed') {
          cleanupMedia();
          onClose();
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `calls/${call.id}`)
    );
    return () => {
      unsub();
    };
  }, [call.id, onClose]);

  useEffect(() => {
    if (liveCall.status !== 'active') return;
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [liveCall.status]);

  const cleanupMedia = () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
  };

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, []);

  const setupPeerConnection = async () => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.kind === 'video' ? { facingMode } : false,
      });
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

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((track) => {
          remoteStream.addTrack(track);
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
          });
        }
      };

      if (isCaller) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await updateDoc(callDoc, {
          offer: { type: offer.type, sdp: offer.sdp || '' },
          updatedAt: serverTimestamp(),
        });
      } else if (liveCall.offer?.sdp) {
        await pc.setRemoteDescription(
          new RTCSessionDescription({ type: liveCall.offer.type as RTCSdpType, sdp: liveCall.offer.sdp })
        );
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await updateDoc(callDoc, {
          answer: { type: answer.type, sdp: answer.sdp || '' },
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      }

      onSnapshot(
        remoteCandCol,
        (snap) => {
          snap.docChanges().forEach((change) => {
            if (change.type === 'added') {
              const data = change.doc.data();
              if (data?.candidate) {
                void pc.addIceCandidate(
                  new RTCIceCandidate({
                    candidate: data.candidate,
                    sdpMid: data.sdpMid,
                    sdpMLineIndex: data.sdpMLineIndex,
                  })
                );
              }
            }
          });
        },
        () => {}
      );
    } catch (err) {
      setRtcError(
        err instanceof Error ? err.message : 'Camera or microphone permission is required.'
      );
    }
  };

  // Caller sets remote answer when callee responds
  useEffect(() => {
    const pc = pcRef.current;
    if (isCaller && pc && liveCall.answer?.sdp && !pc.currentRemoteDescription) {
      void pc.setRemoteDescription(
        new RTCSessionDescription({
          type: liveCall.answer.type as RTCSdpType,
          sdp: liveCall.answer.sdp,
        })
      );
    }
  }, [isCaller, liveCall.answer]);

  // Auto-init outgoing call media
  useEffect(() => {
    if (isCaller) {
      void setupPeerConnection();
    }
  }, [isCaller]);

  const handleAcceptIncoming = async () => {
    await setupPeerConnection();
  };

  const handleDeclineOrEnd = async () => {
    try {
      const nextStatus = !isCaller && liveCall.status === 'ringing' ? 'declined' : 'ended';
      await updateDoc(doc(db, 'calls', call.id), {
        status: nextStatus,
        durationSec: elapsedSec,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore if already ended
    } finally {
      cleanupMedia();
      onClose();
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
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    if (call.kind !== 'video') return;
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode },
      });
      const newTrack = newStream.getVideoTracks()[0];
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && newTrack) {
        await sender.replaceTrack(newTrack);
        localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
        if (localVideoRef.current) localVideoRef.current.srcObject = newStream;
      }
    } catch {
      // single camera device
    }
  };

  const formatTimer = (sec: number) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#080D19]/95 backdrop-blur-xl flex flex-col justify-between p-6 pt-safe pb-safe text-[#F5F6FC]"
      role="dialog"
      aria-modal="true"
      aria-label={`${call.kind} call with ${peerName}`}
    >
      <div className="flex items-center justify-between text-xs text-[#929BAE]">
        <span className="capitalize">{call.kind} Call · WebRTC</span>
        <span className="tabular-nums">
          {liveCall.status === 'active' ? formatTimer(elapsedSec) : liveCall.status}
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
            <Avatar name={peerName} photoURL={peerPhoto} size="xl" />
            <h2 className="text-2xl font-bold">{peerName}</h2>
            <p className="text-sm text-[#929BAE]">
              {liveCall.status === 'active'
                ? formatTimer(elapsedSec)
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
          <div className="mt-3 rounded-xl bg-[#E83F59]/20 border border-[#E83F59]/40 px-4 py-2 text-xs text-[#FF7185]">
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
              onClick={() => void handleAcceptIncoming()}
              className="w-14 h-14 rounded-full bg-[#3478FF] flex items-center justify-center shadow-lg"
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
