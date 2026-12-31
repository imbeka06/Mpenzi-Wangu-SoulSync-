// Safe wrapper for alternate app icons. It works only in an installed native
// build, so Expo Go gets a clear "not available" answer instead of a crash.

let mod: any = null;
let tried = false;

const load = () => {
  if (tried) return mod;
  tried = true;
  try {
    mod = require('expo-alternate-app-icons');
  } catch {
    mod = null;
  }
  return mod;
};

export const isIconSwitchAvailable = () => {
  try {
    const m = load();
    return !!(m && m.supportsAlternateIcons);
  } catch {
    return false;
  }
};

export const getAppIconName = (): string | null => {
  try {
    const m = load();
    return m ? m.getAppIconName() : null;
  } catch {
    return null;
  }
};

export const setAppIcon = async (name: 'Notes' | null) => {
  const m = load();
  if (!m) throw new Error('Alternate icons are not available in this build.');
  return m.setAlternateAppIcon(name);
};
