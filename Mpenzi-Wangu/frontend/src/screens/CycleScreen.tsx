import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  Linking,
  Share as RNShare,
  ActivityIndicator,
} from 'react-native';
import {
  Calendar,
  Heart,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  ShieldAlert,
  Share2,
  Eye,
  User,
  AlertTriangle,
  PhoneCall,
  Lock,
  Send,
  Bell,
  EyeOff,
  Mic,
  Play,
  Square,
  Trash2,
} from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logActivity } from '../lib/activity';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
  type RecordingOptions,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  createAudioPlayer,
} from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  addDoc,
  deleteDoc,
  updateDoc,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTheme } from '../context/ThemeContext';
import PasswordInput from '../components/PasswordInput';
import * as Mw from '../lib/mwezi';
import { genderOf, type Gender } from '../lib/gender';

type Tab = 'calendar' | 'log' | 'insights' | 'journal' | 'learn' | 'sos';
type RawPeriod = Mw.PeriodEntry & { docId?: string; ownerId?: string };
type RawLog = Mw.DayLog & { docId?: string; ownerId?: string };

const SHARE_ITEMS: { key: Mw.ShareKey; en: string; sw: string }[] = [
  { key: 'phase', en: 'Current phase', sw: 'Awamu ya sasa' },
  { key: 'periodWindow', en: 'Period window (range)', sw: 'Wakati wa hedhi (wigo)' },
  { key: 'symptoms', en: 'Today\'s symptoms', sw: 'Dalili za leo' },
  { key: 'mood', en: 'Today\'s mood', sw: 'Hisia za leo' },
  { key: 'energy', en: 'Today\'s energy', sw: 'Nguvu za leo' },
  { key: 'flow', en: 'Today\'s flow', sw: 'Kiwango cha damu' },
];

const NOT_SAY = [
  'Do not ask "Are you on your period?" in the middle of an argument.',
  'Do not say "It is just hormones" or "You are overreacting".',
  'Do not compare her with other women.',
  'Do not joke about her pain in front of others.',
  'Do not promise "perfect" fertility or birth control results from an app.',
];

const NOT_SAY_SW = [
  'Usiulize "Uko kwenye hedhi?" katikati ya ubishi.',
  'Usiseme "Ni homoni tu" au "Unazidisha".',
  'Usimlinganishe na wanawake wengine.',
  'Usifanye mzaha kuhusu maumivu yake mbele ya wengine.',
  'Usiahidi matokeo kamili ya uzazi au kinga kutoka kwa app.',
];

const emptyLog = (date: string): Mw.DayLog => ({ date, symptoms: [] });

// Low bit rate mono voice notes. At 32 kbps a 2 minute clip is about 0.5 MB,
// so it stays under the 1 MB Firestore document limit.
const VOICE_MAX_B64 = 800000;
const VOICE_MAX_SECONDS = 120;
const VOICE_RECORDING_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 32000,
  android: {
    extension: '.m4a',
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
  },
  ios: {
    extension: '.m4a',
    outputFormat: 'aac ',
    audioQuality: 64,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 32000,
  },
};
const VOICE_LIMIT_HINT = 'up to about 2 minutes';

// Decode a base64 voice note into bytes so it can play from a temp file.
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const decodeBase64 = (b64: string): Uint8Array => {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let p = 0;
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = B64_CHARS.indexOf(clean[i]);
    if (v < 0) continue;
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[p++] = (buffer >> bits) & 0xff;
    }
  }
  return out.slice(0, p);
};

export default function CycleScreen({
  coupleId,
  userId = '',
  onOpenSos,
}: {
  coupleId: string;
  userId?: string;
  onOpenSos?: () => void;
}) {
  const { colors } = useTheme();

  const today = Mw.toDateString(new Date());

  // Mwezi Care is per person now: two women in one space each have their own
  // cycle, and a man has no cycle. Old single-profile data still loads.
  const [myProfile, setMyProfile] = useState<Mw.MweziProfile | null>(null);
  const [partnerProfile, setPartnerProfile] = useState<Mw.MweziProfile | null>(null);
  const [legacyProfile, setLegacyProfile] = useState<Mw.MweziProfile | null>(null);
  const [members, setMembers] = useState<string[]>([]);
  const [genders, setGenders] = useState<Record<string, string>>({});
  const [userGender, setUserGender] = useState<Gender | ''>('');
  const [rawPeriods, setRawPeriods] = useState<RawPeriod[]>([]);
  const [rawLogs, setRawLogs] = useState<Record<string, RawLog>>({});
  const [journal, setJournal] = useState<Mw.JournalNote[]>([]);
  const [sharedNotes, setSharedNotes] = useState<Mw.SharedNote[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [view, setView] = useState<'her' | 'partner'>('her');
  const [tab, setTab] = useState<Tab>('calendar');

  // Calendar state
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState(today);

  // Log tab state
  const [logDate, setLogDate] = useState(today);

  // Journal state
  const [noteText, setNoteText] = useState('');
  const [noteMood, setNoteMood] = useState('');
  const [noteAudio, setNoteAudio] = useState<{ base64: string; ext: string; dur: number } | null>(null);
  const [feeling, setFeeling] = useState('overwhelmed');
  const [needText, setNeedText] = useState('');
  const [extraText, setExtraText] = useState('');
  const [showReport, setShowReport] = useState(false);

  // Supply tracker local state
  const [packCostText, setPackCostText] = useState('');

  // Privacy: PIN lock and safety mode (stored only on this phone)
  const PIN_KEY = 'mwezi_pin';
  const [storedPin, setStoredPin] = useState('');
  const [locked, setLocked] = useState(false);
  const [pinEntry, setPinEntry] = useState('');
  const [newPin, setNewPin] = useState('');
  const [safeMode, setSafeMode] = useState(false);
  const [safeTaps, setSafeTaps] = useState(0);

  // Voice notes: record with the phone microphone, keep short clips only.
  const audioRecorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(audioRecorder, 250);
  const playerRef = useRef<any>(null);
  const voiceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(PIN_KEY)
      .then((saved) => {
        if (saved && /^\d{4}$/.test(saved)) {
          setStoredPin(saved);
          setLocked(true);
        }
      })
      .catch(() => {});
  }, []);

  // Ask before hiding, and say how to come back. This stops accidental taps
  // on the eye icon from trapping the page on the fake Notes screen.
  const openSafetyMode = () => {
    Alert.alert(
      'Hide Mwezi Care?',
      'The page will look like a plain Notes page with a shopping list and reminders. To come back, tap the title "Notes" 5 times.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Hide',
          onPress: () => {
            setSafeTaps(0);
            setSafeMode(true);
          },
        },
      ]
    );
  };

  const savePin = async () => {
    if (!/^\d{4}$/.test(newPin)) {
      Alert.alert('PIN', 'Enter exactly 4 digits.');
      return;
    }
    try {
      await AsyncStorage.setItem(PIN_KEY, newPin);
      setStoredPin(newPin);
      setNewPin('');
      Alert.alert('PIN saved', 'Mwezi Care will ask for this PIN on this phone.');
    } catch {
      Alert.alert('Error', 'Could not save PIN on this phone.');
    }
  };

  const removePin = async () => {
    try {
      await AsyncStorage.removeItem(PIN_KEY);
      setStoredPin('');
      setLocked(false);
      setNewPin('');
      Alert.alert('PIN removed', 'Mwezi Care will open without a PIN on this phone.');
    } catch {
      Alert.alert('Error', 'Could not remove PIN.');
    }
  };

  // Gender saved on this user's profile is a safe fallback when the couple
  // document has no gender entry yet.
  useEffect(() => {
    if (!userId) {
      setUserGender('');
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'users', userId),
      (snap) => {
        if (snap.exists()) setUserGender(genderOf(snap.data().gender));
      },
      () => {}
    );
    return unsub;
  }, [userId]);

  // Clear profile state when the logged-in person changes (dev persona switch).
  useEffect(() => {
    setMyProfile(null);
    setPartnerProfile(null);
    setJournal([]);
    setSharedNotes([]);
    setView('her');
    setTab('calendar');
    setLoaded(false);
  }, [userId]);

  // ---- Couple members and genders -----------------------------------------

  useEffect(() => {
    if (!coupleId) return;
    const unsub = onSnapshot(
      doc(db, 'couples', coupleId),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        setMembers(Array.isArray(data.members) ? data.members : []);
        setGenders(data.genders || {});
      },
      () => {}
    );
    return unsub;
  }, [coupleId]);

  // Old shared Mwezi profile. Kept as a read fallback so existing spaces keep
  // their data. New writes go to each person's own profile document.
  useEffect(() => {
    if (!coupleId) return;
    const unsub = onSnapshot(
      doc(db, 'couples', coupleId, 'mwezi', 'profile'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data() as Partial<Mw.MweziProfile>;
          setLegacyProfile({
            ...Mw.DEFAULT_PROFILE,
            ...d,
            share: { ...Mw.DEFAULT_PROFILE.share, ...(d.share || {}) },
          });
        } else {
          setLegacyProfile(null);
        }
      },
      () => {}
    );
    return unsub;
  }, [coupleId]);

  const partnerId = members.find((m) => m !== userId) || '';
  const legacyOwner = legacyProfile?.ownerId || '';
  // Data written before this update has no owner. Give it to the female
  // member (or the old profile owner), so it stays with the right person.
  const legacyFallbackOwner =
    legacyOwner || members.find((m) => genders[m] === 'female') || userId || '';

  const myGender: 'male' | 'female' = (genderOf(genders[userId]) || userGender ||
    (legacyOwner && legacyOwner !== userId ? 'male' : 'female')) as 'male' | 'female';
  const partnerGender: 'male' | 'female' | '' = partnerId
    ? ((genderOf(genders[partnerId]) ||
        (myGender === 'male' ? 'female' : 'male')) as 'male' | 'female')
    : '';

  const profile: Mw.MweziProfile =
    myProfile ||
    (legacyProfile && (!legacyOwner || legacyOwner === userId) ? legacyProfile : null) ||
    Mw.DEFAULT_PROFILE;

  const partnerProfileValue: Mw.MweziProfile =
    partnerProfile ||
    (legacyProfile && legacyOwner && legacyOwner === partnerId ? legacyProfile : null) ||
    Mw.DEFAULT_PROFILE;

  // ---- Firestore listeners ------------------------------------------------

  useEffect(() => {
    if (!coupleId) return;
    const unsubs: (() => void)[] = [];

    if (userId) {
      unsubs.push(
        onSnapshot(
          doc(db, 'couples', coupleId, 'mweziProfiles', userId),
          (snap) => {
            if (snap.exists()) {
              const data = snap.data() as Partial<Mw.MweziProfile>;
              setMyProfile({
                ...Mw.DEFAULT_PROFILE,
                ...data,
                share: { ...Mw.DEFAULT_PROFILE.share, ...(data.share || {}) },
              });
              if (typeof data.packCost === 'number') {
                setPackCostText(data.packCost ? String(data.packCost) : '');
              }
            }
            setLoaded(true);
          },
          () => setLoaded(true)
        )
      );
    }

    if (partnerId) {
      unsubs.push(
        onSnapshot(
          doc(db, 'couples', coupleId, 'mweziProfiles', partnerId),
          (snap) => {
            if (snap.exists()) {
              const data = snap.data() as Partial<Mw.MweziProfile>;
              setPartnerProfile({
                ...Mw.DEFAULT_PROFILE,
                ...data,
                share: { ...Mw.DEFAULT_PROFILE.share, ...(data.share || {}) },
              });
            } else {
              setPartnerProfile(null);
            }
          },
          () => {}
        )
      );
    }

    unsubs.push(
      onSnapshot(
        collection(db, 'couples', coupleId, 'mweziPeriods'),
        (snap) => {
          const list: RawPeriod[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              startDate: (data.startDate as string) || d.id,
              endDate: data.endDate,
              flow: data.flow,
              ownerId: (data.ownerId as string) || '',
              docId: d.id,
            };
          });
          setRawPeriods(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'couples', coupleId, 'mweziLogs'),
        (snap) => {
          const map: Record<string, RawLog> = {};
          snap.docs.forEach((d) => {
            const data = d.data();
            const date = (data.date as string) || d.id;
            map[d.id] = {
              date,
              docId: d.id,
              ownerId: (data.ownerId as string) || '',
              symptoms: Array.isArray(data.symptoms) ? data.symptoms : [],
              mood: data.mood,
              energy: data.energy,
              flow: data.flow,
              pain: data.pain,
              bbt: data.bbt,
              lh: data.lh,
              mucus: data.mucus,
              note: data.note,
            };
          });
          setRawLogs(map);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'couples', coupleId, 'mweziShared'),
        (snap) => {
          const list: Mw.SharedNote[] = snap.docs
            .map((d) => ({
              id: d.id,
              ownerId: d.data().ownerId || '',
              text: d.data().text || '',
              mood: d.data().mood || '',
              createdAt: d.data().createdAt || '',
              audioBase64: d.data().audioBase64 || '',
              audioExt: d.data().audioExt || '',
              audioDur: d.data().audioDur || 0,
            }))
            .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
          setSharedNotes(list);
        },
        () => {}
      )
    );

    if (userId) {
      // Private journal: only the owner's notes. Rules lock this collection to the owner.
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'couples', coupleId, 'mweziJournal'),
            where('ownerId', '==', userId)
          ),
          (snap) => {
            const list: Mw.JournalNote[] = snap.docs
              .map((d) => ({
                id: d.id,
                ownerId: d.data().ownerId || '',
                text: d.data().text || '',
                mood: d.data().mood || '',
                shared: !!d.data().shared,
                sharedId: d.data().sharedId || '',
                createdAt: d.data().createdAt || '',
                audioBase64: d.data().audioBase64 || '',
                audioExt: d.data().audioExt || '',
                audioDur: d.data().audioDur || 0,
              }))
              .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
            setJournal(list);
          },
          () => {}
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [coupleId, userId, partnerId]);

  // Show the old profile values when this user has no new profile document yet.
  useEffect(() => {
    if (myProfile) return;
    if (legacyProfile && (!legacyOwner || legacyOwner === userId)) {
      if (typeof legacyProfile.packCost === 'number') {
        setPackCostText(legacyProfile.packCost ? String(legacyProfile.packCost) : '');
      }
    }
  }, [myProfile, legacyProfile, legacyOwner, userId]);

  // Male users have no menstrual cycle: Partner View opens by default.
  useEffect(() => {
    if (loaded && myGender === 'male') setView('partner');
  }, [loaded, myGender]);

  const lang = profile.lang;

  // ---- Derived data -------------------------------------------------------

  const periodOwnerId = (p: RawPeriod) => p.ownerId || legacyFallbackOwner;
  const logOwnerId = (l: RawLog) => l.ownerId || legacyFallbackOwner;

  const periods = useMemo(() => {
    const map = new Map<string, RawPeriod>();
    rawPeriods
      .filter((p) => periodOwnerId(p) === userId)
      .sort((a, b) => (a.ownerId ? 1 : 0) - (b.ownerId ? 1 : 0))
      .forEach((p) => map.set(p.startDate, p));
    return Array.from(map.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawPeriods, legacyFallbackOwner, userId]);

  const partnerPeriods = useMemo(() => {
    const map = new Map<string, RawPeriod>();
    rawPeriods
      .filter((p) => partnerId && periodOwnerId(p) === partnerId)
      .sort((a, b) => (a.ownerId ? 1 : 0) - (b.ownerId ? 1 : 0))
      .forEach((p) => map.set(p.startDate, p));
    return Array.from(map.values());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawPeriods, legacyFallbackOwner, partnerId]);

  const logs = useMemo(() => {
    const map: Record<string, Mw.DayLog> = {};
    Object.values(rawLogs)
      .filter((l) => logOwnerId(l) === userId)
      .sort((a, b) => (a.ownerId ? 1 : 0) - (b.ownerId ? 1 : 0))
      .forEach((l) => {
        map[l.date] = l;
      });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawLogs, legacyFallbackOwner, userId]);

  const partnerLogs = useMemo(() => {
    const map: Record<string, Mw.DayLog> = {};
    Object.values(rawLogs)
      .filter((l) => partnerId && logOwnerId(l) === partnerId)
      .sort((a, b) => (a.ownerId ? 1 : 0) - (b.ownerId ? 1 : 0))
      .forEach((l) => {
        map[l.date] = l;
      });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawLogs, legacyFallbackOwner, partnerId]);

  const pred = useMemo(() => Mw.predictCycle(periods, profile, today), [periods, profile, today]);
  const partnerPred = useMemo(
    () => Mw.predictCycle(partnerPeriods, partnerProfileValue, today),
    [partnerPeriods, partnerProfileValue, today]
  );

  const loggedPeriodDays = useMemo(() => Mw.lastPeriodDays(periods, profile), [periods, profile]);

  const predictedPeriodRange = useMemo(() => {
    const set = new Set<string>();
    if (!pred) return set;
    const total = Mw.daysDiff(Mw.parseDate(pred.nextStartLow), Mw.parseDate(pred.nextStartHigh));
    for (let i = 0; i <= total; i++) set.add(Mw.addDays(pred.nextStartLow, i));
    return set;
  }, [pred]);

  const fertileRange = useMemo(() => {
    const set = new Set<string>();
    if (!pred) return set;
    const total = Mw.daysDiff(Mw.parseDate(pred.fertileLow), Mw.parseDate(pred.fertileHigh));
    for (let i = 0; i <= total; i++) set.add(Mw.addDays(pred.fertileLow, i));
    return set;
  }, [pred]);

  const allLogs = useMemo(() => Object.values(logs), [logs]);
  const patterns = useMemo(() => Mw.computePatterns(allLogs, periods, lang), [allLogs, periods, lang]);
  const redFlags = useMemo(
    () => Mw.computeRedFlags(periods, allLogs, today, lang),
    [periods, allLogs, today, lang]
  );

  const sortedPeriods = useMemo(
    () => [...periods].sort((a, b) => (a.startDate < b.startDate ? 1 : -1)),
    [periods]
  );

  const logFor = (date: string): Mw.DayLog => logs[date] || emptyLog(date);

  const todayLog = logFor(today);
  const latestPartnerLogDate = useMemo(() => {
    const keys = Object.keys(partnerLogs).sort();
    return keys.length ? keys[keys.length - 1] : '';
  }, [partnerLogs]);
  const partnerLogDate = partnerLogs[today] ? today : latestPartnerLogDate;
  const partnerLog = partnerLogDate
    ? partnerLogs[partnerLogDate] || emptyLog(partnerLogDate)
    : null;

  const reminder = useMemo(() => Mw.buildReminder(pred, profile, lang), [pred, profile, lang]);

  // ---- Writers ------------------------------------------------------------

  const saveProfile = async (patch: Partial<Mw.MweziProfile>) => {
    if (!coupleId || !userId) return;
    const next: Mw.MweziProfile = {
      ...profile,
      ...patch,
      ownerId: userId,
      updatedAt: new Date().toISOString(),
    };
    setMyProfile(next);
    try {
      await setDoc(doc(db, 'couples', coupleId, 'mweziProfiles', userId), next, { merge: true });
    } catch (e: any) {
      Alert.alert('Save Error', e?.message || 'Could not save.');
    }
  };

  const toggleShare = (key: Mw.ShareKey) => {
    saveProfile({ share: { ...profile.share, [key]: !profile.share[key] } });
  };

  const saveLog = async (date: string, patch: Partial<Mw.DayLog>) => {
    if (!coupleId || !userId) return;
    const current = logFor(date);
    const next: Mw.DayLog = { ...current, ...patch, date };
    // Firestore rejects undefined values, so drop them before writing.
    const cleaned: any = {};
    for (const [k, v] of Object.entries(next)) {
      if (v !== undefined && v !== null) cleaned[k] = v;
    }
    const docId = `${userId}__${date}`;
    setRawLogs((prev) => ({
      ...prev,
      [docId]: { ...next, docId, ownerId: userId },
    }));
    try {
      await setDoc(
        doc(db, 'couples', coupleId, 'mweziLogs', docId),
        { ...cleaned, ownerId: userId, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    } catch (e: any) {
      Alert.alert('Log Error', e?.message || 'Could not save log.');
    }
  };

  const toggleSymptom = (date: string, key: string) => {
    const cur = logFor(date).symptoms || [];
    const next = cur.includes(key) ? cur.filter((s) => s !== key) : [...cur, key];
    saveLog(date, { symptoms: next });
  };

  const startPeriod = async (date: string) => {
    if (!coupleId || !userId) return;
    try {
      const oldDoc = rawPeriods.find((p) => p.startDate === date && !p.ownerId);
      const docId = oldDoc?.docId || `${userId}__${date}`;
      await setDoc(
        doc(db, 'couples', coupleId, 'mweziPeriods', docId),
        {
          startDate: date,
          flow: 'medium',
          ownerId: userId,
          createdAt: new Date().toISOString(),
        },
        { merge: true }
      );
      Alert.alert(
        lang === 'sw' ? 'Hedhi imerekodiwa' : 'Period recorded',
        lang === 'sw'
          ? `Imeanza ${Mw.fmtShort(date, 'sw')}.`
          : `Started ${Mw.fmtShort(date, 'en')}.`
      );
    } catch (e: any) {
      Alert.alert('Save Error', e?.message || 'Could not save period.');
    }
  };

  const endPeriod = async (date: string) => {
    if (!coupleId) return;
    const started = sortedPeriods.find((p) => p.startDate <= date);
    if (!started) {
      Alert.alert(
        lang === 'sw' ? 'Hakuna hedhi' : 'No period found',
        lang === 'sw'
          ? 'Rekodi siku ya kwanza ya hedhi kwanza.'
          : 'Set a period start day first.'
      );
      return;
    }
    if (date < started.startDate) return;
    try {
      const startedDoc = started as RawPeriod;
      await setDoc(
        doc(
          db,
          'couples',
          coupleId,
          'mweziPeriods',
          startedDoc.docId || `${userId}__${started.startDate}`
        ),
        {
          startDate: started.startDate,
          endDate: date,
          ownerId: userId,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      Alert.alert(
        lang === 'sw' ? 'Hedhi imemalizika' : 'Period end saved',
        lang === 'sw'
          ? `Imeisha ${Mw.fmtShort(date, 'sw')}.`
          : `Ended ${Mw.fmtShort(date, 'en')}.`
      );
    } catch (e: any) {
      Alert.alert('Save Error', e?.message || 'Could not update period.');
    }
  };

  const removePeriod = async (startDate: string) => {
    if (!coupleId) return;
    try {
      const found = periods.find((p) => p.startDate === startDate) as RawPeriod | undefined;
      await deleteDoc(
        doc(db, 'couples', coupleId, 'mweziPeriods', found?.docId || startDate)
      );
    } catch (e: any) {
      Alert.alert('Delete Error', e?.message || 'Could not delete period.');
    }
  };

  // ---- Journal ------------------------------------------------------------

  const startVoiceNote = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone', 'Allow microphone access to record a voice note.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      if (voiceTimerRef.current) clearTimeout(voiceTimerRef.current);
      voiceTimerRef.current = setTimeout(() => {
        // Auto stop at the limit so the note can always be saved.
        stopVoiceNote();
      }, VOICE_MAX_SECONDS * 1000);
    } catch (e: any) {
      Alert.alert('Record Error', e?.message || 'Could not start recording.');
    }
  };

  const stopVoiceNote = async () => {
    try {
      if (voiceTimerRef.current) {
        clearTimeout(voiceTimerRef.current);
        voiceTimerRef.current = null;
      }
      await audioRecorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      const uri = audioRecorder.uri;
      if (!uri) throw new Error('No recording file.');
      const file = new File(uri);
      const base64 = await file.base64();
      if (base64.length > VOICE_MAX_B64) {
        Alert.alert('Voice note too long', 'Keep it under about 2 minutes so it can be saved.');
        return;
      }
      const rawExt = uri.split('.').pop()?.toLowerCase() || 'm4a';
      const ext = /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : 'm4a';
      const dur = Math.max(1, Math.round((recorderState.durationMillis || 0) / 1000));
      setNoteAudio({ base64, ext, dur });
    } catch (e: any) {
      Alert.alert('Record Error', e?.message || 'Could not save recording.');
    }
  };

  const playVoiceNote = async (note: { id: string; audioBase64?: string; audioExt?: string }) => {
    try {
      if (!note.audioBase64) return;
      if (playerRef.current) {
        try {
          playerRef.current.remove?.();
        } catch {}
        playerRef.current = null;
      }
      const ext = note.audioExt || 'm4a';
      const file = new File(Paths.cache, `mwezi-voice-${note.id}-${Date.now()}.${ext}`);
      if (file.exists) file.delete();
      file.create();
      await file.write(decodeBase64(note.audioBase64));
      const p = createAudioPlayer({ uri: file.uri });
      p.play();
      playerRef.current = p;
    } catch (e: any) {
      Alert.alert('Play Error', e?.message || 'Could not play this voice note.');
    }
  };

  const saveJournalNote = async () => {
    if (!coupleId || !userId) return;
    if (!noteText.trim() && !noteAudio) {
      Alert.alert('Empty Note', 'Write something or record a voice note first.');
      return;
    }
    try {
      await addDoc(collection(db, 'couples', coupleId, 'mweziJournal'), {
        ownerId: userId,
        text: noteText.trim(),
        mood: noteMood || '',
        shared: false,
        sharedId: '',
        createdAt: new Date().toISOString(),
        audioBase64: noteAudio?.base64 || '',
        audioExt: noteAudio?.ext || '',
        audioDur: noteAudio?.dur || 0,
      });
      setNoteText('');
      setNoteMood('');
      setNoteAudio(null);
    } catch (e: any) {
      Alert.alert('Save Error', e?.message || 'Could not save note.');
    }
  };

  const shareJournalNote = async (note: Mw.JournalNote) => {
    if (!coupleId || !userId || note.ownerId !== userId) return;
    try {
      if (note.shared && note.sharedId) {
        await deleteDoc(doc(db, 'couples', coupleId, 'mweziShared', note.sharedId));
        await updateDoc(doc(db, 'couples', coupleId, 'mweziJournal', note.id), {
          shared: false,
          sharedId: '',
          updatedAt: new Date().toISOString(),
        });
      } else {
        const ref = await addDoc(collection(db, 'couples', coupleId, 'mweziShared'), {
          ownerId: userId,
          journalId: note.id,
          text: note.text,
          mood: note.mood || '',
          createdAt: note.createdAt || new Date().toISOString(),
          audioBase64: note.audioBase64 || '',
          audioExt: note.audioExt || '',
          audioDur: note.audioDur || 0,
        });
        await updateDoc(doc(db, 'couples', coupleId, 'mweziJournal', note.id), {
          shared: true,
          sharedId: ref.id,
          updatedAt: new Date().toISOString(),
        });
        logActivity({
          coupleId,
          actorId: userId,
          type: 'mwezi',
          title: 'Mwezi note shared 💗',
          body: note.text,
          targetId: ref.id,
        });
      }
    } catch (e: any) {
      Alert.alert('Share Error', e?.message || 'Could not change sharing.');
    }
  };

  const deleteJournalNote = async (note: Mw.JournalNote) => {
    if (!coupleId || note.ownerId !== userId) return;
    try {
      if (note.shared && note.sharedId) {
        await deleteDoc(doc(db, 'couples', coupleId, 'mweziShared', note.sharedId));
      }
      await deleteDoc(doc(db, 'couples', coupleId, 'mweziJournal', note.id));
    } catch (e: any) {
      Alert.alert('Delete Error', e?.message || 'Could not delete note.');
    }
  };

  const sendHelpMessage = async (text: string) => {
    if (!coupleId || !userId) return;
    try {
      await addDoc(collection(db, 'couples', coupleId, 'messages'), {
        senderId: userId,
        text,
        createdAt: serverTimestamp(),
      });
      logActivity({
        coupleId,
        actorId: userId,
        type: 'chat',
        title: 'New Mwezi help message 💗',
        body: text,
      });
      Alert.alert(
        lang === 'sw' ? 'Imetumwa' : 'Sent',
        lang === 'sw' ? 'Ujumbe umetumwa kwenye Talk.' : 'Your message was sent to Talk.'
      );
    } catch (e: any) {
      Alert.alert('Send Error', e?.message || 'Could not send message.');
    }
  };

  const composed = Mw.composeMessage(feeling, needText, extraText, lang);

  // ---- Doctor report ------------------------------------------------------

  const reportText = useMemo(
    () => Mw.buildDoctorReport(profile, periods, allLogs, today),
    [profile, periods, allLogs, today]
  );

  const shareReport = async () => {
    try {
      const escaped = reportText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>
        body { font-family: Helvetica, Arial, sans-serif; padding: 24px; color: #111; }
        h1 { font-size: 18px; margin-bottom: 4px; }
        p.note { font-size: 11px; color: #555; }
        pre { font-family: Menlo, Consolas, monospace; font-size: 11px; white-space: pre-wrap; line-height: 1.5; }
      </style></head><body>
        <h1>Mwezi Care – Doctor Summary</h1>
        <p class="note">Self-logged data. Not a diagnosis. Generated with Mpenzi-Wangu.</p>
        <pre>${escaped}</pre>
      </body></html>`;
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Mwezi Care doctor report (PDF)',
          UTI: 'com.adobe.pdf',
        });
      } else {
        await RNShare.share({ title: 'Mwezi Care doctor summary', message: reportText });
      }
    } catch {
      try {
        await RNShare.share({ title: 'Mwezi Care doctor summary', message: reportText });
      } catch {}
    }
  };

  // ---- Calendar grid ------------------------------------------------------

  const monthLabel = `${Mw.MONTHS_FULL[calMonth]} ${calYear}`;
  const weekdays = lang === 'sw' ? Mw.WEEKDAYS_SW : Mw.WEEKDAYS_EN;
  const firstWeekday = (new Date(calYear, calMonth, 1).getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(Mw.toDateString(new Date(calYear, calMonth, d)));
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const shiftMonth = (delta: number) => {
    let m = calMonth + delta;
    let y = calYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setCalMonth(m);
    setCalYear(y);
  };

  const selectedLog = logFor(selectedDay);
  const selectedPeriodHere = periods.find((p) => p.startDate === selectedDay);
  const selectedPeriodEndHere = periods.find((p) => p.endDate === selectedDay);

  // ---- Reusable bits ------------------------------------------------------

  const card = [styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }];
  const chip = (active: boolean) => [
    styles.chip,
    {
      backgroundColor: active ? colors.primary : colors.background,
      borderColor: active ? colors.primary : colors.border,
    },
  ];
  const chipText = (active: boolean) => ({
    color: active ? '#FFFFFF' : colors.inputText,
    fontSize: 12,
    fontWeight: active ? ('800' as const) : ('600' as const),
  });

  if (!coupleId) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Text style={{ color: colors.subText }}>Open a couple space first.</Text>
      </View>
    );
  }

  // Quick hide screen (safety mode): looks like a plain notes page.
  if (safeMode) {
    return (
      <View style={{ flex: 1, backgroundColor: '#FFFFFF', paddingHorizontal: 24, paddingTop: 32 }}>
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => {
            const n = safeTaps + 1;
            if (n >= 5) {
              setSafeTaps(0);
              setSafeMode(false);
              setLocked(!!storedPin);
            } else {
              setSafeTaps(n);
            }
          }}
        >
          <Text style={{ fontSize: 24, fontWeight: '700', color: '#111827' }}>Notes</Text>
        </TouchableOpacity>
        <Text style={{ fontSize: 14, color: '#4B5563', marginTop: 18 }}>Shopping list</Text>
        <Text style={{ fontSize: 13, color: '#6B7280', marginTop: 8, lineHeight: 22 }}>
          - Maize flour{`\n`}- Milk{`\n`}- Soap{`\n`}- Sugar{`\n`}- Cooking oil
        </Text>
        <Text style={{ fontSize: 14, color: '#4B5563', marginTop: 22 }}>Reminders</Text>
        <Text style={{ fontSize: 13, color: '#6B7280', marginTop: 8, lineHeight: 22 }}>
          - Call mum on Sunday{`\n`}- Pay rent by 5th
        </Text>
      </View>
    );
  }

  // PIN lock screen: protects Mwezi Care on this phone.
  if (locked && storedPin) {
    return (
      <View style={[styles.lockWrap, { backgroundColor: colors.background }]}>
        <Lock color={colors.primary} size={30} />
        <Text style={[styles.lockTitle, { color: colors.headerText }]}>Mwezi Care is locked</Text>
        <Text style={[styles.tiny, { color: colors.subText, textAlign: 'center' }]}>
          Enter your 4-digit PIN to open this page on this phone.
        </Text>
        <PasswordInput
          containerStyle={{ width: '100%', marginTop: 16 }}
          inputStyle={[
            styles.input,
            styles.pinInput,
            {
              backgroundColor: colors.cardBg,
              borderColor: colors.border,
              color: colors.inputText,
              marginTop: 0,
            },
          ]}
          iconColor={colors.subText}
          placeholder="••••"
          placeholderTextColor={colors.subText}
          value={pinEntry}
          onChangeText={setPinEntry}
          keyboardType="number-pad"
          maxLength={4}
        />
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: colors.primary, width: '100%' }]}
          onPress={() => {
            if (pinEntry === storedPin) {
              setLocked(false);
              setPinEntry('');
            } else {
              Alert.alert('Wrong PIN', 'Try again.');
              setPinEntry('');
            }
          }}
        >
          <Text style={styles.primaryBtnText}>Unlock</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Privacy tools: PIN lock and safety mode. Shown on My Care and on the male Mwezi page.
  const renderPrivacyCard = () => (
    <View style={[card, { marginTop: 12 }]}>
      <View style={styles.titleRow}>
        <Lock color={colors.primary} size={16} />
        <Text style={[styles.cardTitle, { color: colors.inputText, marginBottom: 0 }]}>
          {lang === 'sw' ? 'Faragha: PIN na hali ya usalama' : 'Privacy: PIN lock and safety mode'}
        </Text>
      </View>
      <Text style={[styles.tiny, { color: colors.subText, marginTop: 4 }]}>
        {lang === 'sw'
          ? 'PIN inakaa kwenye simu hii tu na inalinda Mwezi Care. Hali ya usalama inabadilisha ukurasa kuwa orodha ya kawaida ya manunuzi. Bonyeza jina "Notes" mara 5 kurudi. Data yako haiuuzwi.'
          : 'The PIN stays on this phone only and locks Mwezi Care. Safety mode changes the page to a plain shopping list. Tap the title "Notes" 5 times to come back. Your data is never sold.'}
      </Text>
      <Text style={[styles.miniLabel, { color: colors.inputText }]}>
        {storedPin
          ? lang === 'sw' ? 'PIN imewekwa. Badilisha au ondoa:' : 'PIN is set. Change or remove it:'
          : lang === 'sw' ? 'Weka PIN ya tarakimu 4' : 'Set a 4-digit PIN'}
      </Text>
      <PasswordInput
        containerStyle={{ width: '100%', marginBottom: 10 }}
        inputStyle={[
          styles.input,
          {
            backgroundColor: colors.background,
            borderColor: colors.border,
            color: colors.inputText,
          },
        ]}
        iconColor={colors.subText}
        placeholder={lang === 'sw' ? 'PIN mpya (tarakimu 4)' : 'New PIN (4 digits)'}
        placeholderTextColor={colors.subText}
        keyboardType="number-pad"
        maxLength={4}
        value={newPin}
        onChangeText={setNewPin}
      />
      <View style={styles.btnRow}>
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: colors.primary, flex: 1, marginTop: 0 }]}
          onPress={savePin}
        >
          <Text style={styles.primaryBtnText}>{lang === 'sw' ? 'Hifadhi PIN' : 'Save PIN'}</Text>
        </TouchableOpacity>
        {storedPin ? (
          <TouchableOpacity
            style={[styles.outlineBtn, { borderColor: '#E53E3E', flex: 1 }]}
            onPress={removePin}
          >
            <Text style={{ color: '#E53E3E', fontWeight: '800', fontSize: 12 }}>
              {lang === 'sw' ? 'Ondoa PIN' : 'Remove PIN'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <TouchableOpacity
        style={[styles.outlineBtn, { borderColor: colors.border, marginTop: 8 }]}
        onPress={() => setSafeMode(true)}
      >
        <EyeOff color={colors.primary} size={14} />
        <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12, marginLeft: 6 }}>
          {lang === 'sw' ? 'Ficha ukurasa sasa (hali ya usalama)' : 'Hide this page now (safety mode)'}
        </Text>
      </TouchableOpacity>
    </View>
  );

  // =========================================================================
  // PARTNER VIEW
  // =========================================================================
  const partnerView = view === 'partner';
  if (partnerView) {
    const share = partnerProfileValue.share;
    const anythingShared = Object.values(share).some(Boolean);
    const phaseInfo = partnerPred ? Mw.getPhaseInfo(partnerPred.phase.key, lang) : null;
    const showLog = partnerLog && (share.symptoms || share.mood || share.energy || share.flow);
    const partnerIsMale = partnerGender === 'male';
    const partnerSharedNotes = sharedNotes.filter((n) => partnerId && n.ownerId === partnerId);

    return (
      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
      >
        <View style={styles.titleRow}>
          <Heart color={colors.primary} size={20} fill={colors.primary} />
          <Text style={[styles.screenTitle, { color: colors.headerText }]}>Mwezi Care · Partner View</Text>
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            style={[styles.iconCircle, { borderColor: colors.border, backgroundColor: colors.cardBg }]}
            onPress={openSafetyMode}
          >
            <EyeOff color={colors.subText} size={16} />
          </TouchableOpacity>
          {storedPin ? (
            <TouchableOpacity
              style={[styles.iconCircle, { borderColor: colors.border, backgroundColor: colors.cardBg }]}
              onPress={() => setLocked(true)}
            >
              <Lock color={colors.subText} size={16} />
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={[styles.screenSub, { color: colors.subText }]}>
          {lang === 'sw'
            ? 'Mpenzi wako anaamua unachoona. Ni kile anachoshiriki tu.'
            : 'Your partner controls what you see. Only what they share shows here.'}
        </Text>

        {partnerIsMale && (
          <View style={[card, { marginTop: 12 }]}>
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>
              {lang === 'sw' ? 'Mpenzi wako ni mwanaume' : 'Your partner is male'}
            </Text>
            <Text style={[styles.body, { color: colors.subText }]}>
              {lang === 'sw'
                ? 'Hana hedhi, kwa hiyo hakuna data ya mzunguko hapa. Masomo na tips za kusaidiana ziko chini.'
                : 'He has no menstrual cycle, so there is no cycle data here. Short lessons and tips to support each other are below.'}
            </Text>
          </View>
        )}

        {!partnerIsMale && !anythingShared && (
          <View style={[card, { marginTop: 12 }]}>
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>
              {lang === 'sw' ? 'Hakuna data iliyoshirikiwa' : 'No cycle data shared yet'}
            </Text>
            <Text style={[styles.body, { color: colors.subText }]}>
              {lang === 'sw'
                ? 'Kwa sasa unaona tips za jumla tu. Mpenzi wako anaweza kushiriki awamu, wigo wa hedhi, dalili, hisia, nguvu au damu kwenye Share settings.'
                : 'For now you see general tips only. Your partner can share their phase, period window, symptoms, mood, energy or flow in Share settings.'}
            </Text>
          </View>
        )}

        {!partnerIsMale && share.phase && partnerPred && phaseInfo && (
          <View style={[card, { marginTop: 12 }]}>
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>
              {lang === 'sw' ? 'Awamu ya sasa' : 'Current phase'}
            </Text>
            <Text style={[styles.bigText, { color: colors.primary }]}>{phaseInfo.name}</Text>
            <Text style={[styles.body, { color: colors.subText }]}>{phaseInfo.tip}</Text>
            <Text style={[styles.miniLabel, { color: colors.inputText }]}>
              {lang === 'sw' ? 'Jinsi ya kusaidia' : 'How to help'}
            </Text>
            {phaseInfo.help.map((h) => (
              <Text key={h} style={[styles.bullet, { color: colors.subText }]}>• {h}</Text>
            ))}
            <Text style={[styles.warnText, { color: '#B7791F' }]}>{phaseInfo.notSay}</Text>
          </View>
        )}

        {!partnerIsMale && share.periodWindow && partnerPred && (
          <View style={[card, { marginTop: 12 }]}>
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>
              {lang === 'sw' ? 'Wakati wa hedhi' : 'Period window'}
            </Text>
            <Text style={[styles.bigText, { color: colors.primary }]}>
              {Mw.periodWindowText(partnerPred, lang)}
            </Text>
            <Text style={[styles.body, { color: colors.subText }]}>
              {lang === 'sw'
                ? 'Hii ni wigo wa makadirio, si tarehe kamili. Mizunguko hubadilika.'
                : 'This is an estimated range, not an exact date. Cycles change.'}
            </Text>
            {partnerPred.highDays >= 0 && partnerPred.lowDays <= 7 && (
              <Text style={[styles.warnText, { color: colors.primary }]}>
                {lang === 'sw'
                  ? 'Kumbuka: hedhi inaweza kufika wiki hii. Kuwa tayari na upole.'
                  : 'Heads-up: her period may come this week. Be ready and gentle.'}
              </Text>
            )}
          </View>
        )}

        {!partnerIsMale && showLog && partnerLog && (
          <View style={[card, { marginTop: 12 }]}>
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>
              {lang === 'sw' ? `Alichoshiriki (${partnerLogDate})` : `Shared log (${partnerLogDate})`}
            </Text>
            {share.symptoms && (
              <Text style={[styles.body, { color: colors.subText }]}>
                {lang === 'sw' ? 'Dalili: ' : 'Symptoms: '}
                {partnerLog.symptoms.length
                  ? partnerLog.symptoms.map((s) => Mw.symptomLabel(s, lang)).join(', ')
                  : lang === 'sw' ? 'Hakuna' : 'None'}
              </Text>
            )}
            {share.mood && (
              <Text style={[styles.body, { color: colors.subText }]}>
                {lang === 'sw' ? 'Hisia: ' : 'Mood: '}
                {partnerLog.mood ? Mw.moodLabel(partnerLog.mood, lang) : lang === 'sw' ? 'Hakuna' : 'None'}
              </Text>
            )}
            {share.energy && (
              <Text style={[styles.body, { color: colors.subText }]}>
                {lang === 'sw' ? 'Nguvu: ' : 'Energy: '}
                {partnerLog.energy ? Mw.labelOf(Mw.ENERGIES, partnerLog.energy, lang) : lang === 'sw' ? 'Hakuna' : 'None'}
              </Text>
            )}
            {share.flow && (
              <Text style={[styles.body, { color: colors.subText }]}>
                {lang === 'sw' ? 'Damu: ' : 'Flow: '}
                {partnerLog.flow ? Mw.labelOf(Mw.FLOWS, partnerLog.flow, lang) : lang === 'sw' ? 'Hakuna' : 'None'}
              </Text>
            )}
            {share.symptoms && (partnerLog.symptoms || []).length > 0 && (
              <>
                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Jinsi ya kusaidia' : 'How to help'}
                </Text>
                {partnerLog.symptoms.map((s) => {
                  const help = Mw.HELP_ACTIONS[s];
                  if (!help) return null;
                  return (
                    <Text key={s} style={[styles.bullet, { color: colors.subText }]}>
                      • {lang === 'sw' ? help.sw : help.en}
                    </Text>
                  );
                })}
              </>
            )}
          </View>
        )}

        {partnerSharedNotes.length > 0 && (
          <View style={[card, { marginTop: 12 }]}>
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>
              {lang === 'sw' ? 'Noti kutoka kwa mpenzi' : 'Notes from your partner'}
            </Text>
            {partnerSharedNotes.map((n) => (
              <View key={n.id} style={[styles.noteBox, { borderColor: colors.border }]}>
                {!!n.text && <Text style={[styles.body, { color: colors.inputText }]}>{n.text}</Text>}
                {!!n.audioBase64 && (
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: colors.border, alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 10, marginBottom: 4 }]}
                    onPress={() => playVoiceNote(n)}
                  >
                    <Play color={colors.primary} size={13} />
                    <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 11, marginLeft: 5 }}>
                      {lang === 'sw' ? 'Sikiliza sauti' : 'Play voice note'}
                      {n.audioDur ? ` (${n.audioDur}s)` : ''}
                    </Text>
                  </TouchableOpacity>
                )}
                {!!n.mood && (
                  <Text style={[styles.tiny, { color: colors.subText }]}>
                    {Mw.moodLabel(n.mood, lang)} · {n.createdAt ? Mw.fmtShort(n.createdAt.slice(0, 10), lang) : ''}
                  </Text>
                )}
              </View>
            ))}
          </View>
        )}

        {/* Partner education cards */}
        <Text style={[styles.sectionTitle, { color: colors.headerText, marginTop: 18 }]}>
          {lang === 'sw' ? 'Masomo mafupi' : 'Short lessons'}
        </Text>
        {Mw.PARTNER_CARDS.map((c) => (
          <View key={c.title} style={[card, { marginTop: 10 }]}>
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>
              {lang === 'sw' ? c.titleSw : c.title}
            </Text>
            <Text style={[styles.body, { color: colors.subText }]}>
              {lang === 'sw' ? c.bodySw : c.body}
            </Text>
          </View>
        ))}

        <View style={[card, { marginTop: 12 }]}>
          <Text style={[styles.cardTitle, { color: colors.inputText }]}>
            {lang === 'sw' ? 'Hesabu rahisi ya mzunguko' : 'Simple cycle math'}
          </Text>
          {(lang === 'sw'
            ? [
                'Mzunguko = siku ya kwanza ya hedhi hadi siku ya kwanza ya hedhi inayofuata.',
                'Ovulation huwa karibu siku 14 kabla ya hedhi inayofuata.',
                'Utabiri ni makadirio. Si siku kamili.',
                'Kinga kamili: app hii haitoshi. Tumia kondomu au kliniki.',
              ]
            : [
                'Cycle = first day of one period to the first day of the next.',
                'Ovulation is about 14 days before the next period.',
                'Predictions are estimates. Not exact days.',
                'Not perfect birth control: use condoms or a clinic for family planning.',
              ]
          ).map((line) => (
            <Text key={line} style={[styles.bullet, { color: colors.subText }]}>• {line}</Text>
          ))}
        </View>

        <View style={[card, { marginTop: 12 }]}>
          <Text style={[styles.cardTitle, { color: colors.inputText }]}>
            {lang === 'sw' ? 'Nini usiseme' : 'What not to say'}
          </Text>
          {(lang === 'sw' ? NOT_SAY_SW : NOT_SAY).map((line) => (
            <Text key={line} style={[styles.bullet, { color: colors.subText }]}>✗ {line}</Text>
          ))}
        </View>

        <TouchableOpacity
          style={[styles.linkBtn, { borderColor: colors.border, backgroundColor: colors.cardBg }]}
          onPress={() => setView('her')}
        >
          <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>
            {lang === 'sw' ? 'Rudi kwenye My Care' : 'Back to My Care'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  // =========================================================================
  // MY CARE (male): no menstrual cycle to track
  // =========================================================================
  if (myGender === 'male') {
    return (
      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.content}
      >
        <View style={styles.titleRow}>
          <Calendar color={colors.headerText} size={20} />
          <Text style={[styles.screenTitle, { color: colors.headerText }]}>Mwezi Care</Text>
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            style={[styles.iconCircle, { borderColor: colors.border, backgroundColor: colors.cardBg }]}
            onPress={openSafetyMode}
          >
            <EyeOff color={colors.subText} size={15} />
          </TouchableOpacity>
          {storedPin ? (
            <TouchableOpacity
              style={[styles.iconCircle, { borderColor: colors.border, backgroundColor: colors.cardBg }]}
              onPress={() => setLocked(true)}
            >
              <Lock color={colors.subText} size={15} />
            </TouchableOpacity>
          ) : null}
        </View>
        <Text style={[styles.screenSub, { color: colors.subText }]}>
          {lang === 'sw'
            ? 'Wewe ni mwanaume. Huna hedhi, kwa hiyo hakuna kalenda ya hedhi kwako.'
            : 'You are male. You have no periods, so there is no period calendar for you.'}
        </Text>

        <View style={[styles.segment, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <TouchableOpacity style={[styles.segmentBtn, { backgroundColor: colors.primary }]} onPress={() => {}}>
            <User color="#FFF" size={14} />
            <Text style={[styles.segmentText, { color: '#FFF' }]}>
              {lang === 'sw' ? 'Yangu' : 'My Care'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.segmentBtn} onPress={() => setView('partner')}>
            <Eye color={colors.subText} size={14} />
            <Text style={[styles.segmentText, { color: colors.subText }]}>
              {lang === 'sw' ? 'Mpenzi' : 'Partner View'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[card, { marginTop: 12 }]}>
          <Text style={[styles.cardTitle, { color: colors.inputText }]}>
            {lang === 'sw' ? 'Hakuna hedhi ya kurekodi' : 'No periods to log'}
          </Text>
          <Text style={[styles.body, { color: colors.subText }]}>
            {lang === 'sw'
              ? 'Mwezi Care huhifadhi hedhi kwa wanawake pekee. Wewe kama mwanaume hurekodi hedhi. Nenda kwenye Partner View kuona kile mpenzi wako anachoshariki.'
              : 'Mwezi Care logs periods for female partners only. As a male you do not log a period. Go to Partner View to see what your partner chooses to share.'}
          </Text>
          <Text style={[styles.tiny, { color: colors.subText, marginTop: 8 }]}>
            {lang === 'sw'
              ? 'Jinsia huchaguliwa mwanzoni kabisa, wakati wa kufungua au kujiunga na space.'
              : 'Gender is chosen at the start, when you create or join a space.'}
          </Text>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 12 }]}
            onPress={() => setView('partner')}
          >
            <Text style={styles.primaryBtnText}>
              {lang === 'sw' ? 'Fungua Partner View' : 'Open Partner View'}
            </Text>
          </TouchableOpacity>
        </View>
        {renderPrivacyCard()}

      </ScrollView>
    );
  }

  // =========================================================================
  // MY CARE
  // =========================================================================
  const tabs: { key: Tab; label: string }[] = [
    { key: 'calendar', label: lang === 'sw' ? 'Kalenda' : 'Calendar' },
    { key: 'log', label: lang === 'sw' ? 'Leo' : 'Today' },
    { key: 'insights', label: lang === 'sw' ? 'Ufahamu' : 'Insights' },
    { key: 'journal', label: lang === 'sw' ? 'Shajara' : 'Journal' },
    { key: 'learn', label: lang === 'sw' ? 'Jifunze' : 'Learn' },
    { key: 'sos', label: 'SOS' },
  ];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* Header */}
      <View style={styles.titleRow}>
        <Calendar color={colors.headerText} size={20} />
        <Text style={[styles.screenTitle, { color: colors.headerText }]}>Mwezi Care</Text>
        <View style={{ flex: 1 }} />
        <TouchableOpacity
          style={[styles.iconCircle, { borderColor: colors.border, backgroundColor: colors.cardBg }]}
          onPress={openSafetyMode}
        >
          <EyeOff color={colors.subText} size={15} />
        </TouchableOpacity>
        {storedPin ? (
          <TouchableOpacity
            style={[styles.iconCircle, { borderColor: colors.border, backgroundColor: colors.cardBg }]}
            onPress={() => setLocked(true)}
          >
            <Lock color={colors.subText} size={15} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={[styles.langBtn, { borderColor: colors.border, backgroundColor: colors.cardBg }]}
          onPress={() => saveProfile({ lang: lang === 'en' ? 'sw' : 'en' })}
        >
          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '800' }}>
            {lang === 'en' ? 'EN · SW' : 'SW · EN'}
          </Text>
        </TouchableOpacity>
      </View>
      <Text style={[styles.screenSub, { color: colors.subText }]}>
        {lang === 'sw'
          ? 'Kalenda, dalili na ufahamu. Data yako ni yako; unachagua kushiriki nini.'
          : 'Calendar, symptoms and insights. Your data is yours; you choose what to share.'}
      </Text>

      <View style={[styles.segment, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <TouchableOpacity
          style={[styles.segmentBtn, view === 'her' && { backgroundColor: colors.primary }]}
          onPress={() => setView('her')}
        >
          <User color={view === 'her' ? '#FFF' : colors.subText} size={14} />
          <Text style={[styles.segmentText, { color: view === 'her' ? '#FFF' : colors.subText }]}>
            {lang === 'sw' ? 'Yangu' : 'My Care'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segmentBtn, partnerView && { backgroundColor: colors.primary }]}
          onPress={() => setView('partner')}
        >
          <Eye color={partnerView ? '#FFF' : colors.subText} size={14} />
          <Text style={[styles.segmentText, { color: partnerView ? '#FFF' : colors.subText }]}>
            {lang === 'sw' ? 'Mpenzi' : 'Partner View'}
          </Text>
        </TouchableOpacity>
      </View>

      {!loaded ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <>
          {/* Tabs (horizontal) */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {tabs.map((t) => {
                const active = tab === t.key;
                return (
                  <TouchableOpacity
                    key={t.key}
                    style={[
                      styles.tabChip,
                      {
                        backgroundColor: active ? colors.primary : colors.cardBg,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setTab(t.key)}
                  >
                    <Text style={{ color: active ? '#FFF' : colors.subText, fontSize: 12, fontWeight: '800' }}>
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          {reminder && (
            <View
              style={[
                card,
                { marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderColor: colors.primary },
              ]}
            >
              <Bell color={colors.primary} size={18} />
              <Text style={[styles.body, { color: colors.inputText, flex: 1 }]}>{reminder}</Text>
            </View>
          )}

          {/* ===================== CALENDAR ===================== */}
          {tab === 'calendar' && (
            <View>
              <View style={[card, { marginTop: 12 }]}>
                <View style={styles.calHeader}>
                  <TouchableOpacity
                    style={[styles.navBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
                    onPress={() => shiftMonth(-1)}
                  >
                    <ChevronLeft color={colors.inputText} size={18} />
                  </TouchableOpacity>
                  <View style={{ alignItems: 'center', flex: 1 }}>
                    <Text style={[styles.calMonth, { color: colors.headerText }]}>{monthLabel}</Text>
                    <Text style={[styles.tiny, { color: colors.subText }]}>
                      {lang === 'sw' ? 'Chagua mwezi' : 'Choose month'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.navBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
                    onPress={() => shiftMonth(1)}
                  >
                    <ChevronRight color={colors.inputText} size={18} />
                  </TouchableOpacity>
                </View>

                {/* Month chips Jan - Dec */}
                <View style={styles.monthGrid}>
                  {Mw.MONTHS.map((m, idx) => {
                    const active = idx === calMonth;
                    return (
                      <TouchableOpacity
                        key={m.short}
                        style={[
                          styles.monthChip,
                          {
                            backgroundColor: active ? colors.primary : colors.background,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                        onPress={() => setCalMonth(idx)}
                      >
                        <Text
                          style={{
                            color: active ? '#FFF' : colors.subText,
                            fontSize: 10,
                            fontWeight: '800',
                          }}
                        >
                          {lang === 'sw' ? m.sw : m.short}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Year selector */}
                <View style={styles.yearRow}>
                  <TouchableOpacity
                    style={[styles.navBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
                    onPress={() => setCalYear((y) => y - 1)}
                  >
                    <ChevronLeft color={colors.inputText} size={18} />
                  </TouchableOpacity>
                  <Text style={[styles.yearText, { color: colors.inputText }]}>{calYear}</Text>
                  <TouchableOpacity
                    style={[styles.navBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
                    onPress={() => setCalYear((y) => y + 1)}
                  >
                    <ChevronRight color={colors.inputText} size={18} />
                  </TouchableOpacity>
                </View>

                {/* Weekdays */}
                <View style={styles.weekRow}>
                  {weekdays.map((w) => (
                    <Text key={w} style={[styles.weekDay, { color: colors.subText }]}>
                      {w}
                    </Text>
                  ))}
                </View>

                {/* Days */}
                <View style={styles.daysGrid}>
                  {cells.map((dateStr, idx) => {
                    if (!dateStr) {
                      return <View key={`empty-${idx}`} style={styles.dayCell} />;
                    }
                    const isToday = dateStr === today;
                    const isSelected = dateStr === selectedDay;
                    const isLoggedPeriod = loggedPeriodDays.has(dateStr);
                    const isPredicted = predictedPeriodRange.has(dateStr);
                    const isFertile = fertileRange.has(dateStr);
                    let bg = 'transparent';
                    if (isLoggedPeriod) bg = '#E53E3E';
                    else if (isPredicted) bg = '#FEB2B2';
                    else if (isFertile) bg = '#9AE6B4';
                    return (
                      <TouchableOpacity
                        key={dateStr}
                        style={[
                          styles.dayCell,
                          styles.dayCircle,
                          {
                            backgroundColor: bg,
                            borderColor: isSelected ? colors.primary : isToday ? colors.primary : 'transparent',
                            borderWidth: isSelected ? 2 : isToday ? 1 : 0,
                          },
                        ]}
                        onPress={() => setSelectedDay(dateStr)}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: isToday || isSelected ? '900' : '600',
                            color: isLoggedPeriod
                              ? '#FFF'
                              : isPredicted
                              ? '#742A2A'
                              : isFertile
                              ? '#22543D'
                              : colors.inputText,
                          }}
                        >
                          {Number(dateStr.slice(8, 10))}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Legend */}
                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: '#E53E3E' }]} />
                    <Text style={[styles.tiny, { color: colors.subText }]}>
                      {lang === 'sw' ? 'Hedhi iliyorekodiwa' : 'Logged period'}
                    </Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: '#FEB2B2' }]} />
                    <Text style={[styles.tiny, { color: colors.subText }]}>
                      {lang === 'sw' ? 'Wigo wa hedhi' : 'Predicted window'}
                    </Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: '#9AE6B4' }]} />
                    <Text style={[styles.tiny, { color: colors.subText }]}>
                      {lang === 'sw' ? 'Uwezekano wa uzazi' : 'Fertile estimate'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Summary */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Muhtasari' : 'Summary'}
                </Text>
                {pred ? (
                  <>
                    <Text style={[styles.bigText, { color: colors.primary }]}>
                      {lang === 'sw'
                        ? `Siku ${pred.dayOfCycle} ya mzunguko`
                        : `Day ${pred.dayOfCycle} of your cycle`}
                    </Text>
                    <Text style={[styles.body, { color: colors.subText }]}>{pred.phase.name}</Text>
                    <Text style={[styles.body, { color: colors.inputText, fontWeight: '700' }]}>
                      {Mw.periodWindowText(pred, lang)}
                    </Text>
                    <Text style={[styles.body, { color: colors.subText }]}>
                      {lang === 'sw'
                        ? `Mzunguko wa wastani: siku ${pred.avgCycle}. Wigo: ±${pred.spread} siku.`
                        : `Average cycle: ${pred.avgCycle} days. Range: ±${pred.spread} days.`}
                    </Text>
                    <Text style={[styles.tiny, { color: colors.subText }]}>
                      {lang === 'sw'
                        ? 'Utabiri ni makadirio tu. Mizunguko isiyo kawaida haiwezi kutarajiwa kwa siku moja.'
                        : 'Predictions are estimates only. Irregular cycles cannot be predicted to one exact day.'}
                    </Text>
                  </>
                ) : (
                  <Text style={[styles.body, { color: colors.subText }]}>
                    {lang === 'sw'
                      ? 'Bado hakuna data ya hedhi. Chagua siku kwenye kalenda na ubonyeze "Hedhi ilianza".'
                      : 'No period data yet. Tap a day on the calendar and press "Period started".'}
                  </Text>
                )}
              </View>

              {/* Selected day actions */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Siku iliyochaguliwa: ' : 'Selected day: '}
                  {Mw.fmtShort(selectedDay, lang)}
                </Text>
                {selectedLog.symptoms.length > 0 || selectedLog.mood || selectedLog.flow ? (
                  <Text style={[styles.body, { color: colors.subText }]}>
                    {selectedLog.symptoms.map((s) => Mw.symptomLabel(s, lang)).join(', ')}
                    {selectedLog.mood ? ` · ${Mw.moodLabel(selectedLog.mood, lang)}` : ''}
                  </Text>
                ) : (
                  <Text style={[styles.tiny, { color: colors.subText }]}>
                    {lang === 'sw' ? 'Hakuna kumbukumbu ya siku hii.' : 'No log for this day.'}
                  </Text>
                )}

                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: '#E53E3E', flex: 1 }]}
                    onPress={() => startPeriod(selectedDay)}
                  >
                    <Text style={styles.primaryBtnText}>
                      {lang === 'sw' ? 'Hedhi ilianza' : 'Period started'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: colors.border, flex: 1 }]}
                    onPress={() => endPeriod(selectedDay)}
                  >
                    <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 12 }}>
                      {lang === 'sw' ? 'Hedhi iliisha' : 'Period ended'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {selectedPeriodHere && (
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: '#E53E3E', marginTop: 8 }]}
                    onPress={() => removePeriod(selectedPeriodHere.startDate)}
                  >
                    <Text style={{ color: '#E53E3E', fontWeight: '800', fontSize: 12 }}>
                      {lang === 'sw' ? 'Ondoa kumbukumbu ya hedhi' : 'Remove this period start'}
                    </Text>
                  </TouchableOpacity>
                )}
                {!selectedPeriodHere && selectedPeriodEndHere && (
                  <Text style={[styles.tiny, { color: colors.subText, marginTop: 6 }]}>
                    {lang === 'sw' ? 'Hedhi iliisha siku hii.' : 'Period ended on this day.'}
                  </Text>
                )}

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 8 }]}
                  onPress={() => {
                    setLogDate(selectedDay);
                    setTab('log');
                  }}
                >
                  <Text style={styles.primaryBtnText}>
                    {lang === 'sw' ? 'Rekodi dalili za siku hii' : 'Log this day'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Period history */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Historia ya hedhi' : 'Period history'}
                </Text>
                {sortedPeriods.length === 0 ? (
                  <Text style={[styles.tiny, { color: colors.subText }]}>
                    {lang === 'sw' ? 'Hakuna bado.' : 'None yet.'}
                  </Text>
                ) : (
                  sortedPeriods.slice(0, 8).map((p) => {
                    const len = p.endDate
                      ? Mw.daysDiff(Mw.parseDate(p.startDate), Mw.parseDate(p.endDate)) + 1
                      : null;
                    return (
                      <View key={p.startDate} style={styles.historyRow}>
                        <Text style={[styles.body, { color: colors.inputText }]}>
                          {Mw.fmtShort(p.startDate, lang)}
                          {p.endDate ? ` → ${Mw.fmtShort(p.endDate, lang)}` : ''}
                          {len ? ` (${len}d)` : ''}
                        </Text>
                        <TouchableOpacity onPress={() => removePeriod(p.startDate)}>
                          <Text style={{ color: '#E53E3E', fontSize: 11, fontWeight: '700' }}>
                            {lang === 'sw' ? 'Ondoa' : 'Remove'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })
                )}
              </View>
            </View>
          )}

          {/* ===================== TODAY LOG ===================== */}
          {tab === 'log' && (
            <View>
              <View style={[card, { marginTop: 12 }]}>
                <View style={styles.calHeader}>
                  <TouchableOpacity
                    style={[styles.navBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
                    onPress={() => setLogDate(Mw.addDays(logDate, -1))}
                  >
                    <ChevronLeft color={colors.inputText} size={18} />
                  </TouchableOpacity>
                  <View style={{ alignItems: 'center', flex: 1 }}>
                    <Text style={[styles.calMonth, { color: colors.headerText }]}>
                      {Mw.fmtShort(logDate, lang)}
                    </Text>
                    <Text style={[styles.tiny, { color: colors.subText }]}>
                      {logDate === today
                        ? lang === 'sw' ? 'Leo' : 'Today'
                        : lang === 'sw' ? 'Siku iliyochaguliwa' : 'Selected day'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.navBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
                    onPress={() => setLogDate(Mw.addDays(logDate, 1))}
                  >
                    <ChevronRight color={colors.inputText} size={18} />
                  </TouchableOpacity>
                </View>

                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Nahisi nini? (dalili)' : 'How do I feel? (symptoms)'}
                </Text>
                <View style={styles.chipWrap}>
                  {Mw.SYMPTOMS.map((s) => {
                    const active = logFor(logDate).symptoms.includes(s.key);
                    return (
                      <TouchableOpacity
                        key={s.key}
                        style={chip(active)}
                        onPress={() => toggleSymptom(logDate, s.key)}
                      >
                        <Text style={chipText(active)}>
                          {s.emoji} {lang === 'sw' ? s.sw : s.en}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Hisia (mood)' : 'Mood'}
                </Text>
                <View style={styles.chipWrap}>
                  {Mw.MOODS.map((m) => {
                    const active = logFor(logDate).mood === m.key;
                    return (
                      <TouchableOpacity
                        key={m.key}
                        style={chip(active)}
                        onPress={() => saveLog(logDate, { mood: active ? '' : m.key })}
                      >
                        <Text style={chipText(active)}>
                          {m.emoji} {lang === 'sw' ? m.sw : m.en}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Nguvu (energy)' : 'Energy'}
                </Text>
                <View style={styles.chipWrap}>
                  {Mw.ENERGIES.map((e) => {
                    const active = logFor(logDate).energy === e.key;
                    return (
                      <TouchableOpacity
                        key={e.key}
                        style={chip(active)}
                        onPress={() => saveLog(logDate, { energy: active ? undefined : e.key })}
                      >
                        <Text style={chipText(active)}>{lang === 'sw' ? e.sw : e.en}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Kiwango cha damu' : 'Flow'}
                </Text>
                <View style={styles.chipWrap}>
                  {Mw.FLOWS.map((f) => {
                    const active = logFor(logDate).flow === f.key;
                    return (
                      <TouchableOpacity
                        key={f.key}
                        style={chip(active)}
                        onPress={() => saveLog(logDate, { flow: active ? undefined : f.key })}
                      >
                        <Text style={chipText(active)}>{lang === 'sw' ? f.sw : f.en}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Maumivu' : 'Pain'}
                </Text>
                <View style={styles.chipWrap}>
                  {Mw.PAINS.map((p) => {
                    const active = logFor(logDate).pain === p.key;
                    return (
                      <TouchableOpacity
                        key={p.key}
                        style={chip(active)}
                        onPress={() => saveLog(logDate, { pain: active ? undefined : p.key })}
                      >
                        <Text style={chipText(active)}>{lang === 'sw' ? p.sw : p.en}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {logFor(logDate).pain === 'severe' && (
                  <Text style={[styles.warnText, { color: '#B7791F' }]}>
                    {lang === 'sw'
                      ? 'Maumivu makali yanayorudi: tafadhali muone daktari.'
                      : 'Severe pain that repeats: please see a doctor.'}
                  </Text>
                )}
              </View>

              {/* Ovulation signals */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Dalili za ovulation' : 'Ovulation signals'}
                </Text>
                <Text style={[styles.tiny, { color: colors.subText, marginBottom: 6 }]}>
                  {lang === 'sw'
                    ? 'Hiari. Hizi husaidia hasa kama mzunguko si wa kawaida. Kalenda peke yake mara nyingi hukosea.'
                    : 'Optional. These help most when cycles are irregular. A calendar alone is often wrong.'}
                </Text>

                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Mucus (ute wa uke)' : 'Cervical mucus'}
                </Text>
                <View style={styles.chipWrap}>
                  {Mw.MUCUS.map((m) => {
                    const active = logFor(logDate).mucus === m.key;
                    return (
                      <TouchableOpacity
                        key={m.key}
                        style={chip(active)}
                        onPress={() => saveLog(logDate, { mucus: active ? undefined : m.key })}
                      >
                        <Text style={chipText(active)}>{lang === 'sw' ? m.sw : m.en}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Kipimo cha LH (strip)' : 'LH strip'}
                </Text>
                <View style={styles.chipWrap}>
                  {(['negative', 'positive'] as const).map((v) => {
                    const active = logFor(logDate).lh === v;
                    return (
                      <TouchableOpacity
                        key={v}
                        style={chip(active)}
                        onPress={() => saveLog(logDate, { lh: active ? undefined : v })}
                      >
                        <Text style={chipText(active)}>
                          {v === 'positive'
                            ? lang === 'sw' ? 'Chanya' : 'Positive'
                            : lang === 'sw' ? 'Hasi' : 'Negative'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Joto la mwili (BBT °C)' : 'Temperature (BBT °C)'}
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      color: colors.inputText,
                    },
                  ]}
                  placeholder="e.g. 36.5"
                  placeholderTextColor={colors.subText}
                  keyboardType="decimal-pad"
                  value={logFor(logDate).bbt || ''}
                  onChangeText={(t) => saveLog(logDate, { bbt: t })}
                />

                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Noti fupi' : 'Short note'}
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      color: colors.inputText,
                    },
                  ]}
                  placeholder={lang === 'sw' ? 'Kitu kingine chochote...' : 'Anything else about today...'}
                  placeholderTextColor={colors.subText}
                  value={logFor(logDate).note || ''}
                  onChangeText={(t) => saveLog(logDate, { note: t })}
                  multiline
                />

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 4 }]}
                  onPress={() => {
                    startPeriod(logDate);
                    if (logDate !== today) setTab('calendar');
                  }}
                >
                  <Text style={styles.primaryBtnText}>
                    {lang === 'sw' ? 'Hedhi ilianza siku hii' : 'Period started on this day'}
                  </Text>
                </TouchableOpacity>
                <Text style={[styles.tiny, { color: colors.subText, marginTop: 8, textAlign: 'center' }]}>
                  {lang === 'sw'
                    ? 'Dalili husawazishwa mara moja kwenye kifaa chako.'
                    : 'Changes save automatically and sync with your space.'}
                </Text>
              </View>
            </View>
          )}

          {/* ===================== INSIGHTS ===================== */}
          {tab === 'insights' && (
            <View>
              {/* Range prediction */}
              <View style={[card, { marginTop: 12 }]}>
                <View style={styles.titleRow}>
                  <Sparkles color={colors.primary} size={16} />
                  <Text style={[styles.cardTitle, { color: colors.inputText, marginBottom: 0 }]}>
                    {lang === 'sw' ? 'Utabiri wa wigo' : 'Range prediction'}
                  </Text>
                </View>
                {pred ? (
                  <>
                    <Text style={[styles.bigText, { color: colors.primary }]}>
                      {Mw.periodWindowText(pred, lang)}
                    </Text>
                    <Text style={[styles.body, { color: colors.subText }]}>
                      {lang === 'sw'
                        ? `Uwezekano wa siku za uzazi: ${Mw.fmtShort(pred.fertileLow, 'sw')} – ${Mw.fmtShort(pred.fertileHigh, 'sw')} (makadirio).`
                        : `Estimated fertile window: ${Mw.fmtShort(pred.fertileLow, 'en')} – ${Mw.fmtShort(pred.fertileHigh, 'en')}.`}
                    </Text>
                    <Text style={[styles.tiny, { color: colors.subText }]}>
                      {lang === 'sw'
                        ? 'Hii ni makadirio, si tarehe kamili. Ovulation huwa karibu siku 14 kabla ya hedhi inayofuata.'
                        : 'This is an estimate, not an exact day. Ovulation is about 14 days before the next period.'}
                    </Text>
                  </>
                ) : (
                  <Text style={[styles.body, { color: colors.subText }]}>
                    {lang === 'sw'
                      ? 'Rekodi siku ya kwanza ya hedhi ili kupata utabiri.'
                      : 'Log a period start day to get a prediction.'}
                  </Text>
                )}
              </View>

              {/* Phase card */}
              {pred && (
                <View style={[card, { marginTop: 12 }]}>
                  <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                    {lang === 'sw' ? 'Kadi ya awamu' : 'Phase card'}
                  </Text>
                  <Text style={[styles.bigText, { color: colors.primary }]}>{pred.phase.name}</Text>
                  <Text style={[styles.body, { color: colors.subText }]}>{pred.phase.tip}</Text>
                </View>
              )}

              {/* Life stage */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Hatua ya maisha' : 'Life stage mode'}
                </Text>
                <View style={styles.chipWrap}>
                  {Mw.LIFE_STAGES.map((s) => {
                    const active = profile.lifeStage === s.key;
                    return (
                      <TouchableOpacity
                        key={s.key}
                        style={chip(active)}
                        onPress={() => saveProfile({ lifeStage: s.key })}
                      >
                        <Text style={chipText(active)}>{lang === 'sw' ? s.sw : s.en}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={[styles.tiny, { color: colors.subText }]}>
                  {(() => {
                    const s = Mw.LIFE_STAGES.find((x) => x.key === profile.lifeStage);
                    return s ? (lang === 'sw' ? s.noteSw : s.note) : '';
                  })()}
                </Text>
                <View style={styles.btnRow}>
                  <Text style={[styles.miniLabel, { color: colors.inputText, marginTop: 4 }]}>
                    {lang === 'sw' ? `Mzunguko wa kawaida: siku ${profile.cycleLength}` : `Usual cycle: ${profile.cycleLength} days`}
                  </Text>
                </View>
                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: colors.border, paddingHorizontal: 12 }]}
                    onPress={() => saveProfile({ cycleLength: Math.max(21, profile.cycleLength - 1) })}
                  >
                    <Text style={{ color: colors.inputText, fontWeight: '800' }}>-</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: colors.border, paddingHorizontal: 12 }]}
                    onPress={() => saveProfile({ cycleLength: Math.min(45, profile.cycleLength + 1) })}
                  >
                    <Text style={{ color: colors.inputText, fontWeight: '800' }}>+</Text>
                  </TouchableOpacity>
                  <Text style={[styles.miniLabel, { color: colors.inputText, marginLeft: 6 }]}>
                    {lang === 'sw' ? `Hedhi: siku ${profile.periodLength}` : `Period length: ${profile.periodLength} days`}
                  </Text>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: colors.border, paddingHorizontal: 12, marginLeft: 8 }]}
                    onPress={() => saveProfile({ periodLength: Math.max(2, profile.periodLength - 1) })}
                  >
                    <Text style={{ color: colors.inputText, fontWeight: '800' }}>-</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: colors.border, paddingHorizontal: 12 }]}
                    onPress={() => saveProfile({ periodLength: Math.min(10, profile.periodLength + 1) })}
                  >
                    <Text style={{ color: colors.inputText, fontWeight: '800' }}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Trying / avoiding */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Kutaka au kuepuka mimba' : 'Trying / avoiding pregnancy'}
                </Text>
                <View style={styles.chipWrap}>
                  {([
                    { key: 'none', en: 'Not tracking', sw: 'Sifuatilii' },
                    { key: 'trying', en: 'Trying to conceive', sw: 'Kutaka mtoto' },
                    { key: 'avoiding', en: 'Avoiding pregnancy', sw: 'Kuepuka mimba' },
                  ] as { key: Mw.MweziProfile['mode']; en: string; sw: string }[]).map((m) => {
                    const active = profile.mode === m.key;
                    return (
                      <TouchableOpacity
                        key={m.key}
                        style={chip(active)}
                        onPress={() => saveProfile({ mode: m.key })}
                      >
                        <Text style={chipText(active)}>{lang === 'sw' ? m.sw : m.en}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {profile.mode !== 'none' && (
                  <Text style={[styles.warnText, { color: '#B7791F' }]}>
                    {lang === 'sw'
                      ? 'Onyo la kweli: app hii si kinga kamili ya mimba na haithibitishi uzazi. Tumia kondomu au zungumza na kliniki.'
                      : 'Honest warning: this app is not perfect birth control and does not confirm fertility. Use condoms or talk to a clinic.'}
                  </Text>
                )}
              </View>

              {/* Symptom patterns */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Mifumo ya dalili' : 'Symptom patterns'}
                </Text>
                {patterns.length === 0 ? (
                  <Text style={[styles.tiny, { color: colors.subText }]}>
                    {lang === 'sw'
                      ? 'Rekodi dalili kwa siku chache na mizunguko 2+ ili kuona mifumo.'
                      : 'Log symptoms on a few days over 2+ cycles to see patterns.'}
                  </Text>
                ) : (
                  patterns.map((p) => (
                    <Text key={p} style={[styles.bullet, { color: colors.subText }]}>• {p}</Text>
                  ))
                )}
              </View>

              {/* Red flags */}
              <View
                style={[
                  card,
                  { marginTop: 12, borderColor: redFlags.length ? '#E53E3E' : colors.border },
                ]}
              >
                <View style={styles.titleRow}>
                  <AlertTriangle color={redFlags.length ? '#E53E3E' : colors.subText} size={16} />
                  <Text style={[styles.cardTitle, { color: colors.inputText, marginBottom: 0 }]}>
                    {lang === 'sw' ? 'Tahadhari za afya' : 'Health red flags'}
                  </Text>
                </View>
                {redFlags.length === 0 ? (
                  <Text style={[styles.tiny, { color: colors.subText }]}>
                    {lang === 'sw'
                      ? 'Hakuna tahadhari kwa sasa. App haitoi utambuzi.'
                      : 'No flags right now. This app never diagnoses.'}
                  </Text>
                ) : (
                  redFlags.map((f) => (
                    <Text key={f} style={[styles.warnText, { color: '#E53E3E' }]}>⚠ {f}</Text>
                  ))
                )}
                <Text style={[styles.tiny, { color: colors.subText }]}>
                  {Mw.emergencySharingNote(lang)}
                </Text>
              </View>

              {/* Doctor report */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Ripoti ya daktari' : 'Doctor report'}
                </Text>
                <Text style={[styles.body, { color: colors.subText }]}>
                  {lang === 'sw'
                    ? 'Muhtasari wa mizunguko, damu na dalili. Mpe daktari ili kupata msaada haraka.'
                    : 'A summary of cycles, flow and symptoms to show a doctor. It helps you get help faster.'}
                </Text>
                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: colors.primary, flex: 1 }]}
                    onPress={() => setShowReport((s) => !s)}
                  >
                    <Text style={styles.primaryBtnText}>
                      {showReport
                        ? lang === 'sw' ? 'Ficha ripoti' : 'Hide report'
                        : lang === 'sw' ? 'Ona ripoti' : 'View report'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: colors.border, flex: 1 }]}
                    onPress={shareReport}
                  >
                    <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 12 }}>
                      {lang === 'sw' ? 'Tuma / Share' : 'Share report'}
                    </Text>
                  </TouchableOpacity>
                </View>
                {showReport && (
                  <View style={[styles.reportBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                    <Text selectable style={{ color: colors.inputText, fontSize: 11, lineHeight: 17 }}>
                      {reportText}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* ===================== JOURNAL ===================== */}
          {tab === 'journal' && (
            <View>
              {/* New private note */}
              <View style={[card, { marginTop: 12 }]}>
                <View style={styles.titleRow}>
                  <Lock color={colors.primary} size={16} />
                  <Text style={[styles.cardTitle, { color: colors.inputText, marginBottom: 0 }]}>
                    {lang === 'sw' ? 'Shajara ya faragha' : 'Private journal'}
                  </Text>
                </View>
                <Text style={[styles.tiny, { color: colors.subText, marginTop: 4 }]}>
                  {lang === 'sw'
                    ? 'Hii ni yako tu. Hakuna anayeiona hadi ubonyeze "Share with partner".'
                    : 'Only you can see this. Nothing is shared unless you tap "Share with partner".'}
                </Text>

                <View style={styles.chipWrap}>
                  {Mw.MOODS.map((m) => {
                    const active = noteMood === m.key;
                    return (
                      <TouchableOpacity
                        key={m.key}
                        style={chip(active)}
                        onPress={() => setNoteMood(active ? '' : m.key)}
                      >
                        <Text style={chipText(active)}>
                          {m.emoji} {lang === 'sw' ? m.sw : m.en}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TextInput
                  style={[
                    styles.input,
                    styles.multiInput,
                    { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText },
                  ]}
                  placeholder={lang === 'sw' ? 'Andika hisia zako...' : 'Write your thoughts...'}
                  placeholderTextColor={colors.subText}
                  value={noteText}
                  onChangeText={setNoteText}
                  multiline
                />

                {/* Voice note: record a short private clip */}
                {noteAudio ? (
                  <View style={[styles.reportBox, { backgroundColor: colors.background, borderColor: colors.border, flexDirection: 'row', alignItems: 'center' }]}>
                    <Mic color={colors.primary} size={14} />
                    <Text style={{ color: colors.inputText, fontSize: 12, flex: 1, marginLeft: 6 }}>
                      {lang === 'sw' ? 'Sauti iko tayari' : 'Voice note ready'} · {noteAudio.dur}s
                    </Text>
                    <TouchableOpacity onPress={() => setNoteAudio(null)}>
                      <Trash2 color="#E53E3E" size={16} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[
                      styles.outlineBtn,
                      { borderColor: recorderState.isRecording ? '#E53E3E' : colors.border, marginBottom: 10 },
                    ]}
                    onPress={recorderState.isRecording ? stopVoiceNote : startVoiceNote}
                  >
                    {recorderState.isRecording ? (
                      <Square color="#E53E3E" size={14} />
                    ) : (
                      <Mic color={colors.primary} size={14} />
                    )}
                    <Text style={{ color: recorderState.isRecording ? '#E53E3E' : colors.primary, fontWeight: '800', fontSize: 12, marginLeft: 6 }}>
                      {recorderState.isRecording
                        ? `${lang === 'sw' ? 'Simamisha' : 'Stop recording'} (${Math.round((recorderState.durationMillis || 0) / 1000)}s)`
                        : lang === 'sw'
                        ? 'Rekodi sauti (hadi dakika 2)'
                        : 'Record voice note (up to 2 minutes)'}
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  onPress={saveJournalNote}
                >
                  <Text style={styles.primaryBtnText}>
                    {lang === 'sw' ? 'Hifadhi kwa faragha' : 'Save privately'}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Help me say this */}
              <View style={[card, { marginTop: 12 }]}>
                <View style={styles.titleRow}>
                  <Heart color={colors.primary} size={16} />
                  <Text style={[styles.cardTitle, { color: colors.inputText, marginBottom: 0 }]}>
                    {lang === 'sw' ? 'Nisaidie kusema' : 'Help me say this'}
                  </Text>
                </View>
                <Text style={[styles.tiny, { color: colors.subText, marginTop: 4 }]}>
                  {lang === 'sw'
                    ? 'Unapokosa maneno, hii hubadilisha hisia zako kuwa ujumbe wa utulivu.'
                    : 'When you cannot find the words, this turns your feelings into a calm message.'}
                </Text>
                <View style={styles.chipWrap}>
                  {Mw.FEELINGS.map((f) => {
                    const active = feeling === f.key;
                    return (
                      <TouchableOpacity
                        key={f.key}
                        style={chip(active)}
                        onPress={() => setFeeling(f.key)}
                      >
                        <Text style={chipText(active)}>{lang === 'sw' ? f.sw : f.en}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText },
                  ]}
                  placeholder={lang === 'sw' ? 'Unahitaji nini? (mf. mapumziko, msaada)' : 'What do you need? (e.g. quiet time, help)'}
                  placeholderTextColor={colors.subText}
                  value={needText}
                  onChangeText={setNeedText}
                />
                <TextInput
                  style={[
                    styles.input,
                    { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText },
                  ]}
                  placeholder={lang === 'sw' ? 'Ongeza maelezo (hiari)' : 'Add details (optional)'}
                  placeholderTextColor={colors.subText}
                  value={extraText}
                  onChangeText={setExtraText}
                />
                <View style={[styles.reportBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                  <Text style={{ color: colors.inputText, fontSize: 12, lineHeight: 18 }}>{composed}</Text>
                </View>
                <View style={styles.btnRow}>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: colors.primary, flex: 1 }]}
                    onPress={() => sendHelpMessage(composed)}
                  >
                    <Send color="#FFF" size={16} />
                    <Text style={[styles.primaryBtnText, { marginLeft: 6 }]}>
                      {lang === 'sw' ? 'Tuma kwenye Talk' : 'Send to Talk'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.outlineBtn, { borderColor: colors.border, flex: 1 }]}
                    onPress={() => {
                      setNoteText(composed);
                      Alert.alert(
                        lang === 'sw' ? 'Kwenye shajara' : 'In your journal box',
                        lang === 'sw'
                          ? 'Ujumbe umewekwa hapo juu. Bonyeza "Hifadhi kwa faragha".'
                          : 'The message is in the journal box above. Tap "Save privately".'
                      );
                    }}
                  >
                    <Text style={{ color: colors.inputText, fontWeight: '800', fontSize: 12 }}>
                      {lang === 'sw' ? 'Weka kwenye shajara' : 'Use in journal'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Own notes */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Noti zangu' : 'My notes'}
                </Text>
                {journal.length === 0 ? (
                  <Text style={[styles.tiny, { color: colors.subText }]}>
                    {lang === 'sw' ? 'Hakuna noti bado.' : 'No notes yet.'}
                  </Text>
                ) : (
                  journal.map((n) => (
                    <View key={n.id} style={[styles.noteBox, { borderColor: colors.border }]}>
                      {!!n.text && <Text style={[styles.body, { color: colors.inputText }]}>{n.text}</Text>}
                      {!!n.audioBase64 && (
                        <TouchableOpacity
                          style={[styles.outlineBtn, { borderColor: colors.border, alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 10, marginTop: 4 }]}
                          onPress={() => playVoiceNote(n)}
                        >
                          <Play color={colors.primary} size={13} />
                          <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 11, marginLeft: 5 }}>
                            {lang === 'sw' ? 'Sikiliza sauti' : 'Play voice note'}
                            {n.audioDur ? ` (${n.audioDur}s)` : ''}
                          </Text>
                        </TouchableOpacity>
                      )}
                      <Text style={[styles.tiny, { color: colors.subText, marginTop: 4 }]}>
                        {n.mood ? `${Mw.moodLabel(n.mood, lang)} · ` : ''}
                        {n.createdAt ? Mw.fmtShort(n.createdAt.slice(0, 10), lang) : ''}
                        {n.shared ? ` · ${lang === 'sw' ? 'imeshirikiwa' : 'shared with partner'}` : ` · ${lang === 'sw' ? 'faragha' : 'private'}`}
                      </Text>
                      <View style={styles.btnRow}>
                        <TouchableOpacity
                          style={[styles.outlineBtn, { borderColor: colors.border, flex: 1, paddingVertical: 8 }]}
                          onPress={() => shareJournalNote(n)}
                        >
                          <Share2 color={colors.primary} size={13} />
                          <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 11, marginLeft: 5 }}>
                            {n.shared
                              ? lang === 'sw' ? 'Acha kushiriki' : 'Stop sharing'
                              : lang === 'sw' ? 'Share na mpenzi' : 'Share with partner'}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.outlineBtn, { borderColor: '#E53E3E', paddingVertical: 8, paddingHorizontal: 12 }]}
                          onPress={() => deleteJournalNote(n)}
                        >
                          <Text style={{ color: '#E53E3E', fontWeight: '800', fontSize: 11 }}>
                            {lang === 'sw' ? 'Futa' : 'Delete'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </View>
          )}

          {/* ===================== LEARN ===================== */}
          {tab === 'learn' && (
            <View>
              {/* Share settings */}
              <View style={[card, { marginTop: 12 }]}>
                <View style={styles.titleRow}>
                  <Eye color={colors.primary} size={16} />
                  <Text style={[styles.cardTitle, { color: colors.inputText, marginBottom: 0 }]}>
                    {lang === 'sw' ? 'Share settings' : 'Share settings'}
                  </Text>
                </View>
                <Text style={[styles.tiny, { color: colors.subText, marginTop: 4 }]}>
                  {lang === 'sw'
                    ? 'Unachagua kitu kimoja kimoja anachoona mpenzi wako. Kwa kawaida haoni data yako, tips za jumla tu. Unaweza kuzima wakati wowote.'
                    : 'You choose item by item what your partner sees. By default he sees only general tips, not your data. You can turn any of it off at any time.'}
                </Text>
                {SHARE_ITEMS.map((it) => {
                  const on = profile.share[it.key];
                  return (
                    <TouchableOpacity
                      key={it.key}
                      style={[styles.shareRow, { borderColor: colors.border }]}
                      onPress={() => toggleShare(it.key)}
                    >
                      <Text style={[styles.body, { color: colors.inputText, flex: 1 }]}>
                        {lang === 'sw' ? it.sw : it.en}
                      </Text>
                      <View
                        style={[
                          styles.togglePill,
                          { backgroundColor: on ? '#27AE60' : colors.background, borderColor: colors.border },
                        ]}
                      >
                        <Text style={{ color: on ? '#FFF' : colors.subText, fontSize: 10, fontWeight: '800' }}>
                          {on ? (lang === 'sw' ? 'NDIYO' : 'ON') : lang === 'sw' ? 'HAPANA' : 'OFF'}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Education cards */}
              <Text style={[styles.sectionTitle, { color: colors.headerText, marginTop: 16 }]}>
                {lang === 'sw' ? 'Masomo mafupi' : 'Short lessons'}
              </Text>
              {Mw.EDUCATION_CARDS.map((c) => (
                <View key={c.title} style={[card, { marginTop: 10 }]}>
                  <View style={styles.titleRow}>
                    <BookOpen color={colors.primary} size={15} />
                    <Text style={[styles.cardTitle, { color: colors.inputText, marginBottom: 0, flex: 1 }]}>
                      {lang === 'sw' ? c.titleSw : c.title}
                    </Text>
                  </View>
                  <Text style={[styles.body, { color: colors.subText, marginTop: 6 }]}>
                    {lang === 'sw' ? c.bodySw : c.body}
                  </Text>
                </View>
              ))}

              {/* Health articles */}
              <Text style={[styles.sectionTitle, { color: colors.headerText, marginTop: 16 }]}>
                {lang === 'sw' ? 'Makala za afya' : 'Health articles'}
              </Text>
              {Mw.ARTICLES.map((a) => (
                <View key={a.title} style={[card, { marginTop: 10 }]}>
                  <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                    {lang === 'sw' ? a.titleSw : a.title}
                  </Text>
                  <Text style={[styles.body, { color: colors.subText }]}>
                    {lang === 'sw' ? a.bodySw : a.body}
                  </Text>
                </View>
              ))}

              {/* Supply tracker */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Pads na gharama' : 'Supply and cost tracker'}
                </Text>
                <View style={styles.historyRow}>
                  <Text style={[styles.body, { color: colors.inputText }]}>
                    {lang === 'sw' ? `Pads zilizobaki: ${profile.padsLeft}` : `Pads left: ${profile.padsLeft}`}
                  </Text>
                  <View style={styles.stepperRow}>
                    <TouchableOpacity
                      style={[styles.outlineBtn, { borderColor: colors.border, paddingVertical: 6, paddingHorizontal: 12 }]}
                      onPress={() => saveProfile({ padsLeft: Math.max(0, profile.padsLeft - 1) })}
                    >
                      <Text style={{ color: colors.inputText, fontWeight: '800' }}>-</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.outlineBtn, { borderColor: colors.border, paddingVertical: 6, paddingHorizontal: 12 }]}
                      onPress={() => saveProfile({ padsLeft: profile.padsLeft + 1 })}
                    >
                      <Text style={{ color: colors.inputText, fontWeight: '800' }}>+</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.outlineBtn, { borderColor: colors.border, paddingVertical: 6, paddingHorizontal: 10 }]}
                      onPress={() => saveProfile({ padsLeft: profile.padsLeft + 10 })}
                    >
                      <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 11 }}>
                        {lang === 'sw' ? '+1 pakiti' : '+1 pack'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
                {profile.padsLeft < 3 && (
                  <Text style={[styles.warnText, { color: '#B7791F' }]}>
                    {lang === 'sw'
                      ? 'Pads zinakaribia kuisha. Kumbuka kununua kabla ya hedhi.'
                      : 'Pads are low. Remember to restock before your period.'}
                  </Text>
                )}
                <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Gharama ya pakiti moja (KSh)' : 'Cost per pack (KSh)'}
                </Text>
                <View style={styles.btnRow}>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                        color: colors.inputText,
                        flex: 1,
                        marginBottom: 0,
                      },
                    ]}
                    placeholder="e.g. 150"
                    placeholderTextColor={colors.subText}
                    keyboardType="numeric"
                    value={packCostText}
                    onChangeText={setPackCostText}
                  />
                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: colors.primary, paddingHorizontal: 14 }]}
                    onPress={() => saveProfile({ packCost: Number(packCostText) || 0 })}
                  >
                    <Text style={styles.primaryBtnText}>{lang === 'sw' ? 'Hifadhi' : 'Save'}</Text>
                  </TouchableOpacity>
                </View>
                {profile.packCost > 0 && (
                  <Text style={[styles.tiny, { color: colors.subText }]}>
                    {lang === 'sw'
                      ? `Takribani KSh ${profile.packCost} kwa pakiti. Weka akiba kidogo kila wiki.`
                      : `About KSh ${profile.packCost} per pack. Try to save a little each week.`}
                  </Text>
                )}
              </View>

              {/* Clinic directory */}
              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Kliniki na gynecologist' : 'Clinic and gynaecologist directory'}
                </Text>
                <Text style={[styles.tiny, { color: colors.subText, marginBottom: 4 }]}>
                  {lang === 'sw'
                    ? 'Nambari za sampuli za Kenya. Piga simu kwanza kuthibitisha huduma.'
                    : 'Sample Kenya contacts. Call first to confirm services and cost.'}
                </Text>
                {Mw.CLINICS.map((c) => (
                  <View key={c.name} style={[styles.clinicRow, { borderColor: colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.body, { color: colors.inputText, fontWeight: '700' }]}>{c.name}</Text>
                      <Text style={[styles.tiny, { color: colors.subText }]}>{c.county} · {c.phone}</Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.outlineBtn, { borderColor: colors.border, paddingVertical: 6, paddingHorizontal: 10 }]}
                      onPress={() => Linking.openURL(`tel:${c.phone}`).catch(() => {})}
                    >
                      <PhoneCall color={colors.primary} size={14} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>

                {renderPrivacyCard()}
            </View>
          )}

          {/* ===================== SOS ===================== */}
          {tab === 'sos' && (
            <View>
              <View style={[card, { marginTop: 12, borderColor: '#E53E3E' }]}>
                <View style={styles.titleRow}>
                  <ShieldAlert color="#E53E3E" size={18} />
                  <Text style={[styles.cardTitle, { color: '#E53E3E', marginBottom: 0 }]}>
                    {lang === 'sw' ? 'SOS ya Mwezi Care' : 'Mwezi Care SOS'}
                  </Text>
                </View>
                <Text style={[styles.body, { color: colors.subText }]}>
                  {lang === 'sw'
                    ? 'Kama una maumivu makali au damu nyingi, pata msaada haraka. App haitoi utambuzi.'
                    : 'If you have severe pain or heavy bleeding, get help fast. This app does not diagnose.'}
                </Text>
                {Mw.RED_FLAG_GUIDE.map((g) => (
                  <View key={g.title} style={{ marginTop: 8 }}>
                    <Text style={[styles.miniLabel, { color: colors.inputText }]}>
                      {lang === 'sw' ? g.titleSw : g.title}
                    </Text>
                    <Text style={[styles.body, { color: colors.subText }]}>
                      {lang === 'sw' ? g.bodySw : g.body}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={[card, { marginTop: 12 }]}>
                <Text style={[styles.cardTitle, { color: colors.inputText }]}>
                  {lang === 'sw' ? 'Nambari za dharura' : 'Emergency numbers'}
                </Text>
                {Mw.EMERGENCY_NUMBERS.map((n) => (
                  <View key={n.number} style={[styles.clinicRow, { borderColor: colors.border }]}>
                    <Text style={[styles.body, { color: colors.inputText, flex: 1 }]}>
                      {n.name} · {n.number}
                    </Text>
                    <TouchableOpacity
                      style={[styles.outlineBtn, { borderColor: '#E53E3E', paddingVertical: 6, paddingHorizontal: 12 }]}
                      onPress={() => Linking.openURL(`tel:${n.number}`).catch(() => {})}
                    >
                      <Text style={{ color: '#E53E3E', fontWeight: '800', fontSize: 12 }}>
                        {lang === 'sw' ? 'Piga' : 'Call'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ))}
                {onOpenSos && (
                  <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: '#E53E3E', marginTop: 8 }]}
                    onPress={onOpenSos}
                  >
                    <Text style={styles.primaryBtnText}>
                      {lang === 'sw' ? 'Fungua SOS ya Mpenzi (GPS + WhatsApp)' : 'Open Mpenzi SOS (GPS + WhatsApp)'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingBox: { padding: 30, alignItems: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  screenTitle: { fontSize: 20, fontWeight: '800' },
  screenSub: { fontSize: 11, marginTop: 3 },
  langBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, borderWidth: 1 },
  iconCircle: { padding: 6, borderRadius: 14, borderWidth: 1, marginLeft: 4 },
  lockWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  lockTitle: { fontSize: 18, fontWeight: '800', marginTop: 10, marginBottom: 4 },
  pinInput: { textAlign: 'center', fontSize: 22, letterSpacing: 8, marginTop: 16 },
  segment: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    marginTop: 12,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    gap: 5,
  },
  segmentText: { fontSize: 12, fontWeight: '800' },
  tabChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, borderWidth: 1 },
  card: { padding: 14, borderRadius: 18, borderWidth: 1 },
  cardTitle: { fontSize: 14, fontWeight: '800', marginBottom: 8 },
  bigText: { fontSize: 15, fontWeight: '800', marginBottom: 4 },
  body: { fontSize: 12, lineHeight: 18 },
  bullet: { fontSize: 12, lineHeight: 18, marginTop: 3 },
  tiny: { fontSize: 10, lineHeight: 15, marginTop: 3 },
  miniLabel: { fontSize: 11, fontWeight: '800', marginTop: 10, marginBottom: 6 },
  warnText: { fontSize: 11, fontWeight: '700', lineHeight: 16, marginTop: 6 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 16, borderWidth: 1 },
  input: {
    width: '100%',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    fontSize: 13,
    marginBottom: 10,
  },
  multiInput: { minHeight: 70, textAlignVertical: 'top' },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginTop: 8,
  },
  primaryBtnText: { color: '#FFF', fontWeight: '800', fontSize: 12, textAlign: 'center' },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  linkBtn: { padding: 12, borderRadius: 12, borderWidth: 1, alignItems: 'center', marginTop: 14 },
  sectionTitle: { fontSize: 14, fontWeight: '800' },
  noteBox: { padding: 10, borderRadius: 12, borderWidth: 1, marginTop: 8 },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  togglePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, borderWidth: 1, marginLeft: 8 },
  clinicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: 8,
    flexWrap: 'wrap',
  },
  reportBox: { padding: 10, borderRadius: 12, borderWidth: 1, marginTop: 8 },

  // Calendar
  calHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: { padding: 7, borderRadius: 12, borderWidth: 1 },
  calMonth: { fontSize: 15, fontWeight: '800' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 10, justifyContent: 'center' },
  monthChip: {
    width: 40,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16, marginTop: 10 },
  yearText: { fontSize: 15, fontWeight: '900', minWidth: 54, textAlign: 'center' },
  weekRow: { flexDirection: 'row', marginTop: 12, marginBottom: 4 },
  weekDay: { width: '14.28%', textAlign: 'center', fontSize: 10, fontWeight: '800' },
  daysGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.28%', height: 34, alignItems: 'center', justifyContent: 'center' },
  dayCircle: { borderRadius: 17 },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
});
