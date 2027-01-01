// In-app notifications. Each action (chat, music, Mwezi, notes, gallery) adds a
// small record in the couple space so the partner sees a card on Home and can
// tap it to open the right screen. The same call also sends a phone push.
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  updateDoc,
  arrayUnion,
} from 'firebase/firestore';
import { db } from './firebase';
import { sendPartnerPush } from './notifications';

export type ActivityType = 'chat' | 'music' | 'mwezi' | 'sweetNotes' | 'gallery';

// Which app screen a notification opens.
export const activityTarget: Record<ActivityType, string> = {
  chat: 'chat',
  music: 'music',
  mwezi: 'cycle',
  sweetNotes: 'sweetNotes',
  gallery: 'gallery',
};

export async function logActivity(params: {
  coupleId: string;
  actorId: string;
  type: ActivityType;
  title: string;
  body: string;
  targetId?: string;
}) {
  const { coupleId, actorId, type, title, body, targetId } = params;
  if (!coupleId || !actorId) return;
  try {
    await addDoc(collection(db, 'couples', coupleId, 'notifications'), {
      type,
      title,
      body: (body || '').slice(0, 140),
      targetId: targetId || '',
      actorId,
      readBy: [actorId],
      createdAt: new Date().toISOString(),
    });
  } catch {
    // In-app card is optional. Never block the main action.
  }
  try {
    await sendPartnerPush({
      coupleId,
      fromUserId: actorId,
      title,
      body: (body || '').slice(0, 140),
      data: { type, targetId: targetId || '' },
    });
  } catch {}
}

export async function markActivityRead(coupleId: string, id: string, userId: string) {
  if (!coupleId || !id || !userId) return;
  try {
    await updateDoc(doc(db, 'couples', coupleId, 'notifications', id), {
      readBy: arrayUnion(userId),
    });
  } catch {}
}

export async function markAllActivityRead(
  coupleId: string,
  items: { id: string; readBy?: string[] }[],
  userId: string
) {
  for (const item of items) {
    if ((item.readBy || []).includes(userId)) continue;
    await markActivityRead(coupleId, item.id, userId);
  }
}

export async function deleteActivity(coupleId: string, id: string) {
  if (!coupleId || !id) return;
  try {
    await deleteDoc(doc(db, 'couples', coupleId, 'notifications', id));
  } catch {}
}
