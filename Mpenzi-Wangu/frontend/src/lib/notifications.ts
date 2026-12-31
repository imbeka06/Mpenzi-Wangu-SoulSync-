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
