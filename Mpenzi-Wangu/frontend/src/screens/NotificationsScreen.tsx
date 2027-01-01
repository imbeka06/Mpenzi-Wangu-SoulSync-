import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import {
  Bell,
  CheckCheck,
  MessageCircle,
  Music,
  Calendar,
  PenTool,
  Image as ImageIcon,
} from 'lucide-react-native';
import { collection, onSnapshot, query, orderBy, limit } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTheme } from '../context/ThemeContext';
import {
  activityTarget,
  ActivityType,
  markActivityRead,
  markAllActivityRead,
  deleteActivity,
} from '../lib/activity';

const timeAgo = (iso: string): string => {
  const t = new Date(iso).getTime();
  if (isNaN(t)) return '';
  const mins = Math.floor(Math.max(0, Date.now() - t) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString();
};

export default function NotificationsScreen({
  coupleId,
  userId,
  onNavigate,
}: {
  coupleId: string;
  userId: string;
  onNavigate: (screen: string) => void;
}) {
  const { colors } = useTheme();
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    if (!coupleId) return;
    const q = query(
      collection(db, 'couples', coupleId, 'notifications'),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => {}
    );
    return () => unsub();
  }, [coupleId]);

  // Only updates from the partner. Your own actions are not news to you.
  const list = items.filter((i) => i.actorId && i.actorId !== userId);
  const unread = list.filter((i) => !(i.readBy || []).includes(userId));

  const iconFor = (type: ActivityType, color: string) => {
    switch (type) {
      case 'chat':
        return <MessageCircle color={color} size={18} />;
      case 'music':
        return <Music color={color} size={18} />;
      case 'mwezi':
        return <Calendar color={color} size={18} />;
      case 'sweetNotes':
        return <PenTool color={color} size={18} />;
      case 'gallery':
        return <ImageIcon color={color} size={18} />;
      default:
        return <Bell color={color} size={18} />;
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <View style={[styles.headerCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <Bell color={colors.primary} size={28} />
        <Text style={[styles.title, { color: colors.headerText }]}>Notifications</Text>
        <Text style={[styles.subtitle, { color: colors.subText }]}>
          {unread.length > 0
            ? `${unread.length} new update${unread.length === 1 ? '' : 's'} from your Mpenzi`
            : 'You are all caught up 💕'}
        </Text>
        {unread.length > 0 && (
          <TouchableOpacity
            style={[styles.markAllBtn, { backgroundColor: colors.primary }]}
            onPress={() => markAllActivityRead(coupleId, list, userId)}
          >
            <CheckCheck color="#FFF" size={15} />
            <Text style={styles.markAllText}>Mark all as read</Text>
          </TouchableOpacity>
        )}
        {list.length > 0 && (
          <TouchableOpacity
            style={styles.clearBtn}
            onPress={async () => {
              for (const item of list) await deleteActivity(coupleId, item.id);
            }}
          >
            <Text style={[styles.clearText, { color: colors.subText }]}>Clear all</Text>
          </TouchableOpacity>
        )}
      </View>

      {list.length === 0 ? (
        <View style={[styles.emptyBox, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Bell color={colors.subText} size={32} />
          <Text style={[styles.emptyText, { color: colors.subText }]}>
            No notifications yet. New messages, songs, notes, photos and Mwezi updates appear here.
          </Text>
        </View>
      ) : (
        list.map((item) => {
          const isUnread = !(item.readBy || []).includes(userId);
          const target = activityTarget[item.type as ActivityType] || 'home';
          return (
            <TouchableOpacity
              key={item.id}
              style={[
                styles.row,
                {
                  backgroundColor: colors.cardBg,
                  borderColor: isUnread ? colors.primary : colors.border,
                },
              ]}
              onPress={() => {
                markActivityRead(coupleId, item.id, userId).catch(() => {});
                onNavigate(target);
              }}
            >
              <View style={[styles.iconBox, { backgroundColor: colors.background }]}>
                {iconFor(item.type as ActivityType, colors.primary)}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: colors.inputText }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.rowBody, { color: colors.subText }]} numberOfLines={2}>
                  {item.body}
                </Text>
                <Text style={[styles.rowTime, { color: colors.subText }]}>{timeAgo(item.createdAt)}</Text>
              </View>
              {isUnread && <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} />}
            </TouchableOpacity>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, paddingBottom: 40 },
  headerCard: { borderRadius: 20, borderWidth: 1, padding: 18, alignItems: 'center', marginBottom: 14 },
  title: { fontSize: 20, fontWeight: '800', marginTop: 8 },
  subtitle: { fontSize: 12, marginTop: 4, textAlign: 'center' },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 14,
    marginTop: 12,
  },
  markAllText: { color: '#FFF', fontWeight: '800', fontSize: 12 },
  clearBtn: { paddingVertical: 8, paddingHorizontal: 10, marginTop: 4 },
  clearText: { fontSize: 11, fontWeight: '700' },
  emptyBox: { borderRadius: 20, borderWidth: 1, padding: 28, alignItems: 'center', gap: 10 },
  emptyText: { fontSize: 13, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 10,
  },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14, fontWeight: '800' },
  rowBody: { fontSize: 12, marginTop: 2 },
  rowTime: { fontSize: 10, marginTop: 4, fontWeight: '600' },
  unreadDot: { width: 10, height: 10, borderRadius: 5 },
});
