// Safe loader for react-native-webrtc. The native module exists only in an
// installed dev/production build. In Expo Go it returns null so the app can
// show a clear message instead of crashing.

let rtc: any = null;
let tried = false;

export const getRTC = (): any => {
  if (tried) return rtc;
  tried = true;
  try {
    rtc = require('react-native-webrtc');
  } catch {
    rtc = null;
  }
  return rtc;
};

export const isRTCAvailable = () => !!getRTC();
