// Developer test spaces. Each persona is a real account in a real couple
// space, so you can test two partners in one space and two spaces side by side.
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from '@firebase/auth';
import { doc, getDoc, runTransaction, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { Gender } from './gender';

export interface DevPersona {
  id: string;
  name: string;
  gender: Gender;
  email: string;
}

export interface DevSpace {
  code: string;
  title: string;
  personas: DevPersona[];
}

const devPassword = () =>
  process.env.EXPO_PUBLIC_DEV_PASSWORD || 'MwDev#9182Space';

export const DEV_SPACES: DevSpace[] = [
  {
    code: 'DEV001',
    title: 'Couple 1 · Male + Female',
    personas: [
      { id: 'c1m', name: 'Kevin', gender: 'male', email: 'dev.c1m@mpenzi-wangu.app' },
      { id: 'c1f', name: 'Amina', gender: 'female', email: 'dev.c1f@mpenzi-wangu.app' },
    ],
  },
  {
    code: 'DEV002',
    title: 'Couple 2 · Male + Female',
    personas: [
      { id: 'c2m', name: 'Brian', gender: 'male', email: 'dev.c2m@mpenzi-wangu.app' },
      { id: 'c2f', name: 'Zawadi', gender: 'female', email: 'dev.c2f@mpenzi-wangu.app' },
    ],
  },
  {
    code: 'DEV003',
    title: 'Couple 3 · Male + Male',
    personas: [
      { id: 'c3a', name: 'Tunde', gender: 'male', email: 'dev.c3a@mpenzi-wangu.app' },
      { id: 'c3b', name: 'Juma', gender: 'male', email: 'dev.c3b@mpenzi-wangu.app' },
    ],
  },
  {
    code: 'DEV004',
    title: 'Couple 4 · Female + Female',
    personas: [
      { id: 'c4a', name: 'Nia', gender: 'female', email: 'dev.c4a@mpenzi-wangu.app' },
      { id: 'c4b', name: 'Sifa', gender: 'female', email: 'dev.c4b@mpenzi-wangu.app' },
    ],
  },
];

const signInOrCreate = async (email: string, password: string) => {
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return cred.user.uid;
  } catch (error: any) {
    const invalidCodes = [
      'auth/invalid-credential',
      'auth/invalid-login-credentials',
      'auth/wrong-password',
      'auth/user-not-found',
    ];
    if (!invalidCodes.includes(error?.code)) {
      throw error;
    }
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      return cred.user.uid;
    } catch (createError: any) {
      if (createError?.code === 'auth/email-already-in-use') {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        return cred.user.uid;
      }
      throw createError;
    }
  }
};

// Log in as one dev persona. The first persona creates the space; the second
// joins it. Space codes are fixed (DEV001..DEV004) so both partners meet.
export async function openDevPersona(
  space: DevSpace,
  persona: DevPersona
): Promise<{ uid: string; coupleId: string }> {
  const password = devPassword();
  const uid = await signInOrCreate(persona.email, password);
  const now = new Date().toISOString();
  const coupleRef = doc(db, 'couples', space.code);

  // Create the space when it does not exist yet. Rules deny reads of missing
  // docs, so a failed read just means "not there".
  let exists = false;
  try {
    const snap = await getDoc(coupleRef);
    exists = snap.exists();
  } catch {
    exists = false;
  }
  if (!exists) {
    try {
      await setDoc(coupleRef, {
        coupleId: space.code,
        ownerId: uid,
        members: [uid],
        status: 'waiting',
        isDev: true,
        genders: { [uid]: persona.gender },
        createdAt: now,
      });
    } catch (createError: any) {
      if (createError?.code !== 'permission-denied') throw createError;
    }
  }

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(coupleRef);
    if (!snap.exists()) throw new Error('DEV_SPACE_MISSING');
    const data = snap.data();
    const members: string[] = data.members || [];
    const currentGenders: Record<string, string> = data.genders || {};
    if (members.includes(uid)) {
      if (currentGenders[uid] !== persona.gender) {
        transaction.update(coupleRef, {
          genders: { ...currentGenders, [uid]: persona.gender },
        });
      }
      return;
    }
    if (members.length >= 2) throw new Error('DEV_SPACE_FULL');
    transaction.update(coupleRef, {
      members: [...members, uid],
      status: 'connected',
      genders: { ...currentGenders, [uid]: persona.gender },
      connectedAt: now,
    });
  });

  await setDoc(
    doc(db, 'users', uid),
    {
      email: persona.email,
      coupleId: space.code,
      gender: persona.gender,
      displayName: persona.name,
      updatedAt: now,
    },
    { merge: true }
  );

  return { uid, coupleId: space.code };
}
