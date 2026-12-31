import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Modal,
  SafeAreaView,
  ActivityIndicator,
} from 'react-native';
import {
  PhoneOff,
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  SwitchCamera,
  Heart,
  ChevronDown,
  Phone,
} from 'lucide-react-native';
import {
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  getDoc,
  arrayUnion,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTheme } from '../context/ThemeContext';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { getRTC } from '../lib/webrtc';
import { sendIncomingCallPush } from '../lib/notifications';

export interface ActiveCallInfo {
  callType: 'Voice' | 'Video';
  callerId: string;
  callerName: string;
  callId: string;
}

interface CallOverlayProps {
  coupleId: string;
  userId: string;
  isOpen: boolean;
  onClose: () => void;
  callType: 'Voice' | 'Video';
  isIncoming?: boolean;
  callerName?: string;
}

type Phase = 'incoming' | 'ringing' | 'connecting' | 'connected' | 'unavailable';

const RING_URI = 'https://assets.mixkit.co/active_storage/sfx/1359/1359-preview.mp3';

// Free public STUN servers for WebRTC. Calls go directly between the two
// phones; Firestore is used only to swap the call offers and network addresses.
const RTC_CONFIG = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ],
};

const fmtTime = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

export default function CallOverlay({
  coupleId,
  userId,
  isOpen,
  onClose,
  callType,
  isIncoming = false,
  callerName = '',
}: CallOverlayProps) {
  const { colors } = useTheme();

  const [phase, setPhaseState] = useState<Phase>(isIncoming ? 'incoming' : 'ringing');
  const [errorText, setErrorText] = useState('');
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(callType === 'Voice');
  const [isMinimized, setIsMinimized] = useState(false);
  const [localStream, setLocalStream] = useState<any>(null);
  const [remoteStream, setRemoteStream] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [myName, setMyName] = useState('Your Mpenzi');

  const callDocRef = doc(db, 'couples', coupleId, 'activeCall', 'session');

  const phaseRef = useRef<Phase>(phase);
  const isOpenRef = useRef(isOpen);
  const onCloseRef = useRef(onClose);
  const pcRef = useRef<any>(null);
  const localRef = useRef<any>(null);
  const callIdRef = useRef('');
  const unsubRef = useRef<(() => void) | null>(null);
  const callDataRef = useRef<any>(null);
  const isCallerRef = useRef(!isIncoming);
  const endingRef = useRef(false);
  const pendingCandidatesRef = useRef<any[]>([]);
  const seenCandidatesRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const soundRef = useRef<AudioPlayer | null>(null);

  isOpenRef.current = isOpen;
  onCloseRef.current = onClose;

  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };

  const stopRingtone = () => {
    const s = soundRef.current;
    soundRef.current = null;
    if (s) {
      try {
        s.pause();
        s.remove();
      } catch {}
    }
  };

  const startTimer = () => {
    if (timerRef.current) return;
    const start = Date.now();
    setDuration(0);
    timerRef.current = setInterval(() => {
      setDuration(Math.floor((Date.now() - start) / 1000));
    }, 1000);
  };

  const cleanup = () => {
    if (unsubRef.current) {
      unsubRef.current();
      unsubRef.current = null;
    }
    const pc = pcRef.current;
    pcRef.current = null;
    if (pc) {
      try {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
      } catch {}
    }
    const ls = localRef.current;
    localRef.current = null;
    if (ls) {
      try {
        ls.getTracks().forEach((t: any) => t.stop());
        ls.release?.();
      } catch {}
    }
    setLocalStream(null);
    setRemoteStream(null);
    stopRingtone();
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    pendingCandidatesRef.current = [];
    seenCandidatesRef.current = new Set();
  };

  const finishCall = async (notifyPartner: boolean) => {
    if (endingRef.current) return;
    endingRef.current = true;
    if (notifyPartner) {
      try {
        await updateDoc(callDocRef, {
          status: 'ended',
          updatedAt: new Date().toISOString(),
        });
      } catch {}
    }
    cleanup();
    onCloseRef.current();
  };

  // Load own display name to show on the partner's incoming call card.
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    getDoc(doc(db, 'users', userId))
      .then((snap) => {
        if (alive && snap.exists()) {
          const data: any = snap.data();
          if (data.displayName) setMyName(data.displayName);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isOpen, userId]);

  // Ringtone while the call is ringing or waiting to be accepted.
  useEffect(() => {
    if (!isOpen || (phase !== 'ringing' && phase !== 'incoming')) {
      stopRingtone();
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: false,
        });
        const p = createAudioPlayer({ uri: RING_URI });
        p.loop = true;
        p.play();
        if (cancelled) {
          try {
            p.remove();
          } catch {}
        } else {
          soundRef.current = p;
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
      stopRingtone();
    };
  }, [isOpen, phase]);

  const processCandidates = async (list: any[]) => {
    const rtc = getRTC();
    const pc = pcRef.current;
    if (!rtc || !pc || !Array.isArray(list)) return;
    for (const c of list) {
      if (!c) continue;
      const key = JSON.stringify(c);
      if (seenCandidatesRef.current.has(key)) continue;
      seenCandidatesRef.current.add(key);
      if (pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new rtc.RTCIceCandidate(c));
        } catch {}
      } else {
        pendingCandidatesRef.current.push(c);
      }
    }
  };

  const flushPendingCandidates = async () => {
    const rtc = getRTC();
    const pc = pcRef.current;
    if (!rtc || !pc) return;
    while (pendingCandidatesRef.current.length) {
      const c = pendingCandidatesRef.current.shift();
      try {
        await pc.addIceCandidate(new rtc.RTCIceCandidate(c));
      } catch {}
    }
  };

  const handleSignaling = async (data: any) => {
    const rtc = getRTC();
    const pc = pcRef.current;
    if (!rtc || !pc || endingRef.current) return;

    if (data.status === 'ended') {
      finishCall(false);
      return;
    }

    if (isCallerRef.current) {
      if (data.answer && !pc.remoteDescription) {
        try {
          await pc.setRemoteDescription(new rtc.RTCSessionDescription(data.answer));
          await flushPendingCandidates();
          setPhase('connecting');
        } catch (e: any) {
          setErrorText(e?.message || 'Could not connect the call.');
          setPhase('unavailable');
          cleanup();
          return;
        }
      }
      await processCandidates(data.calleeCandidates || []);
    } else {
      await processCandidates(data.callerCandidates || []);
    }
  };

  const listenToCallDoc = () => {
    if (unsubRef.current) return;
    unsubRef.current = onSnapshot(
      callDocRef,
      (snap) => {
        if (!snap.exists()) {
          if (phaseRef.current !== 'incoming' && phaseRef.current !== 'ringing') {
            finishCall(false);
          } else if (isIncoming && phaseRef.current === 'incoming') {
            finishCall(false);
          }
          return;
        }
        const data: any = snap.data();
        const id = callIdRef.current;
        if (id && data.callId && data.callId !== id) return;
        callDataRef.current = data;
        if (data.status === 'ended') {
          finishCall(false);
          return;
        }
        if (pcRef.current) handleSignaling(data);
      },
      () => {}
    );
  };

  const wirePeerConnection = (rtc: any, stream: any) => {
    const pc = new rtc.RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;
    stream.getTracks().forEach((t: any) => pc.addTrack(t, stream));

    pc.ontrack = (e: any) => {
      const remote = e.streams && e.streams[0];
      if (remote) setRemoteStream(remote);
    };

    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') {
        stopRingtone();
        setPhase('connected');
        startTimer();
      } else if (st === 'failed' || st === 'closed') {
        if (!endingRef.current) finishCall(false);
      }
    };

    return pc;
  };

  const startOutgoing = async () => {
    const rtc = getRTC();
    if (!rtc) {
      setErrorText(
        'Real calls need the installed app build. Expo Go cannot use the call engine. Run the app from a dev or release build to make calls.'
      );
      setPhase('unavailable');
      return;
    }
    setPhase('ringing');
    isCallerRef.current = true;
    const callId = `${userId}-${Date.now()}`;
    callIdRef.current = callId;

    try {
      const stream = await rtc.mediaDevices.getUserMedia({
        audio: true,
        video: callType === 'Video',
      });
      if (!isOpenRef.current) {
        stream.getTracks().forEach((t: any) => t.stop());
        return;
      }
      localRef.current = stream;
      setLocalStream(stream);
      const pc = wirePeerConnection(rtc, stream);

      const buffered: any[] = [];
      let docReady = false;
      pc.onicecandidate = (e: any) => {
        if (!e.candidate) return;
        const c = e.candidate.toJSON ? e.candidate.toJSON() : e.candidate;
        if (!docReady) {
          buffered.push(c);
          return;
        }
        updateDoc(callDocRef, { callerCandidates: arrayUnion(c) }).catch(() => {});
      };

      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: callType === 'Video',
      });
      await pc.setLocalDescription(offer);

      await setDoc(callDocRef, {
        callId,
        callerId: userId,
        callerName: myName || 'Your Mpenzi',
        callType,
        status: 'ringing',
        offer: { type: offer.type, sdp: offer.sdp },
        callerCandidates: [],
        calleeCandidates: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      docReady = true;
      if (buffered.length) {
        updateDoc(callDocRef, { callerCandidates: arrayUnion(...buffered) }).catch(() => {});
      }
      listenToCallDoc();
      // Push alert so the partner's phone rings even when the app is closed.
      sendIncomingCallPush({
        coupleId,
        callerId: userId,
        callerName: myName || 'Your Mpenzi',
        callType,
        callId,
      }).catch(() => {});
    } catch (e: any) {
      setErrorText(e?.message || 'Could not start the call. Check microphone and camera permissions.');
      setPhase('unavailable');
      cleanup();
    }
  };

  const acceptIncoming = async () => {
    const data = callDataRef.current;
    const rtc = getRTC();
    if (!data || !data.offer) {
      setErrorText('The call offer was not found. Ask your partner to call again.');
      setPhase('unavailable');
      return;
    }
    if (!rtc) {
      setErrorText(
        'Real calls need the installed app build. Expo Go cannot use the call engine.'
      );
      setPhase('unavailable');
      return;
    }
    setBusy(true);
    stopRingtone();
    setPhase('connecting');
    try {
      const stream = await rtc.mediaDevices.getUserMedia({
        audio: true,
        video: data.callType === 'Video',
      });
      localRef.current = stream;
      setLocalStream(stream);
      const pc = wirePeerConnection(rtc, stream);

      pc.onicecandidate = (e: any) => {
        if (!e.candidate) return;
        const c = e.candidate.toJSON ? e.candidate.toJSON() : e.candidate;
        updateDoc(callDocRef, { calleeCandidates: arrayUnion(c) }).catch(() => {});
      };

      await pc.setRemoteDescription(new rtc.RTCSessionDescription(data.offer));
      await processCandidates(data.callerCandidates || []);
      await flushPendingCandidates();

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await updateDoc(callDocRef, {
        status: 'accepted',
        calleeId: userId,
        calleeName: myName || 'Your Mpenzi',
        answer: { type: answer.type, sdp: answer.sdp },
        updatedAt: new Date().toISOString(),
      });
    } catch (e: any) {
      setErrorText(e?.message || 'Could not answer the call. Check microphone and camera permissions.');
      setPhase('unavailable');
      cleanup();
    } finally {
      setBusy(false);
    }
  };

  // Start or reset the call when the overlay opens.
  useEffect(() => {
    if (!isOpen) {
      endingRef.current = false;
      cleanup();
      return;
    }
    endingRef.current = false;
    setErrorText('');
    setDuration(0);
    setIsMuted(false);
    setIsVideoOff(callType === 'Voice');
    setIsMinimized(false);
    seenCandidatesRef.current = new Set();
    pendingCandidatesRef.current = [];
    callIdRef.current = '';
    callDataRef.current = null;

    if (isIncoming) {
      setPhase('incoming');
      isCallerRef.current = false;
      // Read the current call document, then watch it for cancel/end.
      getDoc(callDocRef)
        .then((snap) => {
          if (snap.exists()) {
            callDataRef.current = snap.data();
            callIdRef.current = snap.data().callId || '';
          }
        })
        .catch(() => {});
      listenToCallDoc();
    } else {
      startOutgoing();
    }

    return () => {
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isIncoming]);

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    const ls = localRef.current;
    if (ls) {
      ls.getAudioTracks().forEach((t: any) => {
        t.enabled = !next;
      });
    }
  };

  const toggleVideo = () => {
    const next = !isVideoOff;
    setIsVideoOff(next);
    const ls = localRef.current;
    if (ls) {
      ls.getVideoTracks().forEach((t: any) => {
        t.enabled = !next;
      });
    }
  };

  const switchCamera = () => {
    const ls = localRef.current;
    const track = ls?.getVideoTracks?.()[0];
    try {
      track?._switchCamera?.();
    } catch {}
  };

  if (!isOpen) return null;

  const rtc = getRTC();
  const RTCView = rtc?.RTCView;
  const showVideo = callType === 'Video' && phase !== 'unavailable';
  const partnerLabel = isIncoming ? callerName || 'Your Mpenzi' : 'My Mpenzi';
  const statusText =
    phase === 'incoming'
      ? 'Incoming call...'
      : phase === 'ringing'
      ? 'Ringing Mpenzi...'
      : phase === 'connecting'
      ? 'Connecting...'
      : phase === 'connected'
      ? `Connected · ${fmtTime(duration)}`
      : 'Call not started';

  return (
    <React.Fragment>
      {isMinimized && phase !== 'unavailable' ? (
        <TouchableOpacity
          style={[
            styles.minimizedBar,
            { backgroundColor: colors.primary, borderColor: colors.border },
          ]}
          onPress={() => setIsMinimized(false)}
        >
          <View style={styles.minimizedInfo}>
            <Phone color="#FFF" size={16} />
            <Text style={styles.minimizedText} numberOfLines={1}>
              {partnerLabel} ({fmtTime(duration)})
            </Text>
          </View>
          <TouchableOpacity style={styles.minimizedEndBtn} onPress={() => finishCall(true)}>
            <PhoneOff color="#FFF" size={16} />
          </TouchableOpacity>
        </TouchableOpacity>
      ) : (
        <Modal visible={isOpen && !isMinimized} animationType="slide">
          <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
            {phase === 'unavailable' ? (
              <View style={styles.unavailableBox}>
                <PhoneOff color="#E53E3E" size={42} />
                <Text style={[styles.partnerName, { color: colors.inputText }]}>
                  Call unavailable
                </Text>
                <Text style={[styles.errorText, { color: colors.subText }]}>{errorText}</Text>
                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  onPress={() => {
                    cleanup();
                    onCloseRef.current();
                  }}
                >
                  <Text style={styles.primaryBtnText}>Close</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={styles.topHeader}>
                  <TouchableOpacity
                    style={[
                      styles.backToTextBtn,
                      { backgroundColor: colors.cardBg, borderColor: colors.border },
                    ]}
                    onPress={() => setIsMinimized(true)}
                  >
                    <ChevronDown color={colors.primary} size={20} />
                    <Text style={[styles.backToText, { color: colors.primary }]}>
                      Back to Text
                    </Text>
                  </TouchableOpacity>

                  <View style={styles.secureTag}>
                    <Heart color={colors.primary} size={14} fill={colors.primary} />
                    <Text style={[styles.secureText, { color: colors.subText }]}>
                      Private Call
                    </Text>
                  </View>
                </View>

                {showVideo && RTCView && remoteStream ? (
                  <View style={styles.videoStage}>
                    <RTCView
                      streamURL={remoteStream.toURL()}
                      style={styles.remoteVideo}
                      objectFit="cover"
                      zOrder={0}
                    />
                    {localStream && !isVideoOff ? (
                      <RTCView
                        streamURL={localStream.toURL()}
                        style={styles.localVideo}
                        objectFit="cover"
                        mirror
                        zOrder={1}
                      />
                    ) : null}
                    <View style={[styles.videoNameBar, { backgroundColor: colors.cardBg }]}>
                      <Text style={[styles.videoName, { color: colors.inputText }]} numberOfLines={1}>
                        {partnerLabel}
                      </Text>
                      <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
                        {statusText}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <View style={styles.profileSection}>
                    <View style={styles.avatarContainer}>
                      <Image
                        source={{
                          uri: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400',
                        }}
                        style={[
                          styles.avatar,
                          { borderColor: colors.primary, shadowColor: colors.primary },
                        ]}
                      />
                    </View>
                    <Text style={[styles.partnerName, { color: colors.inputText }]}>
                      {partnerLabel}
                    </Text>
                    <Text style={[styles.statusText, { color: colors.primary }]}>
                      {statusText}
                    </Text>
                    <Text style={[styles.bioText, { color: colors.subText }]}>
                      {phase === 'incoming'
                        ? 'Your partner wants to talk 💕'
                        : phase === 'connected'
                        ? 'Connected over the internet 💕'
                        : 'Please wait a moment...'}
                    </Text>
                  </View>
                )}

                <View
                  style={[
                    styles.controlsCard,
                    { backgroundColor: colors.cardBg, borderColor: colors.border },
                  ]}
                >
                  {phase === 'incoming' ? (
                    <View style={styles.incomingRow}>
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.declineBtn]}
                        onPress={() => finishCall(true)}
                        disabled={busy}
                      >
                        <PhoneOff color="#FFF" size={26} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.acceptBtn]}
                        onPress={acceptIncoming}
                        disabled={busy}
                      >
                        {busy ? (
                          <ActivityIndicator color="#FFF" />
                        ) : callType === 'Video' ? (
                          <VideoIcon color="#FFF" size={26} />
                        ) : (
                          <Phone color="#FFF" size={26} />
                        )}
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={styles.controlsRow}>
                      <TouchableOpacity
                        style={[
                          styles.controlBtn,
                          { backgroundColor: isMuted ? '#E53E3E' : colors.background },
                        ]}
                        onPress={toggleMute}
                      >
                        {isMuted ? (
                          <MicOff color="#FFF" size={22} />
                        ) : (
                          <Mic color={colors.primary} size={22} />
                        )}
                      </TouchableOpacity>

                      {callType === 'Video' && (
                        <React.Fragment>
                          <TouchableOpacity
                            style={[
                              styles.controlBtn,
                              { backgroundColor: isVideoOff ? '#E53E3E' : colors.background },
                            ]}
                            onPress={toggleVideo}
                          >
                            {isVideoOff ? (
                              <VideoOff color="#FFF" size={22} />
                            ) : (
                              <VideoIcon color={colors.primary} size={22} />
                            )}
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={[styles.controlBtn, { backgroundColor: colors.background }]}
                            onPress={switchCamera}
                          >
                            <SwitchCamera color={colors.primary} size={22} />
                          </TouchableOpacity>
                        </React.Fragment>
                      )}

                      <TouchableOpacity
                        style={[styles.controlBtn, styles.endCallBtn]}
                        onPress={() => finishCall(true)}
                      >
                        <PhoneOff color="#FFF" size={24} />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              </>
            )}
          </SafeAreaView>
        </Modal>
      )}
    </React.Fragment>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'space-between', alignItems: 'center' },
  topHeader: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 10,
  },
  backToTextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    gap: 4,
  },
  backToText: { fontSize: 12, fontWeight: '700' },
  secureTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  secureText: { fontSize: 11, fontWeight: '600' },

  profileSection: { alignItems: 'center', marginTop: 30, paddingHorizontal: 20 },
  avatarContainer: { marginBottom: 20 },
  avatar: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 4,
  },
  partnerName: { fontSize: 26, fontWeight: '800', marginTop: 10, textAlign: 'center' },
  statusText: { fontSize: 15, fontWeight: '700', marginTop: 6, textAlign: 'center' },
  bioText: {
    fontSize: 13,
    fontStyle: 'italic',
    marginTop: 8,
    textAlign: 'center',
  },

  videoStage: { flex: 1, width: '100%', marginTop: 10, backgroundColor: '#000' },
  remoteVideo: { flex: 1, width: '100%' },
  localVideo: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 104,
    height: 150,
    borderRadius: 14,
    backgroundColor: '#222',
  },
  videoNameBar: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 14,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  videoName: { fontSize: 14, fontWeight: '800', flex: 1 },

  controlsCard: {
    width: '90%',
    paddingVertical: 20,
    paddingHorizontal: 15,
    borderRadius: 30,
    borderWidth: 1,
    marginBottom: 30,
    alignItems: 'center',
  },
  controlsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    alignItems: 'center',
  },
  controlBtn: { padding: 16, borderRadius: 30 },
  endCallBtn: { backgroundColor: '#E53E3E' },

  incomingRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
  },
  actionBtn: {
    padding: 20,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    width: 70,
    height: 70,
  },
  declineBtn: { backgroundColor: '#E53E3E' },
  acceptBtn: { backgroundColor: '#27AE60' },

  unavailableBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 14,
  },
  errorText: { fontSize: 14, textAlign: 'center', lineHeight: 21 },
  primaryBtn: { paddingHorizontal: 28, paddingVertical: 12, borderRadius: 14, marginTop: 8 },
  primaryBtnText: { color: '#FFF', fontWeight: '800', fontSize: 15 },

  minimizedBar: {
    position: 'absolute',
    top: 50,
    left: 20,
    right: 20,
    padding: 12,
    borderRadius: 25,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 8,
    zIndex: 9999,
  },
  minimizedInfo: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  minimizedText: { color: '#FFF', fontWeight: '800', fontSize: 13, flexShrink: 1 },
  minimizedEndBtn: {
    backgroundColor: '#E53E3E',
    padding: 8,
    borderRadius: 16,
  },
});
