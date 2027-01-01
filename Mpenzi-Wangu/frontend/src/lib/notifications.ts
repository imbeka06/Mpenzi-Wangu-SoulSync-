// Push notifications for incoming calls. The caller sends an Expo push
// message to the partner's phone. The app then opens the incoming call card
// from the call document in Firestore.
import { Platform } from 'react-native';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import Constants from 'expo-constants';
import { db } from './firebase';

// Safe loaders: Expo Go and web may miss these native modules.
let Notifications: any = null;
let Device: any = null;
try {
  Notifications = require('expo-notifications');
} catch {}
try {
  Device = require('expo-device');
} catch {}

const CHANNEL_ID = 'calls';
const MESSAGE_CHANNEL_ID = 'messages';
let handlerSet = false;

const projectId = () =>
  Constants?.expoConfig?.extra?.eas?.projectId || Constants?.easConfig?.projectId || '';

const ensureChannel = async () => {
  if (!Notifications || Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Incoming calls',
      importance: Notifications.AndroidImportance?.MAX ?? 5,
      vibrationPattern: [0, 500, 250, 500],
      lightColor: '#FF6B8B',
      sound: 'default',
    });
    // Chat, notes, music, gallery and Mwezi alerts ring and show on the lock screen.
    await Notifications.setNotificationChannelAsync(MESSAGE_CHANNEL_ID, {
      name: 'Messages and updates',
      importance: Notifications.AndroidImportance?.HIGH ?? 4,
      vibrationPattern: [0, 250, 200, 250],
      lightColor: '#FF6B8B',
      sound: 'default',
    });
  } catch {}
};

export function setupNotifications() {
  if (!Notifications || handlerSet) return;
  handlerSet = true;
  try {
    // Show the call alert (and sound) even while the app is open.
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {}
  ensureChannel();
}

// Ask for notification permission and save this phone's Expo push token in
// the couple space so the partner can call it when the app is closed.
export async function registerPushToken(userId: string, coupleId: string) {
  if (!Notifications || !userId || !coupleId) return '';
  try {
    setupNotifications();
    await ensureChannel();
    if (Device && Device.isDevice === false) return '';
    let status = (await Notifications.getPermissionsAsync())?.status;
    if (status !== 'granted') {
      status = (await Notifications.requestPermissionsAsync())?.status;
    }
    if (status !== 'granted') return '';
    const id = projectId();
    if (!id) return '';
    const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId: id });
    const token = tokenResult?.data || '';
    if (!token) return '';
    await setDoc(
      doc(db, 'couples', coupleId, 'pushTokens', userId),
      { token, platform: Platform.OS, updatedAt: new Date().toISOString() },
      { merge: true }
    );
    return token;
  } catch {
    // Push is optional. Calls still ring while the app is open.
    return '';
  }
}

export async function sendIncomingCallPush(params: {
  coupleId: string;
  callerId: string;
  callerName: string;
  callType: 'Voice' | 'Video';
  callId: string;
}) {
  try {
    const { coupleId, callerId } = params;
    if (!coupleId || !callerId) return;
    const coupleSnap = await getDoc(doc(db, 'couples', coupleId));
    if (!coupleSnap.exists()) return;
    const members: string[] = coupleSnap.data().members || [];
    const partnerId = members.find((m) => m !== callerId);
    if (!partnerId) return;
    const tokenSnap = await getDoc(doc(db, 'couples', coupleId, 'pushTokens', partnerId));
    const token = tokenSnap.exists() ? tokenSnap.data().token : '';
    if (!token) return;
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: token,
        title: `Incoming ${params.callType.toLowerCase()} call`,
        body: `${params.callerName || 'Your Mpenzi'} is calling you on Mpenzi-Wangu`,
        sound: 'default',
        priority: 'high',
        channelId: CHANNEL_ID,
        data: {
          type: 'incomingCall',
          callId: params.callId,
          callerId: params.callerId,
          callerName: params.callerName,
          callType: params.callType,
          coupleId,
        },
      }),
    });
  } catch {
    // A failed push must not stop the call from ringing inside Firestore.
  }
}

// Save the phone's notification on/off choice so the partner's phone knows
// whether to send a push here.
export async function setPushNotifyEnabled(
  userId: string,
  coupleId: string,
  enabled: boolean
) {
  if (!userId || !coupleId) return;
  try {
    await setDoc(
      doc(db, 'couples', coupleId, 'pushTokens', userId),
      { notifyEnabled: enabled, updatedAt: new Date().toISOString() },
      { merge: true }
    );
  } catch {}
}

// Send one push to the partner's phone. It rings and shows on the lock screen
// when the app is closed, and shows a banner when the app is open.
export async function sendPartnerPush(params: {
  coupleId: string;
  fromUserId: string;
  title: string;
  body: string;
  data?: Record<string, any>;
}) {
  try {
    const { coupleId, fromUserId } = params;
    if (!coupleId || !fromUserId) return;
    const coupleSnap = await getDoc(doc(db, 'couples', coupleId));
    if (!coupleSnap.exists()) return;
    const members: string[] = coupleSnap.data().members || [];
    const partnerId = members.find((m) => m !== fromUserId);
    if (!partnerId) return;
    const tokenSnap = await getDoc(doc(db, 'couples', coupleId, 'pushTokens', partnerId));
    if (!tokenSnap.exists()) return;
    const tokenData = tokenSnap.data();
    const token = tokenData.token || '';
    const allowed = tokenData.notifyEnabled !== false;
    if (!token || !allowed) return;
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: token,
        title: params.title,
        body: params.body,
        sound: 'default',
        priority: 'high',
        channelId: MESSAGE_CHANNEL_ID,
        data: params.data || {},
      }),
    });
  } catch {
    // Push is optional. The in-app card still shows.
  }
}

// Run a callback when the user taps a phone notification.
export function onNotificationTap(cb: (data: any) => void) {
  if (!Notifications) return () => {};
  try {
    const sub = Notifications.addNotificationResponseReceivedListener((res: any) => {
      cb(res?.notification?.request?.content?.data || {});
    });
    return () => {
      try {
        sub.remove();
      } catch {}
    };
  } catch {
    return () => {};
  }
}
