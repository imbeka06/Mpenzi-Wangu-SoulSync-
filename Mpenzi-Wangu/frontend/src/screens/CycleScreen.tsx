import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { Calendar, Heart, Sparkles, CheckCircle2 } from 'lucide-react-native';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTheme } from '../context/ThemeContext';

const SYMPTOM_OPTIONS = [
  '🌸 Cramps',
  '☕ Cravings',
  '😴 Low Energy',
  '💖 Feeling Loving',
  '💫 Mood Swings',
  '💆 Headache',
];

const PHASES: { name: string; tip: string }[] = [
  {
    name: 'Menstrual Phase',
    tip: 'She may feel tired or crampy. Offer warmth, rest, water and extra care 💕',
  },
  {
    name: 'Follicular Phase',
    tip: 'Energy is rising! A great time for dates, walks and fun plans together 💕',
  },
  {
    name: 'Ovulation Window',
    tip: 'Mood and energy are usually high. Plan something special together 🌸',
  },
  {
    name: 'Luteal Phase',
    tip: 'Cravings or mood swings can happen. Be patient, listen and bring her favourite snacks 💕',
  },
];

const toDateString = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const parseDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const daysDiff = (from: Date, to: Date) => {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.floor((b - a) / 86400000);
};

const getPhase = (dayOfCycle: number) => {
  if (dayOfCycle <= 5) return PHASES[0];
  if (dayOfCycle <= 13) return PHASES[1];
  if (dayOfCycle <= 16) return PHASES[2];
  return PHASES[3];
};

export default function CycleScreen({
  coupleId,
  userId,
}: {
  coupleId: string;
  userId?: string;
}) {
  const { colors } = useTheme();
  const [lastPeriodDate, setLastPeriodDate] = useState('');
  const [cycleLength, setCycleLength] = useState(28);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const today = toDateString(new Date());

  // Live sync with partner through Firestore.
  useEffect(() => {
    if (!coupleId) return;
    const cycleRef = doc(db, 'couples', coupleId, 'cycle', 'current');
    const unsubscribe = onSnapshot(
      cycleRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (typeof data.lastPeriodDate === 'string') setLastPeriodDate(data.lastPeriodDate);
          if (typeof data.cycleLength === 'number') setCycleLength(data.cycleLength);
          if (Array.isArray(data.symptoms)) setSymptoms(data.symptoms);
        }
        setLoaded(true);
      },
      () => setLoaded(true)
    );
    return () => unsubscribe();
  }, [coupleId]);

  const dayOfCycle = useMemo(() => {
    if (!lastPeriodDate) return 0;
    const diff = daysDiff(parseDate(lastPeriodDate), parseDate(today));
    if (diff < 0) return 1;
    return (diff % cycleLength) + 1;
  }, [lastPeriodDate, cycleLength, today]);

  const phase = getPhase(dayOfCycle || 1);

  const toggleSymptom = (symptom: string) => {
    setSymptoms((prev) =>
      prev.includes(symptom) ? prev.filter((s) => s !== symptom) : [...prev, symptom]
    );
  };

  const shiftStartDate = (days: number) => {
    const base = lastPeriodDate ? parseDate(lastPeriodDate) : new Date();
    base.setDate(base.getDate() + days);
    setLastPeriodDate(toDateString(base));
  };

  const adjustCycleLength = (delta: number) => {
    setCycleLength((len) => Math.min(40, Math.max(21, len + delta)));
  };

  const handleSyncCycle = async () => {
    if (!coupleId) return;
    if (!lastPeriodDate) {
      Alert.alert('Set Start Date', 'Tap "Period started today" or adjust the start date first.');
      return;
    }
    setSaving(true);
    try {
      await setDoc(
        doc(db, 'couples', coupleId, 'cycle', 'current'),
        {
          lastPeriodDate,
          cycleLength,
          symptoms,
          updatedAt: new Date().toISOString(),
          updatedBy: userId || null,
        },
        { merge: true }
      );
      Alert.alert('Mwezi Care Synced 💕', 'Your partner can now see the cycle status.');
    } catch (e: any) {
      Alert.alert('Sync Error', e.message);
    } finally {
      setSaving(false);
    }
  };

  const startDateLabel = lastPeriodDate
    ? parseDate(lastPeriodDate).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Not set';

  const nextPeriodIn = lastPeriodDate
    ? Math.max(0, cycleLength - (dayOfCycle || 1) + 1)
    : 0;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <View style={[styles.headerCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <View style={styles.titleRow}>
          <Calendar color={colors.headerText} size={22} />
          <Text style={[styles.title, { color: colors.headerText }]}>Mwezi Care</Text>
        </View>
        <Text style={[styles.subtitle, { color: colors.subText }]}>
          Shared cycle tracking for you and your partner
        </Text>

        {loaded && lastPeriodDate ? (
          <View style={styles.progressContainer}>
            <View style={styles.progressRow}>
              <Text style={[styles.phaseTag, { color: colors.primary }]}>
                Day {dayOfCycle} of {cycleLength}
              </Text>
              <Text style={[styles.phaseName, { color: colors.subText }]}>{phase.name}</Text>
            </View>
            <View
              style={[
                styles.progressBarBackground,
                { backgroundColor: colors.background, borderColor: colors.border },
              ]}
            >
              <View
                style={[
                  styles.progressBarFill,
                  { backgroundColor: colors.primary, width: `${(dayOfCycle / cycleLength) * 100}%` },
                ]}
              />
            </View>
            <Text style={[styles.nextPeriodText, { color: colors.subText }]}>
              Next period in about {nextPeriodIn} day{nextPeriodIn === 1 ? '' : 's'}
            </Text>
          </View>
        ) : (
          <View style={[styles.emptyBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Text style={[styles.emptyText, { color: colors.subText }]}>
              {loaded
                ? 'No cycle data yet. Set the period start date to begin tracking.'
                : 'Loading cycle data...'}
            </Text>
          </View>
        )}
      </View>

      {/* Cycle dates and length controls */}
      <View style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <Text style={[styles.cardTitle, { color: colors.inputText }]}>Cycle Details</Text>

        <View style={styles.controlRow}>
          <Text style={[styles.controlLabel, { color: colors.subText }]}>Period started</Text>
          <View style={styles.stepperRow}>
            <TouchableOpacity
              style={[styles.stepBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
              onPress={() => shiftStartDate(-1)}
            >
              <Text style={[styles.stepText, { color: colors.inputText }]}>-1d</Text>
            </TouchableOpacity>
            <Text style={[styles.controlValue, { color: colors.inputText }]}>{startDateLabel}</Text>
            <TouchableOpacity
              style={[styles.stepBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
              onPress={() => shiftStartDate(1)}
            >
              <Text style={[styles.stepText, { color: colors.inputText }]}>+1d</Text>
            </TouchableOpacity>
          </View>
        </View>

        <TouchableOpacity
          style={[styles.todayBtn, { backgroundColor: colors.primary }]}
          onPress={() => setLastPeriodDate(today)}
        >
          <Text style={styles.todayBtnText}>Period started today</Text>
        </TouchableOpacity>

        <View style={styles.controlRow}>
          <Text style={[styles.controlLabel, { color: colors.subText }]}>Cycle length</Text>
          <View style={styles.stepperRow}>
            <TouchableOpacity
              style={[styles.stepBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
              onPress={() => adjustCycleLength(-1)}
            >
              <Text style={[styles.stepText, { color: colors.inputText }]}>-</Text>
            </TouchableOpacity>
            <Text style={[styles.controlValue, { color: colors.inputText }]}>{cycleLength} days</Text>
            <TouchableOpacity
              style={[styles.stepBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
              onPress={() => adjustCycleLength(1)}
            >
              <Text style={[styles.stepText, { color: colors.inputText }]}>+</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Partner empathy tip based on the real phase */}
      <View style={[styles.tipCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <View style={styles.tipHeader}>
          <Heart color={colors.primary} size={18} fill={colors.primary} />
          <Text style={[styles.tipTitle, { color: colors.inputText }]}>Partner Care Tip</Text>
        </View>
        <Text style={[styles.tipText, { color: colors.subText }]}>{phase.tip}</Text>
      </View>

      {/* Symptoms */}
      <View style={styles.section}>
        <View style={styles.sectionTitleRow}>
          <Sparkles color={colors.headerText} size={18} />
          <Text style={[styles.sectionTitle, { color: colors.inputText }]}>Log Today's Symptoms</Text>
        </View>
        <View style={styles.symptomGrid}>
          {SYMPTOM_OPTIONS.map((item) => {
            const isSelected = symptoms.includes(item);
            return (
              <TouchableOpacity
                key={item}
                style={[
                  styles.symptomChip,
                  {
                    backgroundColor: isSelected ? colors.primary : colors.cardBg,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}
                onPress={() => toggleSymptom(item)}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: isSelected ? '800' : '600',
                    color: isSelected ? '#FFF' : colors.inputText,
                  }}
                >
                  {item}
                </Text>
                {isSelected && <CheckCircle2 color="#FFF" size={15} style={{ marginLeft: 5 }} />}
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <TouchableOpacity
        style={[styles.syncBtn, { backgroundColor: colors.primary }, saving && { opacity: 0.7 }]}
        onPress={handleSyncCycle}
        disabled={saving}
      >
        <Text style={styles.syncBtnText}>{saving ? 'Syncing...' : 'Update & Sync With Partner 💕'}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  headerCard: { padding: 18, borderRadius: 20, borderWidth: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 20, fontWeight: '800' },
  subtitle: { fontSize: 12, marginTop: 3, marginBottom: 12 },
  progressContainer: { marginTop: 4 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  phaseTag: { fontSize: 13, fontWeight: '800' },
  phaseName: { fontSize: 12, fontWeight: '600' },
  progressBarBackground: { height: 8, borderRadius: 4, overflow: 'hidden', borderWidth: 1 },
  progressBarFill: { height: '100%', borderRadius: 4 },
  nextPeriodText: { fontSize: 11, marginTop: 8 },
  emptyBox: { padding: 14, borderRadius: 14, borderWidth: 1 },
  emptyText: { fontSize: 12, textAlign: 'center' },

  card: { padding: 16, borderRadius: 18, borderWidth: 1, marginTop: 12, gap: 12 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  controlRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  controlLabel: { fontSize: 12, fontWeight: '700' },
  stepperRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  stepText: { fontSize: 12, fontWeight: '800' },
  controlValue: { fontSize: 12, fontWeight: '700', minWidth: 82, textAlign: 'center' },
  todayBtn: { paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
  todayBtnText: { color: '#FFF', fontWeight: '800', fontSize: 13 },

  tipCard: { padding: 16, borderRadius: 18, marginTop: 12, borderWidth: 1, gap: 6 },
  tipHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tipTitle: { fontSize: 14, fontWeight: '700' },
  tipText: { fontSize: 12, fontStyle: 'italic', lineHeight: 18 },

  section: { marginTop: 18 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '700' },
  symptomGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  symptomChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  syncBtn: { padding: 16, borderRadius: 14, alignItems: 'center', marginTop: 24 },
  syncBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
});
