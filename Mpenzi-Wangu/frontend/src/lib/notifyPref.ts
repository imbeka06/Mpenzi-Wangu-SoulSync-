// On/off switch for phone notifications. Saved on this phone only.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'mw.notify.pref.v1';

export async function getNotifyEnabled(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw === 'off') return false;
  } catch {}
  return true;
}

export async function setNotifyEnabled(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, enabled ? 'on' : 'off');
  } catch {}
}
