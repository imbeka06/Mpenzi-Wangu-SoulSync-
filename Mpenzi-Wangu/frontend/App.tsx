import React, { useEffect, useState } from 'react';
import { SafeAreaView, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Home, MessageCircle, Music, PenTool, AlertCircle, Settings, LogOut } from 'lucide-react-native';
import { onAuthStateChanged, signOut } from '@firebase/auth';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';

import { auth, db } from './src/lib/firebase';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import AuthScreen from './src/screens/AuthScreen';
import HomeScreen from './src/screens/HomeScreen';
import ChatScreen from './src/screens/ChatScreen';
import CycleScreen from './src/screens/CycleScreen';
import MusicScreen from './src/screens/MusicScreen';
import SosScreen from './src/screens/SosScreen';
import SweetNotesScreen from './src/screens/SweetNotesScreen';
import GalleryScreen from './src/screens/GalleryScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import CallOverlay from './src/components/CallOverlay';

type Tab = 'home' | 'chat' | 'cycle' | 'sweetNotes' | 'gallery' | 'music' | 'sos' | 'settings';

function MainApp() {
  const { colors } = useTheme();
  const [session, setSession] = useState<{ userId: string; coupleId: string } | null>(null);
  const [checking, setChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [callOpen, setCallOpen] = useState(false);
  const [callType, setCallType] = useState<'Voice' | 'Video'>('Voice');

  // Restore the saved login and read the couple space from the user profile.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setSession(null);
        setChecking(false);
        return;
      }
      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        const coupleId = snap.exists() ? snap.data().coupleId : '';
        setSession(coupleId ? { userId: user.uid, coupleId } : null);
      } catch {
        setSession(null);
      }
      setChecking(false);
    });
    return () => unsubscribe();
  }, []);

  // If a partner removes this account from the space, drop the session at once.
  useEffect(() => {
    if (!session) return;
    const unsub = onSnapshot(
      doc(db, 'couples', session.coupleId),
      (snap) => {
        const members: string[] = snap.exists() ? snap.data().members || [] : [];
        if (!snap.exists() || !members.includes(session.userId)) {
          setSession(null);
          setActiveTab('home');
        }
      },
      () => {}
    );
    return unsub;
  }, [session?.coupleId, session?.userId]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch {}
    setSession(null);
    setActiveTab('home');
  };

  if (checking) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!session) {
    return <AuthScreen onLoginSuccess={(userId, coupleId) => setSession({ userId, coupleId })} />;
  }

  const renderScreen = () => {
    switch (activeTab) {
      case 'home':
        return <HomeScreen coupleId={session.coupleId} onNavigate={(screen: any) => setActiveTab(screen)} />;
      case 'chat':
        return <ChatScreen coupleId={session.coupleId} userId={session.userId} />;
      case 'cycle':
        return (
          <CycleScreen
            coupleId={session.coupleId}
            userId={session.userId}
            onOpenSos={() => setActiveTab('sos')}
          />
        );
      case 'sweetNotes':
        return <SweetNotesScreen coupleId={session.coupleId} userId={session.userId} />;
      case 'gallery':
        return <GalleryScreen coupleId={session.coupleId} userId={session.userId} />;
      case 'music':
        return (
          <MusicScreen
            coupleId={session.coupleId}
            userId={session.userId}
            onStartVoiceCall={() => {
              setCallType('Voice');
              setCallOpen(true);
            }}
          />
        );
      case 'sos':
        return <SosScreen coupleId={session.coupleId} />;
      case 'settings':
        return (
          <SettingsScreen
            userId={session.userId}
            coupleId={session.coupleId}
            onLogout={handleLogout}
            onSpaceLeft={() => {
              setSession(null);
              setActiveTab('home');
            }}
          />
        );
      default:
        return <HomeScreen coupleId={session.coupleId} onNavigate={(screen: any) => setActiveTab(screen)} />;
    }
  };

  const tabs: { key: Tab; label: string; Icon: any; danger?: boolean }[] = [
    { key: 'home', label: 'Home', Icon: Home },
    { key: 'chat', label: 'Talk', Icon: MessageCircle },
    { key: 'music', label: 'Music', Icon: Music },
    { key: 'sweetNotes', label: 'Notes', Icon: PenTool },
    { key: 'sos', label: 'SOS', Icon: AlertCircle, danger: true },
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style="auto" />

      <View style={[styles.header, { backgroundColor: colors.background, borderColor: colors.border }]}>
        <TouchableOpacity onPress={() => setActiveTab('home')} style={styles.brandBox}>
          <Text style={[styles.appName, { color: colors.headerText }]}>Mpenzi-Wangu</Text>
          <Text style={[styles.coupleTag, { color: colors.subText }]}>Couple code: {session.coupleId}</Text>
        </TouchableOpacity>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={() => setActiveTab('settings')} style={styles.iconBtn}>
            <Settings color={colors.subText} size={20} />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleLogout} style={styles.iconBtn}>
            <LogOut color={colors.subText} size={20} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={{ flex: 1 }}>{renderScreen()}</View>

      <View style={[styles.tabBar, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        {tabs.map(({ key, label, Icon, danger }) => {
          const active = activeTab === key;
          const tint = danger
            ? active ? '#E53E3E' : colors.subText
            : active ? colors.primary : colors.subText;
          return (
            <TouchableOpacity key={key} style={styles.tabItem} onPress={() => setActiveTab(key)}>
              <Icon color={tint} size={21} />
              <Text style={[styles.tabLabel, { color: tint, fontWeight: active ? '800' : '600' }]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <CallOverlay
        coupleId={session.coupleId}
        userId={session.userId}
        isOpen={callOpen}
        callType={callType}
        onClose={() => setCallOpen(false)}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <MainApp />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  brandBox: { flex: 1 },
  appName: { fontSize: 18, fontWeight: '800' },
  coupleTag: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  iconBtn: { padding: 8 },
  tabBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  tabItem: { alignItems: 'center', flex: 1 },
  tabLabel: { fontSize: 10, marginTop: 2 },
});
