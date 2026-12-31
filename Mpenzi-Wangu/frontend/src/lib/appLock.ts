// App lock for this phone only. The setting lives on the device, not in the
// cloud, so each phone can use its own fingerprint or password.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Crypto from 'expo-crypto';

export type LockMode = 'off' | 'biometric' | 'password';

export type LockConfig = {
  mode: LockMode;
  passwordHash: string;
  salt: string;
};

const STORAGE_KEY = 'mw.appLock.v1';
const DEFAULT_CONFIG: LockConfig = { mode: 'off', passwordHash: '', salt: '' };

export const getLockConfig = async (): Promise<LockConfig> => {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw);
    const mode: LockMode =
      parsed?.mode === 'biometric' || parsed?.mode === 'password' ? parsed.mode : 'off';
    return {
      mode,
      passwordHash: parsed?.passwordHash || '',
      salt: parsed?.salt || '',
    };
  } catch {
    return DEFAULT_CONFIG;
  }
};

const saveLockConfig = async (config: LockConfig) => {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(config));
};

export const isBiometricAvailable = async (): Promise<boolean> => {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) return false;
    return await LocalAuthentication.isEnrolledAsync();
  } catch {
    return false;
  }
};

export const setLockOff = async () => {
  await saveLockConfig(DEFAULT_CONFIG);
};

export const setBiometricLock = async () => {
  const config = await getLockConfig();
  await saveLockConfig({ ...config, mode: 'biometric' });
};

const hashPassword = async (password: string, salt: string) =>
  Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${password}`);

export const setPasswordLock = async (password: string) => {
  const bytes = await Crypto.getRandomBytesAsync(16);
  const salt = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const passwordHash = await hashPassword(password, salt);
  await saveLockConfig({ mode: 'password', passwordHash, salt });
};

export const verifyPassword = async (password: string): Promise<boolean> => {
  const config = await getLockConfig();
  if (config.mode !== 'password' || !config.passwordHash) return false;
  const hash = await hashPassword(password, config.salt);
  return hash === config.passwordHash;
};

export const authenticateBiometric = async (): Promise<boolean> => {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock Mpenzi-Wangu',
      cancelLabel: 'Cancel',
    });
    return !!result.success;
  } catch {
    return false;
  }
};
