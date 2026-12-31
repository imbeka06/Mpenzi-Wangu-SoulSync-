// Mwezi Care: shared logic, prediction math and bilingual (English / Swahili) content.

export type Lang = 'en' | 'sw';
export type LifeStage =
  | 'regular'
  | 'irregular'
  | 'perimenopause'
  | 'postpartum'
  | 'birth_control'
  | 'teen'
  | 'no_period';
export type ShareKey = 'phase' | 'periodWindow' | 'symptoms' | 'mood' | 'energy' | 'flow';
export type FlowLevel = 'none' | 'light' | 'medium' | 'heavy';
export type PainLevel = 'none' | 'mild' | 'severe';
export type EnergyLevel = 'low' | 'medium' | 'high';

export interface ShareSettings {
  phase: boolean;
  periodWindow: boolean;
  symptoms: boolean;
  mood: boolean;
  energy: boolean;
  flow: boolean;
}

export interface MweziProfile {
  ownerId: string;
  lifeStage: LifeStage;
  cycleLength: number;
  periodLength: number;
  lang: Lang;
  share: ShareSettings;
  mode: 'none' | 'trying' | 'avoiding';
  padsLeft: number;
  packCost: number;
  updatedAt?: string;
}

export interface PeriodEntry {
  startDate: string;
  endDate?: string;
  flow?: FlowLevel;
}

export interface DayLog {
  date: string;
  symptoms: string[];
  mood?: string;
  energy?: EnergyLevel;
  flow?: FlowLevel;
  pain?: PainLevel;
  bbt?: string;
  lh?: 'negative' | 'positive';
  mucus?: string;
  note?: string;
}

export interface JournalNote {
  id: string;
  ownerId: string;
  text: string;
  mood?: string;
  shared?: boolean;
  sharedId?: string;
  createdAt: string;
  audioBase64?: string;
  audioExt?: string;
  audioDur?: number;
}

export interface SharedNote {
  id: string;
  ownerId: string;
  text: string;
  mood?: string;
  createdAt: string;
  audioBase64?: string;
  audioExt?: string;
  audioDur?: number;
}

export const DEFAULT_PROFILE: MweziProfile = {
  ownerId: '',
  lifeStage: 'regular',
  cycleLength: 28,
  periodLength: 5,
  lang: 'en',
  // By default the partner sees only general tips, not her data.
  share: {
    phase: false,
    periodWindow: false,
    symptoms: false,
    mood: false,
    energy: false,
    flow: false,
  },
  mode: 'none',
  padsLeft: 10,
  packCost: 0,
};

// ---- date helpers ---------------------------------------------------------

export const toDateString = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const parseDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y || 2000, (m || 1) - 1, d || 1);
};

export const daysDiff = (from: Date, to: Date) => {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.round((b - a) / 86400000);
};

export const addDays = (s: string, days: number) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + days);
  return toDateString(d);
};

export const fmtShort = (s: string, lang: Lang = 'en') => {
  const d = parseDate(s);
  return d.toLocaleDateString(lang === 'sw' ? 'sw-KE' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

export const MONTHS: { short: string; sw: string }[] = [
  { short: 'Jan', sw: 'Jan' },
  { short: 'Feb', sw: 'Feb' },
  { short: 'Mar', sw: 'Mac' },
  { short: 'Apr', sw: 'Apr' },
  { short: 'May', sw: 'Mei' },
  { short: 'Jun', sw: 'Jun' },
  { short: 'Jul', sw: 'Jul' },
  { short: 'Aug', sw: 'Ago' },
  { short: 'Sep', sw: 'Sep' },
  { short: 'Oct', sw: 'Okt' },
  { short: 'Nov', sw: 'Nov' },
  { short: 'Dec', sw: 'Des' },
];
export const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAYS_SW = ['Jtt', 'Jnn', 'Jtn', 'Alh', 'Iju', 'Jmo', 'Jpi'];

// ---- labels ---------------------------------------------------------------

export const SYMPTOMS: { key: string; en: string; sw: string; emoji: string }[] = [
  { key: 'cramps', en: 'Cramps', sw: 'Maumivu ya tumbo', emoji: '🌀' },
  { key: 'headache', en: 'Headache', sw: 'Kichwa kuuma', emoji: '🤕' },
  { key: 'bloating', en: 'Bloating', sw: 'Kuvimba', emoji: '🎈' },
  { key: 'cravings', en: 'Cravings', sw: 'Utashi wa chakula', emoji: '🍫' },
  { key: 'mood_swings', en: 'Mood swings', sw: 'Kubadilika hisia', emoji: '🌪️' },
  { key: 'low_energy', en: 'Low energy', sw: 'Nguvu kidogo', emoji: '🔋' },
  { key: 'tender_breasts', en: 'Tender breasts', sw: 'Matiti kuuma', emoji: '🌸' },
  { key: 'back_pain', en: 'Back pain', sw: 'Maumivu ya mgongo', emoji: '🧍' },
  { key: 'acne', en: 'Acne', sw: 'Chunusi', emoji: '🫧' },
  { key: 'nausea', en: 'Nausea', sw: 'Kichefuchefu', emoji: '🤢' },
];

export const MOODS: { key: string; en: string; sw: string; emoji: string }[] = [
  { key: 'happy', en: 'Happy', sw: 'Nimefurahi', emoji: '😊' },
  { key: 'calm', en: 'Calm', sw: 'Nimetulia', emoji: '😌' },
  { key: 'loved', en: 'Loved', sw: 'Napendwa', emoji: '🥰' },
  { key: 'low', en: 'Low', sw: 'Nimehuzunika', emoji: '😔' },
  { key: 'irritable', en: 'Irritable', sw: 'Nimekasirika', emoji: '😤' },
  { key: 'anxious', en: 'Anxious', sw: 'Nina wasiwasi', emoji: '😟' },
];

export const FLOWS: { key: FlowLevel; en: string; sw: string }[] = [
  { key: 'none', en: 'None', sw: 'Hakuna' },
  { key: 'light', en: 'Light', sw: 'Kidogo' },
  { key: 'medium', en: 'Medium', sw: 'Wastani' },
  { key: 'heavy', en: 'Heavy', sw: 'Nyingi' },
];

export const PAINS: { key: PainLevel; en: string; sw: string }[] = [
  { key: 'none', en: 'None', sw: 'Hakuna' },
  { key: 'mild', en: 'Mild', sw: 'Kidogo' },
  { key: 'severe', en: 'Severe', sw: 'Kali' },
];

export const ENERGIES: { key: EnergyLevel; en: string; sw: string }[] = [
  { key: 'low', en: 'Low', sw: 'Chini' },
  { key: 'medium', en: 'Medium', sw: 'Wastani' },
  { key: 'high', en: 'High', sw: 'Juu' },
];

export const MUCUS: { key: string; en: string; sw: string }[] = [
  { key: 'dry', en: 'Dry', sw: 'Kavu' },
  { key: 'sticky', en: 'Sticky', sw: 'Nata' },
  { key: 'creamy', en: 'Creamy', sw: 'Kama krimu' },
  { key: 'watery', en: 'Watery', sw: 'Maji' },
  { key: 'egg_white', en: 'Egg white', sw: 'Kama yai' },
];

export const LIFE_STAGES: { key: LifeStage; en: string; sw: string; note: string; noteSw: string }[] = [
  {
    key: 'regular',
    en: 'Regular',
    sw: 'Kawaida',
    note: 'Predictions use your own logged cycles.',
    noteSw: 'Utabiri hutumia mizunguko yako uliyoweka.',
  },
  {
    key: 'irregular',
    en: 'Irregular / PCOS',
    sw: 'Isiyo kawaida / PCOS',
    note: 'We use a wide range because cycles vary a lot.',
    noteSw: 'Tunatumia wigo mpana kwa sababu mizunguko hubadilika.',
  },
  {
    key: 'perimenopause',
    en: 'Perimenopause',
    sw: 'Perimenopause',
    note: 'Cycles can change a lot in this stage. Ranges are wider.',
    noteSw: 'Mizunguko hubadilika sana. Wigo ni mpana zaidi.',
  },
  {
    key: 'postpartum',
    en: 'After birth',
    sw: 'Baada ya kujifungua',
    note: 'Periods can return at different times after birth.',
    noteSw: 'Hedhi inaweza kurudi wakati tofauti baada ya kujifungua.',
  },
  {
    key: 'birth_control',
    en: 'On birth control',
    sw: 'Natumia uzazi wa mpango',
    note: 'Hormonal birth control can change or stop bleeding.',
    noteSw: 'Uzazi wa mpango hubadilisha au kusimamisha hedhi.',
  },
  {
    key: 'teen',
    en: 'Teen',
    sw: 'Kijana',
    note: 'Cycles are often irregular in the first years.',
    noteSw: 'Mizunguko huwa isiyo kawaida miaka ya kwanza.',
  },
  {
    key: 'no_period',
    en: 'No periods',
    sw: 'Hakuna hedhi',
    note: 'You can still log symptoms and see patterns.',
    noteSw: 'Bado unaweza kurekodi dalili na kuona mifumo.',
  },
];

export const labelOf = (
  list: { key: string; en: string; sw: string }[],
  key: string | undefined,
  lang: Lang
) => {
  if (!key) return '';
  const found = list.find((i) => i.key === key);
  return found ? (lang === 'sw' ? found.sw : found.en) : key;
};

export const symptomLabel = (key: string, lang: Lang) => {
  const s = SYMPTOMS.find((x) => x.key === key);
  if (!s) return key;
  return `${s.emoji} ${lang === 'sw' ? s.sw : s.en}`;
};

export const moodLabel = (key: string, lang: Lang) => {
  const m = MOODS.find((x) => x.key === key);
  if (!m) return key || '';
  return `${m.emoji} ${lang === 'sw' ? m.sw : m.en}`;
};

// ---- predictions ----------------------------------------------------------

export type PhaseKey = 'menstrual' | 'follicular' | 'ovulation' | 'luteal';

export interface PhaseInfo {
  key: PhaseKey;
  name: string;
  tip: string;
  help: string[];
  notSay: string;
}

const PHASE_TEXT: Record<PhaseKey, Record<Lang, PhaseInfo>> = {
  menstrual: {
    en: {
      key: 'menstrual',
      name: 'Menstrual phase',
      tip: 'She may feel tired, crampy or low. Warmth, rest, water and gentle care help a lot.',
      help: ['Make her a warm drink', 'Take over a chore or dinner', 'Ask what she needs before guessing'],
      notSay: 'Do not say "It is just your period" or "You are overreacting".',
    },
    sw: {
      key: 'menstrual',
      name: 'Awamu ya hedhi',
      tip: 'Anaweza kuchoka, kuwa na maumivu au huzuni. Joto, mapumziko, maji na upole husaidia sana.',
      help: ['Mpatie kinywaji cha moto', 'Fanya kazi ya nyumbani au kupika', 'Muulize anahitaji nini kabla ya kubashiri'],
      notSay: 'Usiseme "Ni hedhi tu" au "Unazidisha".',
    },
  },
  follicular: {
    en: {
      key: 'follicular',
      name: 'Follicular phase',
      tip: 'Energy often rises in this phase. It is a good time for plans, walks and dates.',
      help: ['Plan a walk or a date', 'Try something new together', 'Share plans for the week'],
      notSay: 'Do not assume she always has this energy every day.',
    },
    sw: {
      key: 'follicular',
      name: 'Awamu ya folikali',
      tip: 'Nguvu huongezeka kwa kawaida. Ni wakati mzuri wa mipango, matembezi na kuchill.',
      help: ['Panga matembezi au date', 'Jaribuni kitu kipya pamoja', 'Shirikiani mipango ya wiki'],
      notSay: 'Usidhani ana nguvu hizi kila siku.',
    },
  },
  ovulation: {
    en: {
      key: 'ovulation',
      name: 'Ovulation window',
      tip: 'Mood and energy are often high. This is an estimate, not an exact fertile day.',
      help: ['Plan something special', 'Be clear about baby plans if this matters to you', 'Give space if she tracks fertility signals'],
      notSay: 'Do not treat this window as perfect birth control or a sure time to conceive.',
    },
    sw: {
      key: 'ovulation',
      name: 'Kipindi cha ovulation',
      tip: 'Hisia na nguvu huwa juu. Hii ni makadirio, si siku kamili ya uzazi.',
      help: ['Panga kitu maalum', 'Zungumzieni mipango ya mtoto ikiwa ni muhimu', 'Mpe nafasi akifuatilia dalili za uzazi'],
      notSay: 'Usidhani kipindi hiki ni kinga kamili au uhakika wa kupata mtoto.',
    },
  },
  luteal: {
    en: {
      key: 'luteal',
      name: 'Luteal phase',
      tip: 'Cravings, mood swings or low energy can come before the period. Patience and snacks help.',
      help: ['Bring her favourite snack', 'Listen more, fix less', 'Reduce pressure and plan quiet time'],
      notSay: 'Do not ask "Are you on your period?" in the middle of an argument.',
    },
    sw: {
      key: 'luteal',
      name: 'Awamu ya luteal',
      tip: 'Utashi wa chakula, kubadilika hisia au uchovu huweza kuja kabla ya hedhi. Subira na vitafunwa husaidia.',
      help: ['Mlete vitafunwa anavyopenda', 'Sikiliza zaidi, rekebisha kidogo', 'Punguza shinikizo na panga muda wa utulivu'],
      notSay: 'Usiulize "Uko kwenye hedhi?" katikati ya ubishi.',
    },
  },
};

export const getPhaseInfo = (key: PhaseKey, lang: Lang) => PHASE_TEXT[key][lang];

export interface Prediction {
  lastStart: string;
  avgCycle: number;
  spread: number;
  dayOfCycle: number;
  phase: PhaseInfo;
  nextStartLow: string;
  nextStartHigh: string;
  lowDays: number; // days from today to earliest likely start
  highDays: number; // days from today to latest likely start
  fertileLow: string;
  fertileHigh: string;
  periodLength: number;
  lateDays: number;
}

export const predictCycle = (
  periods: PeriodEntry[],
  profile: MweziProfile,
  todayStr: string
): Prediction | null => {
  const starts = Array.from(new Set(periods.map((p) => p.startDate))).sort();
  if (starts.length === 0) return null;

  const lens: number[] = [];
  for (let i = 1; i < starts.length; i++) {
    const d = daysDiff(parseDate(starts[i - 1]), parseDate(starts[i]));
    if (d >= 15 && d <= 60) lens.push(d);
  }

  const stage = profile.lifeStage;
  let avgCycle = lens.length ? Math.round(lens.reduce((a, b) => a + b, 0) / lens.length) : profile.cycleLength || 28;
  if (stage === 'regular' && lens.length === 0) avgCycle = profile.cycleLength || 28;
  avgCycle = Math.min(45, Math.max(21, avgCycle));

  // Range width: wider when cycles vary or the life stage is irregular.
  let spread = 2;
  if (lens.length >= 2) {
    const min = Math.min(...lens);
    const max = Math.max(...lens);
    const diff = max - min;
    if (diff > 7) spread = 5;
    else if (diff > 3) spread = 4;
  }
  if (stage === 'irregular' || stage === 'teen') spread = Math.max(spread, 5);
  if (stage === 'perimenopause') spread = Math.max(spread, 6);
  if (stage === 'postpartum' || stage === 'birth_control') spread = Math.max(spread, 6);
  if (stage === 'no_period') spread = 10;

  const lastStart = starts[starts.length - 1];
  const nextStart = addDays(lastStart, avgCycle);
  const nextStartLow = addDays(nextStart, -spread);
  const nextStartHigh = addDays(nextStart, spread);

  const today = parseDate(todayStr);
  const lowDays = daysDiff(today, parseDate(nextStartLow));
  const highDays = daysDiff(today, parseDate(nextStartHigh));
  const lateDays = Math.max(0, daysDiff(parseDate(nextStart), today));

  const cyclePos = daysDiff(parseDate(lastStart), today) + 1;
  const dayOfCycle = cyclePos > 0 ? ((cyclePos - 1) % avgCycle) + 1 : 1;
  const periodLength = profile.periodLength || 5;

  // Ovulation is about 14 days before the next period (estimate).
  const ovulation = addDays(nextStart, -14);
  const fertileLow = addDays(ovulation, -5);
  const fertileHigh = addDays(ovulation, 1);

  let phaseKey: PhaseKey;
  if (dayOfCycle <= periodLength) phaseKey = 'menstrual';
  else if (daysDiff(parseDate(ovulation), today) > 0 && dayOfCycle < avgCycle - 17) phaseKey = 'follicular';
  else {
    const ovuAgo = daysDiff(parseDate(ovulation), today);
    if (ovuAgo >= -2 && ovuAgo <= 1) phaseKey = 'ovulation';
    else if (ovuAgo > 1) phaseKey = 'luteal';
    else phaseKey = 'follicular';
  }
  if (dayOfCycle <= periodLength) phaseKey = 'menstrual';

  return {
    lastStart,
    avgCycle,
    spread,
    dayOfCycle,
    phase: getPhaseInfo(phaseKey, profile.lang),
    nextStartLow,
    nextStartHigh,
    lowDays,
    highDays,
    fertileLow,
    fertileHigh,
    periodLength,
    lateDays,
  };
};

export const periodWindowText = (pred: Prediction | null, lang: Lang) => {
  if (!pred) return '';
  const lateWord = lang === 'sw' ? 'imechelewa' : 'late';
  const dayWord = lang === 'sw' ? 'siku' : 'day';
  const daysWord = lang === 'sw' ? 'siku' : 'days';
  if (pred.highDays < 0) {
    return lang === 'sw'
      ? `Hedhi inaonekana ${lateWord} kwa takriban ${pred.lateDays} ${pred.lateDays === 1 ? dayWord : daysWord}.`
      : `Period looks ${lateWord} by about ${pred.lateDays} ${pred.lateDays === 1 ? dayWord : daysWord}.`;
  }
  const low = Math.max(0, pred.lowDays);
  const high = Math.max(low + 1, pred.highDays);
  return lang === 'sw'
    ? `Hedhi inatarajiwa baada ya siku ${low} hadi ${high}.`
    : `Period likely in ${low} to ${high} days.`;
};

export const lastPeriodDays = (periods: PeriodEntry[], profile: MweziProfile) => {
  // Returns a set of dates (YYYY-MM-DD) for logged period days.
  const days = new Set<string>();
  periods.forEach((p) => {
    const len =
      p.endDate && p.endDate >= p.startDate
        ? daysDiff(parseDate(p.startDate), parseDate(p.endDate)) + 1
        : profile.periodLength || 5;
    for (let i = 0; i < Math.min(15, Math.max(1, len)); i++) {
      days.add(addDays(p.startDate, i));
    }
  });
  return days;
};

// ---- patterns and red flags ----------------------------------------------

export const computePatterns = (logs: DayLog[], periods: PeriodEntry[], lang: Lang): string[] => {
  const starts = periods.map((p) => p.startDate).sort();
  if (logs.length === 0 || starts.length === 0) return [];
  const out: string[] = [];

  SYMPTOMS.forEach((s) => {
    const offsets: number[] = [];
    logs.forEach((log) => {
      if (!log.symptoms?.includes(s.key)) return;
      const before = starts.filter((st) => st <= log.date).sort().pop();
      if (!before) return;
      offsets.push(daysDiff(parseDate(before), parseDate(log.date)));
    });
    if (offsets.length >= 2) {
      const min = Math.min(...offsets);
      const max = Math.max(...offsets);
      const avg = Math.round(offsets.reduce((a, b) => a + b, 0) / offsets.length);
      const name = lang === 'sw' ? s.sw : s.en;
      if (max - min <= 4) {
        out.push(
          lang === 'sw'
            ? `${name} mara nyingi huja siku ${min + 1}–${max + 1} za mzunguko.`
            : `${name} often comes around day ${min + 1}–${max + 1} of your cycle.`
        );
      } else if (avg > 20) {
        out.push(
          lang === 'sw'
            ? `${name} huja karibu na mwisho wa mzunguko (siku ${avg + 1} kwa wastani).`
            : `${name} tends to come near the end of your cycle (about day ${avg + 1}).`
        );
      }
    }
  });

  // Low energy average day near luteal/premenstrual window.
  const lowEnergy = logs.filter((l) => l.energy === 'low');
  if (lowEnergy.length >= 2 && starts.length) {
    const cycles: number[] = [];
    lowEnergy.forEach((log) => {
      const before = starts.filter((st) => st <= log.date).sort().pop();
      if (before) cycles.push(daysDiff(parseDate(before), parseDate(log.date)));
    });
    if (cycles.length >= 2) {
      const avg = Math.round(cycles.reduce((a, b) => a + b, 0) / cycles.length);
      out.push(
        lang === 'sw'
          ? `Nguvu kidogo mara nyingi hujitokeza karibu siku ${avg + 1} za mzunguko.`
          : `Low energy usually shows up around day ${avg + 1} of your cycle.`
      );
    }
  }
  // Mood insight: low / irritable / anxious often near the same cycle day.
  const lowMoods = logs.filter(
    (l) => l.mood === 'low' || l.mood === 'irritable' || l.mood === 'anxious'
  );
  if (lowMoods.length >= 2) {
    const cycles: number[] = [];
    lowMoods.forEach((log) => {
      const before = starts.filter((st) => st <= log.date).sort().pop();
      if (before) cycles.push(daysDiff(parseDate(before), parseDate(log.date)));
    });
    if (cycles.length >= 2) {
      const min = Math.min(...cycles);
      const max = Math.max(...cycles);
      if (max - min <= 5) {
        out.push(
          lang === 'sw'
            ? `Hisia ngumu (huzuni, hasira, wasiwasi) hujitokeza karibu siku ${min + 1}–${max + 1} za mzunguko.`
            : `Low or difficult mood often shows up around day ${min + 1}–${max + 1} of your cycle.`
        );
      } else {
        const avg = Math.round(cycles.reduce((a, b) => a + b, 0) / cycles.length);
        out.push(
          lang === 'sw'
            ? `Hisia ngumu hujitokeza kwa wastani karibu siku ${avg + 1} za mzunguko.`
            : `Low or difficult mood tends to show up around day ${avg + 1} of your cycle.`
        );
      }
    }
  }

  return out.slice(0, 7);
};

export const buildReminder = (
  pred: Prediction | null,
  profile: MweziProfile,
  lang: Lang
): string | null => {
  const sw = lang === 'sw';
  const parts: string[] = [];
  if (profile.padsLeft < 3) {
    parts.push(sw ? 'Pads zinakaribia kuisha. Zinunue kabla ya hedhi.' : 'Pads are low. Restock before your period.');
  }
  if (pred) {
    if (pred.highDays >= 0 && pred.lowDays <= 7) {
      parts.push(
        sw
          ? 'Hedhi inaweza kufika wiki hii. Weka pads kwenye begi lako.'
          : 'Period likely this week. Pack your pads.'
      );
    } else if (pred.lowDays > 7 && pred.lowDays <= 14) {
      parts.push(
        sw
          ? `Hedhi inatarajiwa baada ya siku ${Math.max(0, pred.lowDays)}–${pred.highDays}. Jiandae kidogo.`
          : `Period may come in about ${Math.max(0, pred.lowDays)}–${pred.highDays} days. Get ready.`
      );
    } else if (pred.lateDays > 0 && pred.lateDays <= 60) {
      parts.push(
        sw
          ? `Hedhi imechelewa kwa takriban siku ${pred.lateDays}. Kama una wasiwasi, ongea na daktari.`
          : `Period is later than predicted by about ${pred.lateDays} days. Talk to a doctor if you are worried.`
      );
    }
  }
  return parts.length ? parts.join(' ') : null;
};

export const computeRedFlags = (
  periods: PeriodEntry[],
  logs: DayLog[],
  todayStr: string,
  lang: Lang
): string[] => {
  const flags: string[] = [];
  const starts = periods.map((p) => p.startDate).sort();
  const sw = lang === 'sw';

  if (starts.length > 0) {
    const since = daysDiff(parseDate(starts[starts.length - 1]), parseDate(todayStr));
    if (since > 90) {
      flags.push(
        sw
          ? `Hakuna hedhi iliyorekodiwa kwa siku ${since}. Tafadhali muone daktari.`
          : `No period recorded for ${since} days. Please see a doctor.`
      );
    }
  }

  // Heavy bleeding on many days in the last 7 days.
  const recent = logs.filter((l) => {
    const d = daysDiff(parseDate(l.date), parseDate(todayStr));
    return d >= 0 && d <= 6;
  });
  const heavyDays = recent.filter((l) => l.flow === 'heavy').length;
  if (heavyDays >= 4) {
    flags.push(
      sw
        ? 'Kutokwa kwa damu nyingi kwa siku kadhaa wiki hii. Tafadhali muone daktari.'
        : 'Heavy bleeding on several days this week. Please see a doctor.'
    );
  }

  const severePainDays = recent.filter((l) => l.pain === 'severe').length;
  if (severePainDays >= 3) {
    flags.push(
      sw
        ? 'Maumivu makali kwa siku kadhaa wiki hii. Tafadhali muone daktari.'
        : 'Severe pain on several days this week. Please see a doctor.'
    );
  }

  // Long bleeding period in logged start/end.
  periods.forEach((p) => {
    if (p.endDate && p.endDate >= p.startDate) {
      const len = daysDiff(parseDate(p.startDate), parseDate(p.endDate)) + 1;
      if (len >= 8) {
        flags.push(
          sw
            ? `Hedhi ya siku ${len} (ilianza ${fmtShort(p.startDate, 'sw')}). Tafadhali muone daktari.`
            : `A period lasting ${len} days (started ${fmtShort(p.startDate, 'en')}). Please see a doctor.`
        );
      }
    }
  });

  return Array.from(new Set(flags));
};

export const buildDoctorReport = (
  profile: MweziProfile,
  periods: PeriodEntry[],
  logs: DayLog[],
  todayStr: string
) => {
  const pred = predictCycle(periods, profile, todayStr);
  const starts = periods.map((p) => p.startDate).sort();
  const lines: string[] = [];
  lines.push('MWEZI CARE – DOCTOR SUMMARY');
  lines.push(`Generated: ${todayStr}`);
  lines.push(`Life stage mode: ${profile.lifeStage}`);
  lines.push(`Average cycle used: ${pred ? pred.avgCycle : profile.cycleLength} days`);
  lines.push(`Typical period length: ${profile.periodLength} days`);
  lines.push('');
  lines.push('PERIODS (most recent first):');
  const recentPeriods = [...periods].sort((a, b) => (a.startDate < b.startDate ? 1 : -1)).slice(0, 8);
  if (recentPeriods.length === 0) lines.push('- None recorded');
  recentPeriods.forEach((p) => {
    const len = p.endDate ? daysDiff(parseDate(p.startDate), parseDate(p.endDate)) + 1 : null;
    lines.push(
      `- Start ${p.startDate}${p.endDate ? `, end ${p.endDate}` : ''}${len ? ` (${len} days)` : ''}${p.flow ? `, flow: ${p.flow}` : ''}`
    );
  });
  if (starts.length >= 2) {
    lines.push('');
    lines.push('Cycle gaps (days):');
    const gaps: number[] = [];
    for (let i = 1; i < starts.length; i++) gaps.push(daysDiff(parseDate(starts[i - 1]), parseDate(starts[i])));
    lines.push(gaps.slice(-10).join(', '));
  }
  lines.push('');
  lines.push('SYMPTOMS (last 60 days):');
  const cutoff = addDays(todayStr, -60);
  const recentLogs = logs.filter((l) => l.date >= cutoff).sort((a, b) => (a.date < b.date ? 1 : -1));
  if (recentLogs.length === 0) lines.push('- No logs');
  const counts: Record<string, number> = {};
  recentLogs.forEach((l) => (l.symptoms || []).forEach((s) => (counts[s] = (counts[s] || 0) + 1)));
  Object.entries(counts).forEach(([k, v]) => lines.push(`- ${k}: ${v} day(s)`));
  lines.push('');
  lines.push('RECENT DAILY LOGS:');
  recentLogs.slice(0, 20).forEach((l) => {
    const parts = [l.date];
    if (l.flow && l.flow !== 'none') parts.push(`flow ${l.flow}`);
    if (l.pain && l.pain !== 'none') parts.push(`pain ${l.pain}`);
    if (l.mood) parts.push(`mood ${l.mood}`);
    if (l.energy) parts.push(`energy ${l.energy}`);
    if (l.symptoms?.length) parts.push(`symptoms: ${l.symptoms.join(', ')}`);
    lines.push(`- ${parts.join('; ')}`);
  });
  const flags = computeRedFlags(periods, logs, todayStr, 'en');
  if (flags.length) {
    lines.push('');
    lines.push('FLAGS TO DISCUSS WITH A DOCTOR:');
    flags.forEach((f) => lines.push(`- ${f}`));
  }
  lines.push('');
  lines.push('Note: This summary is from self-logged data. It is not a diagnosis.');
  return lines.join('\n');
};

// ---- "Help me say this" ---------------------------------------------------

export const FEELINGS: { key: string; en: string; sw: string }[] = [
  { key: 'hurt', en: 'I feel hurt', sw: 'Nimeumia' },
  { key: 'tired', en: 'I am very tired', sw: 'Nimechoka sana' },
  { key: 'anxious', en: 'I feel anxious', sw: 'Nina wasiwasi' },
  { key: 'overwhelmed', en: 'I feel overwhelmed', sw: 'Nimezidiwa' },
  { key: 'need_space', en: 'I need some space', sw: 'Nahitaji nafasi' },
  { key: 'need_help', en: 'I need your help', sw: 'Nahitaji msaada wako' },
  { key: 'sad', en: 'I feel sad', sw: 'Nimehuzunika' },
  { key: 'angry', en: 'I feel angry', sw: 'Nimekasirika' },
];

export const composeMessage = (feeling: string, need: string, extra: string, lang: Lang) => {
  const sw = lang === 'sw';
  const f = FEELINGS.find((x) => x.key === feeling);
  const feelingText = f ? (sw ? f.sw : f.en) : sw ? 'sina hali nzuri leo' : 'I am not feeling great today';
  const needText = need.trim();
  let msg = sw
    ? `Mpenzi, ${feelingText}.`
    : `My love, ${feelingText.toLowerCase()}.`;
  if (needText) {
    msg += sw ? ` Ninahitaji: ${needText}.` : ` I need: ${needText}.`;
  }
  if (extra.trim()) {
    msg += `\n${extra.trim()}`;
  }
  msg += sw
    ? '\nSi kuhusu wewe. Tuwe na subira na tuzungumze kwa upole.'
    : '\nIt is not about you. Please be patient and let us talk gently.';
  return msg;
};

// ---- learn content --------------------------------------------------------

export interface EduCard {
  title: string;
  titleSw: string;
  body: string;
  bodySw: string;
}

export const EDUCATION_CARDS: EduCard[] = [
  {
    title: 'Why her cycle is not always 28 days',
    titleSw: 'Kwa nini mzunguko wake si siku 28 kila wakati',
    body: 'A cycle is counted from the first day of one period to the first day of the next. Normal cycles range from about 21 to 35 days. Irregular cycles are common.',
    bodySw: 'Mzunguko huhesabiwa kutoka siku ya kwanza ya hedhi moja hadi siku ya kwanza ya hedhi inayofuata. Mizunguko ya kawaida ni siku 21 hadi 35. Mizunguko isiyo kawaida ni ya kawaida.',
  },
  {
    title: 'Simple cycle math',
    titleSw: 'Hesabu rahisi ya mzunguko',
    body: 'Cycle = first day of one period to first day of the next. Ovulation is usually about 14 days before the next period. Predictions are estimates, not exact days.',
    bodySw: 'Mzunguko = siku ya kwanza ya hedhi hadi siku ya kwanza ya hedhi inayofuata. Ovulation huwa karibu siku 14 kabla ya hedhi inayofuata. Utabiri ni makadirio, si siku kamili.',
  },
  {
    title: 'How to help (real actions)',
    titleSw: 'Jinsi ya kusaidia (vitendo halisi)',
    body: 'Ask what she needs. Do a chore for her. Bring water or a snack. Keep arguments calm. Do not guess – ask.',
    bodySw: 'Muulize anahitaji nini. Fanya kazi ya nyumbani. Mlete maji au vitafunwa. Weka mazungumzo ya utulivu. Usibashiri – uliza.',
  },
  {
    title: 'What not to say',
    titleSw: 'Nini usiseme',
    body: 'Avoid "Are you on your period?" during an argument. Avoid "It is just hormones." Avoid comparing her to other women. Avoid joking about her pain in public.',
    bodySw: 'Epuka "Uko kwenye hedhi?" wakati wa ubishi. Epuka "Ni homoni tu." Epuka kumlinganisha na wanawake wengine. Epuka kufanya mzaha kuhusu maumivu yake hadharani.',
  },
  {
    title: 'Red flags that need a doctor',
    titleSw: 'Dalili za hatari zinazohitaji daktari',
    body: 'Heavy bleeding that soaks pads fast, bleeding longer than 8 days, severe pain, or no period for 3+ months. The app only says "see a doctor" and never diagnoses.',
    bodySw: 'Kutokwa na damu nyingi haraka, hedhi kudumu zaidi ya siku 8, maumivu makali, au hakuna hedhi kwa miezi 3+. App inasema tu "muone daktari" na haitoi utambuzi.',
  },
];

export interface Article {
  title: string;
  titleSw: string;
  body: string;
  bodySw: string;
}

export const ARTICLES: Article[] = [
  {
    title: 'PCOS (polycystic ovary syndrome)',
    titleSw: 'PCOS (ugonjwa wa mayai mengi)',
    body: 'PCOS can cause irregular periods, acne and weight changes. A doctor can check with a simple exam and tests. Tracking cycles helps you get help faster.',
    bodySw: 'PCOS huweza kusababisha hedhi isiyo kawaida, chunusi na mabadiliko ya uzito. Daktari anaweza kukagua kwa vipimo rahisi. Kufuatilia mizunguko husaidia kupata msaada haraka.',
  },
  {
    title: 'Endometriosis',
    titleSw: 'Endometriosis',
    body: 'Severe period pain that stops daily life may be endometriosis. It is not "normal pain". Write down the pain days and show a doctor.',
    bodySw: 'Maumivu makali ya hedhi yanayozuia maisha ya kila siku yanaweza kuwa endometriosis. Si "maumivu ya kawaida". Andika siku za maumivu na umwonyeshe daktari.',
  },
  {
    title: 'Perimenopause',
    titleSw: 'Perimenopause',
    body: 'In the years before menopause, periods can become shorter, longer or skip months. Hot flushes and mood changes are common. A doctor can help with symptoms.',
    bodySw: 'Katika miaka kabla ya menopause, hedhi huweza kuwa fupi, ndefu au kukosa miezi. Joto mwilini na kubadilika hisia ni kawaida. Daktari anaweza kusaidia.',
  },
  {
    title: 'Fertility tracking (trying or avoiding pregnancy)',
    titleSw: 'Kufuatilia uzazi (kutaka au kuepuka mimba)',
    body: 'Temperature, LH strips and cervical mucus give clues about ovulation, but no app is perfect birth control. Use condoms or talk to a clinic for reliable family planning.',
    bodySw: 'Joto, vipimo vya LH na ute wa uke hutoa dalili za ovulation, lakini app yoyote si kinga kamili. Tumia kondomu au zungumza na kliniki kwa uzazi wa mpango wa uhakika.',
  },
];

// "How to help" actions tied to a symptom.
export const HELP_ACTIONS: Record<string, { en: string; sw: string }> = {
  cramps: { en: 'Bring a hot water bottle and take over one chore.', sw: 'Mlete chupa ya maji ya moto na fanya kazi moja ya nyumbani.' },
  headache: { en: 'Dim the lights and keep noise low. Offer water and rest.', sw: 'Punguza mwanga na kelele. Mpatie maji na mapumziko.' },
  bloating: { en: 'Make light food and avoid commenting on her body.', sw: 'Andaa chakula chepesi na usitoa maoni kuhusu mwili wake.' },
  cravings: { en: 'Bring her favourite snack without being asked.', sw: 'Mlete vitafunwa anavyopenda bila kuulizwa.' },
  mood_swings: { en: 'Listen first. Do not argue back. Ask what she needs.', sw: 'Sikiliza kwanza. Usijibizane. Muulize anahitaji nini.' },
  low_energy: { en: 'Take over dinner or a chore. Let her rest.', sw: 'Fanya kupika chakula au kazi ya nyumbani. Mwache apumzike.' },
  tender_breasts: { en: 'Be gentle. Avoid rough hugs and jokes.', sw: 'Kuwa mpole. Epuka kukumbatia kwa nguvu na mzaha.' },
  back_pain: { en: 'Offer a gentle massage or a warm compress.', sw: 'Mpe massage ya upole au kifuniko cha joto.' },
  acne: { en: 'Do not comment on her skin. Tell her she is beautiful.', sw: 'Usitoa maoni kuhusu ngozi yake. Mwambie ni mrembo.' },
  nausea: { en: 'Offer ginger tea or water and a quiet room.', sw: 'Mpatie chai ya tangawizi au maji na chumba tulivu.' },
};

// Partner-friendly education cards (short, 30 second lessons).
export const PARTNER_CARDS: EduCard[] = [
  {
    title: '30-second lesson: cycles change',
    titleSw: 'Somo la sekunde 30: mizunguko hubadilika',
    body: 'A cycle is not always 28 days. Stress, sleep, PCOS and life stage change it. Range predictions are more honest than one exact date.',
    bodySw: 'Mzunguko si siku 28 kila wakati. Msongo, usingizi, PCOS na hatua ya maisha huubadilisha. Utabiri wa wigo ni wa kweli zaidi kuliko tarehe moja.',
  },
  {
    title: '30-second lesson: pain is real',
    titleSw: 'Somo la sekunde 30: maumivu ni ya kweli',
    body: 'Period pain can be strong enough to stop work or school. Severe pain that repeats is a reason to see a doctor, not to say "be strong".',
    bodySw: 'Maumivu ya hedhi yanaweza kuzuia kazi au shule. Maumivu makali yanayorudi ni sababu ya kumwona daktari, si kumwambia "kuwa mgumu".',
  },
  {
    title: '30-second lesson: ask, do not guess',
    titleSw: 'Somo la sekunde 30: uliza, usibashiri',
    body: 'When she logs low energy, the best help is a small action: take over dinner, bring water, or ask "what do you need right now?"',
    bodySw: 'Anapoweka nguvu kidogo, msaada bora ni kitendo kidogo: pika chakula, lete maji, au muulize "unahitaji nini sasa?"',
  },
];

export const CLINICS: { name: string; county: string; phone: string }[] = [
  { name: 'Kenyatta National Hospital', county: 'Nairobi', phone: '+254202726300' },
  { name: 'Aga Khan University Hospital', county: 'Nairobi', phone: '+254203662000' },
  { name: 'The Nairobi Hospital', county: 'Nairobi', phone: '+254202845000' },
  { name: 'Coast General Hospital', county: 'Mombasa', phone: '+254412314204' },
  { name: 'Moi Teaching & Referral Hospital', county: 'Eldoret', phone: '+254532063111' },
  { name: 'Marie Stopes Kenya', county: 'Nationwide', phone: '+254800720005' },
];

export const EMERGENCY_NUMBERS: { name: string; number: string }[] = [
  { name: 'Emergency (Kenya)', number: '999' },
  { name: 'Emergency (mobile)', number: '112' },
  { name: 'Kenya Red Cross Ambulance', number: '1199' },
];

export const RED_FLAG_GUIDE: { title: string; titleSw: string; body: string; bodySw: string }[] = [
  {
    title: 'Heavy bleeding',
    titleSw: 'Kutokwa na damu nyingi',
    body: 'If a pad is soaked every hour for 2 hours, or bleeding lasts more than 8 days, get medical help fast.',
    bodySw: 'Kama pedi inajaa kila saa kwa saa 2, au damu inatoka zaidi ya siku 8, tafuta msaada wa daktari haraka.',
  },
  {
    title: 'Severe pain',
    titleSw: 'Maumivu makali',
    body: 'Pain that stops you from standing, or pain with fainting, fever or heavy bleeding needs urgent care.',
    bodySw: 'Maumivu yanayokuzuia kusimama, au maumivu pamoja na kuzirai, homa au damu nyingi yanahitaji msaada wa haraka.',
  },
];

export const emergencySharingNote = (lang: Lang) =>
  lang === 'sw'
    ? 'Tuona daktari, usitegemee app kutoa utambuzi.'
    : 'See a doctor. Do not use this app for diagnosis.';
