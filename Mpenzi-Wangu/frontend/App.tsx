import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, AppState, Keyboard } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Home, MessageCircle, Music, Calendar, PenTool, Settings } from 'lucide-react-native';
import { onAuthStateChanged, signOut } from '@firebase/auth';
import { doc, getDoc, onSnapshot, collection, query, orderBy, limit } from 'firebase/firestore';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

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
import NotificationsScreen from './src/screens/NotificationsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import CallOverlay, { ActiveCallInfo } from './src/components/CallOverlay';
import LockScreen from './src/components/LockScreen';
import { getLockConfig, LockConfig } from './src/lib/appLock';
import { isAppLockPaused } from './src/lib/lockPause';
import { registerPushToken, setupNotifications, onNotificationTap, setPushNotifyEnabled } from './src/lib/notifications';
import { getNotifyEnabled } from './src/lib/notifyPref';
import { activityTarget } from './src/lib/activity';

type Tab = 'home' | 'chat' | 'cycle' | 'sweetNotes' | 'gallery' | 'music' | 'sos' | 'settings' | 'notifications';

function MainApp() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [session, setSession] = useState<{ userId: string; coupleId: string } | null>(null);
  const [checking, setChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [callOpen, setCallOpen] = useState(false);
  const [callType, setCallType] = useState<'Voice' | 'Video'>('Voice');
  const [incoming, setIncoming] = useState<ActiveCallInfo | null>(null);
  const [lockConfig, setLockConfig] = useState<LockConfig>({ mode: 'off', passwordHash: '', salt: '' });
  const [locked, setLocked] = useState(false);
  const [lockReady, setLockReady] = useState(false);
  const [tabUnread, setTabUnread] = useState<Record<string, number>>({});
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  // Hide the header and tab bar while the keyboard is open so the chat input has room.
  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Read the phone's app lock on start. If it is on, show the lock screen first.
  useEffect(() => {
    (async () => {
      const config = await getLockConfig();
      setLockConfig(config);
      setLocked(config.mode !== 'off');
      setLockReady(true);
    })();
  }, []);

  // Lock again when the app goes to the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (next) => {
      // Lock only when the app really goes to the background. Short 'inactive'
      // states (notification shade, system dialogs) must not lock the app.
      if (next !== 'background') return;
      // Do not lock while the photo picker or a permission dialog is open.
      if (isAppLockPaused()) return;
      const config = await getLockConfig();
      setLockConfig(config);
      if (config.mode !== 'off' && auth.currentUser) setLocked(true);
    });
    return () => sub.remove();
  }, []);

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

  // Ask for notification permission and save this phone's push token so calls
  // can ring even when the app is closed.
  useEffect(() => {
    if (!session) return;
    setupNotifications();
    registerPushToken(session.userId, session.coupleId).catch(() => {});
    getNotifyEnabled()
      .then((on) => setPushNotifyEnabled(session.userId, session.coupleId, on))
      .catch(() => {});
  }, [session?.userId, session?.coupleId]);

  // Count unread partner updates per tab for a small dot on the tab bar.
  useEffect(() => {
    if (!session) {
      setTabUnread({});
      return;
    }
    const q = query(
      collection(db, 'couples', session.coupleId, 'notifications'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const counts: Record<string, number> = {};
        snap.docs.forEach((d) => {
          const data: any = d.data();
          if (!data.actorId || data.actorId === session.userId) return;
          if ((data.readBy || []).includes(session.userId)) return;
          const target = activityTarget[data.type as keyof typeof activityTarget] || 'home';
          counts[target] = (counts[target] || 0) + 1;
        });
        setTabUnread(counts);
      },
      () => {}
    );
    return unsub;
  }, [session?.coupleId, session?.userId]);

  // Open the right screen when the user taps a phone notification.
  useEffect(() => {
    const unsub = onNotificationTap((data) => {
      const target = activityTarget[data?.type as keyof typeof activityTarget];
      if (target) setActiveTab(target as Tab);
    });
    return unsub;
  }, []);

  // Watch the call document so the partner's phone shows the incoming call card.
  useEffect(() => {
    if (!session) {
      setIncoming(null);
      return;
    }
    const callRef = doc(db, 'couples', session.coupleId, 'activeCall', 'session');
    const unsub = onSnapshot(
      callRef,
      (snap) => {
        if (!snap.exists()) {
          setIncoming(null);
          return;
        }
        const data: any = snap.data();
        if (data.status === 'ended') {
          setIncoming(null);
          return;
        }
        if (data.callerId && data.callerId !== session.userId) {
          if (data.status === 'ringing') {
            setIncoming((prev) =>
              prev && prev.callId === data.callId
                ? prev
                : {
                    callType: data.callType === 'Video' ? 'Video' : 'Voice',
                    callerId: data.callerId,
                    callerName: data.callerName || 'Your Mpenzi',
                    callId: data.callId || '',
                  }
            );
          }
          // Keep the card open while the call is accepted on this phone.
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
    setLocked(false);
  };

  if (checking) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!session) {
    return (
      <AuthScreen
        onLoginSuccess={(userId, coupleId) => {
          // A fresh login has just checked the account password, so do not lock now.
          setLocked(false);
          setSession({ userId, coupleId });
        }}
      />
    );
  }

  if (!lockReady) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (locked) {
    return (
      <View style={[{ flex: 1, paddingTop: insets.top }, { backgroundColor: colors.background }]}>
        <LockScreen
          config={lockConfig}
          onUnlocked={() => setLocked(false)}
          onLogout={handleLogout}
        />
      </View>
    );
  }

  const renderScreen = () => {
    switch (activeTab) {
      case 'home':
        return (
          <HomeScreen
            coupleId={session.coupleId}
            userId={session.userId}
            onNavigate={(screen: any) => setActiveTab(screen)}
          />
        );
      case 'notifications':
        return (
          <NotificationsScreen
            coupleId={session.coupleId}
            userId={session.userId}
            onNavigate={(screen: any) => setActiveTab(screen)}
          />
        );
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
            onDevSwitch={(uid, cid) => {
              setActiveTab('home');
              setSession({ userId: uid, coupleId: cid });
            }}
            onSpaceLeft={() => {
              setSession(null);
              setActiveTab('home');
            }}
          />
        );
      default:
        return (
          <HomeScreen
            coupleId={session.coupleId}
            userId={session.userId}
            onNavigate={(screen: any) => setActiveTab(screen)}
          />
        );
    }
  };

  const tabs: { key: Tab; label: string; Icon: any }[] = [
    { key: 'home', label: 'Home', Icon: Home },
    { key: 'chat', label: 'Talk', Icon: MessageCircle },
    { key: 'music', label: 'Music', Icon: Music },
    { key: 'cycle', label: 'Mwezi', Icon: Calendar },
    { key: 'sweetNotes', label: 'Notes', Icon: PenTool },
    { key: 'settings', label: 'Settings', Icon: Settings },
  ];

  const callVisible = callOpen || !!incoming;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.background, paddingTop: insets.top },
      ]}
    >
      <StatusBar style="auto" />

      {!keyboardVisible && (
        <View style={[styles.header, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <TouchableOpacity onPress={() => setActiveTab('home')} style={styles.brandBox}>
            <Text style={[styles.appName, { color: colors.headerText }]}>Mpenzi-Wangu</Text>
            <Text style={[styles.coupleTag, { color: colors.subText }]}>Couple code: {session.coupleId}</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={{ flex: 1 }}>
        <View style={[{ flex: 1 }, activeTab !== 'home' && { display: 'none' }] }>
          <HomeScreen
            coupleId={session.coupleId}
            userId={session.userId}
            onNavigate={(screen: any) => setActiveTab(screen)}
          />
        </View>
        {activeTab !== 'home' && (
          <View style={{ flex: 1 }}>{renderScreen()}</View>
        )}
      </View>

      {!keyboardVisible && (
      <View
        style={[
          styles.tabBar,
          {
            backgroundColor: colors.cardBg,
            borderColor: colors.border,
            paddingBottom: Math.max(insets.bottom, 8),
          },
        ]}
      >
        {tabs.map(({ key, label, Icon }) => {
          const active = activeTab === key;
          const tint = active ? colors.primary : colors.subText;
          return (
            <TouchableOpacity key={key} style={styles.tabItem} onPress={() => setActiveTab(key)}>
              <Icon color={tint} size={22} />
              {!!tabUnread[key] && (
                <View style={[styles.tabDot, { backgroundColor: colors.primary }]} />
              )}
              <Text style={[styles.tabLabel, { color: tint, fontWeight: active ? '800' : '600' }]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
      )}

      <CallOverlay
        coupleId={session.coupleId}
        userId={session.userId}
        isOpen={callVisible}
        callType={incoming ? incoming.callType : callType}
        isIncoming={!!incoming}
        callerName={incoming?.callerName}
        onClose={() => {
          setCallOpen(false);
          setIncoming(null);
        }}
      />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <MainApp />
      </ThemeProvider>
    </SafeAreaProvider>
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
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  brandBox: { flex: 1 },
  appName: { fontSize: 18, fontWeight: '800' },
  coupleTag: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  tabBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 8,
    borderTopWidth: 1,
  },
  tabItem: { alignItems: 'center', flex: 1, paddingVertical: 2 },
  tabLabel: { fontSize: 10, marginTop: 2 },
  tabDot: {
    position: 'absolute',
    top: 0,
    right: '32%',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
