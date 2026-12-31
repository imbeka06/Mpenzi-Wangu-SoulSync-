import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Animated,
  Easing,
  Dimensions,
} from 'react-native';
import {
  Calendar,
  MessageCircle,
  AlertCircle,
  Music,
  PenTool,
  Image as ImageIcon,
  Disc,
} from 'lucide-react-native';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTheme } from '../context/ThemeContext';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function HomeScreen({
  coupleId = '',
  onNavigate,
}: {
  coupleId?: string;
  onNavigate: (screen: string) => void;
}) {
  const { colors } = useTheme();

  const [songOfTheDay, setSongOfTheDay] = useState<{
    title: string;
    artist: string;
    dedication: string;
    setBy: string;
  } | null>(null);

  const scrollX = useRef(new Animated.Value(SCREEN_WIDTH)).current;

  // Firestore Song of the Day Realtime Listener
  useEffect(() => {
    if (!coupleId) return;

    const songRef = doc(db, 'couples', coupleId, 'settings', 'songOfTheDay');
    const unsubscribe = onSnapshot(songRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.title) {
          setSongOfTheDay(data as any);
        }
      }
    });

    return () => unsubscribe();
  }, [coupleId]);

  // Smooth Marquee Ticker Animation Loop
  useEffect(() => {
    if (!songOfTheDay) return;

    scrollX.setValue(SCREEN_WIDTH);
    const animation = Animated.loop(
      Animated.timing(scrollX, {
        toValue: -SCREEN_WIDTH * 1.5,
        duration: 12000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    animation.start();

    return () => animation.stop();
  }, [songOfTheDay]);

  const marqueeText = songOfTheDay
    ? `🎵 Song of the Day: "${songOfTheDay.title}" — "${songOfTheDay.dedication}" 💕   Tap to listen together!   `
    : `🎵 Set your Song of the Day in Music 💕   Tap to open Jam Room!   `;

  const actions = [
    { screen: 'chat', label: 'Talk', desc: 'Calls & chat', Icon: MessageCircle, color: colors.primary },
    { screen: 'music', label: 'Music', desc: 'Shared playlist', Icon: Music, color: '#8E44AD' },
    { screen: 'cycle', label: 'Mwezi Care', desc: 'Cycle tracker', Icon: Calendar, color: colors.headerText },
    { screen: 'sweetNotes', label: 'Sweet Notes', desc: 'Love letters', Icon: PenTool, color: '#E67E22' },
    { screen: 'gallery', label: 'Gallery', desc: 'Our memories', Icon: ImageIcon, color: '#27AE60' },
    { screen: 'sos', label: 'SOS Care', desc: 'Emergency alert', Icon: AlertCircle, color: '#E53E3E' },
  ];

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <Text style={[styles.welcomeText, { color: colors.headerText }]}>
        Welcome home 💕
      </Text>
      <Text style={[styles.subWelcomeText, { color: colors.subText }]}>
        Your private space for two
      </Text>

      {/* Song of the Day ticker */}
      <TouchableOpacity
        style={[styles.ticker, { backgroundColor: colors.primary }]}
        onPress={() => onNavigate('music')}
        activeOpacity={0.85}
      >
        <View style={styles.tickerBadge}>
          <Disc color="#FFFFFF" size={15} />
        </View>
        <View style={styles.tickerClipWindow}>
          <Animated.Text
            numberOfLines={1}
            style={[styles.tickerText, { transform: [{ translateX: scrollX }] }]}
          >
            {marqueeText}
          </Animated.Text>
        </View>
      </TouchableOpacity>

      <View style={styles.grid}>
        {actions.map(({ screen, label, desc, Icon, color }) => (
          <TouchableOpacity
            key={screen}
            style={[styles.card, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
            onPress={() => onNavigate(screen)}
          >
            <Icon color={color} size={24} />
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>{label}</Text>
            <Text style={[styles.cardDesc, { color: colors.subText }]}>{desc}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  welcomeText: { fontSize: 20, fontWeight: '800' },
  subWelcomeText: { fontSize: 12, marginTop: 2, marginBottom: 14 },
  ticker: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 14,
    marginBottom: 16,
    overflow: 'hidden',
  },
  tickerBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    padding: 5,
    borderRadius: 10,
    marginRight: 8,
  },
  tickerClipWindow: { flex: 1, overflow: 'hidden' },
  tickerText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { width: '48%', padding: 14, borderRadius: 16, borderWidth: 1, gap: 4 },
  cardTitle: { fontSize: 14, fontWeight: '700', marginTop: 2 },
  cardDesc: { fontSize: 11 },
});
