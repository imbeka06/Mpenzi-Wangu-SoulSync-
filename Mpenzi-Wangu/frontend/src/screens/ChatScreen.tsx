import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
} from 'react-native';
import {
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
  doc,
  updateDoc,
} from 'firebase/firestore';
import { Send, Phone, Video, Smile, Play } from 'lucide-react-native';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { db } from '../lib/firebase';
import { useTheme } from '../context/ThemeContext';
import { logActivity } from '../lib/activity';
import CallOverlay from '../components/CallOverlay';

// Decode a base64 voice note into bytes so it can play from a temp file.
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const decodeBase64 = (b64: string): Uint8Array => {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let p = 0;
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = B64_CHARS.indexOf(clean[i]);
    if (v < 0) continue;
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[p++] = (buffer >> bits) & 0xff;
    }
  }
  return out.slice(0, p);
};

// Short time label like "14:05" for a message timestamp.
const formatTime = (ts: any): string => {
  const d = ts?.toDate ? ts.toDate() : ts ? new Date(ts) : null;
  if (!d || isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const EMOJI_CATEGORIES = {
  Love: ['💕', '💖', '🥰', '❤️', '💌', '🌹', '💋', '💍'],
  Ewe: ['🐑', '🐐', '🧸', '🌾', '🐾', '🌸'],
  Moon: ['🌙', '🌕', '🌒', '✨', '⭐', '🌌'],
  Flags: ['🇰🇪', '🇹ℤ', '🇺🇬', '🇷🇼', '🇿🇦', '🇬🇧', '🇺🇸'],
};

export default function ChatScreen({
  coupleId,
  userId,
}: {
  coupleId: string;
  userId: string;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  // Chat State
  const [messages, setMessages] = useState<any[]>([]);
  const [inputText, setInputText] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);
  const [activeCategory, setActiveCategory] = useState<
    'Love' | 'Ewe' | 'Moon' | 'Flags'
  >('Love');

  // Call Overlay State
  const [isCallOpen, setIsCallOpen] = useState(false);
  const [activeCallType, setActiveCallType] = useState<'Voice' | 'Video'>('Voice');

  // Voice note playback
  const playerRef = useRef<any>(null);
  const [playingId, setPlayingId] = useState('');

  const playMessageAudio = async (item: any) => {
    if (!item?.audioBase64) return;
    try {
      if (playerRef.current) {
        try {
          playerRef.current.remove?.();
        } catch {}
        playerRef.current = null;
      }
      const ext = item.audioExt || 'm4a';
      const file = new File(Paths.cache, `chat-voice-${item.id}-${Date.now()}.${ext}`);
      if (file.exists) file.delete();
      file.create();
      await file.write(decodeBase64(item.audioBase64));
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      const p = createAudioPlayer({ uri: file.uri });
      p.play();
      playerRef.current = p;
      setPlayingId(item.id);
    } catch (e: any) {
      Alert.alert('Play Error', e?.message || 'Could not play this voice note.');
    }
  };

  // Listen to Firestore Real-Time Chat Messages
  useEffect(() => {
    const messagesRef = collection(db, 'couples', coupleId, 'messages');
    const q = query(messagesRef, orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedMessages = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
        // True while the message is only on this phone (no internet yet).
        pending: doc.metadata.hasPendingWrites,
      }));
      setMessages(fetchedMessages);
    });

    return () => unsubscribe();
  }, [coupleId]);

  // Mark the partner's messages as read while this chat is open.
  useEffect(() => {
    if (!userId) return;
    messages.forEach((m) => {
      if (m.senderId && m.senderId !== userId && !m.readAt) {
        updateDoc(doc(db, 'couples', coupleId, 'messages', m.id), {
          readAt: serverTimestamp(),
        }).catch(() => {});
      }
    });
  }, [messages, userId, coupleId]);

  // Send Message Handler
  const sendMessage = async () => {
    if (!inputText.trim()) return;
    const messageText = inputText;
    setInputText('');

    try {
      await addDoc(collection(db, 'couples', coupleId, 'messages'), {
        text: messageText,
        senderId: userId,
        createdAt: serverTimestamp(),
        readAt: null,
      });
      logActivity({
        coupleId,
        actorId: userId,
        type: 'chat',
        title: 'New message from Mpenzi 💕',
        body: messageText,
      });
    } catch (e) {
      console.log('Error sending message:', e);
    }
  };

  // Launch Voice or Video Call Overlay
  const handleStartCall = (type: 'Voice' | 'Video') => {
    setActiveCallType(type);
    setIsCallOpen(true);
  };

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.container, { backgroundColor: colors.background }]}
      keyboardVerticalOffset={insets.top}
    >
      {/* Top Header Bar with Call Triggers */}
      <View
        style={[
          styles.topCallBar,
          { backgroundColor: colors.cardBg, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.callHeaderTitle, { color: colors.headerText }]}>
          Talk with Mpenzi 💕
        </Text>
        <View style={styles.callIconGroup}>
          <TouchableOpacity
            style={[
              styles.callButton,
              { backgroundColor: colors.background, borderColor: colors.border },
            ]}
            onPress={() => handleStartCall('Voice')}
          >
            <Phone color={colors.primary} size={18} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.callButton,
              { backgroundColor: colors.background, borderColor: colors.border },
            ]}
            onPress={() => handleStartCall('Video')}
          >
            <Video color={colors.primary} size={18} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Messages Feed */}
      <FlatList
        inverted
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.messagesList}
        renderItem={({ item }) => {
          const isMe = item.senderId === userId;
          return (
            <View
              style={[
                styles.bubble,
                isMe
                  ? {
                      backgroundColor: colors.primary,
                      alignSelf: 'flex-end',
                      borderBottomRightRadius: 2,
                    }
                  : {
                      backgroundColor: colors.cardBg,
                      borderColor: colors.border,
                      alignSelf: 'flex-start',
                      borderBottomLeftRadius: 2,
                      borderWidth: 1,
                    },
              ]}
            >
              {!!item.audioBase64 && (
                <TouchableOpacity
                  style={[
                    styles.voiceRow,
                    { backgroundColor: isMe ? 'rgba(255,255,255,0.22)' : colors.background },
                  ]}
                  onPress={() => playMessageAudio(item)}
                >
                  <Play color={isMe ? '#FFF' : colors.primary} size={14} />
                  <Text style={{ color: isMe ? '#FFF' : colors.primary, fontWeight: '800', fontSize: 12, marginLeft: 6 }}>
                    {playingId === item.id ? 'Playing voice note' : 'Play voice note'}
                    {item.audioDur ? ` (${item.audioDur}s)` : ''}
                  </Text>
                </TouchableOpacity>
              )}
              {!!item.text && (
                <Text
                  style={{
                    color: isMe ? '#FFFFFF' : colors.inputText,
                    fontSize: 15,
                    fontWeight: '500',
                  }}
                >
                  {item.text}
                </Text>
              )}
              {(!!formatTime(item.createdAt) || (isMe && item.pending)) && (
                <Text
                  style={{
                    color: isMe ? 'rgba(255,255,255,0.85)' : colors.subText,
                    fontSize: 10,
                    marginTop: 3,
                    alignSelf: 'flex-end',
                    fontWeight: '600',
                  }}
                >
                  {isMe
                    ? item.pending
                      ? 'Sending…'
                      : item.readAt
                        ? `Sent ${formatTime(item.createdAt)} · Seen ${formatTime(item.readAt)}`
                        : `Sent ${formatTime(item.createdAt)}`
                    : formatTime(item.createdAt)}
                </Text>
              )}
            </View>
          );
        }}
      />

      {/* Emoji Keyboard Picker Drawer */}
      {showEmojis && (
        <View
          style={[
            styles.emojiPickerContainer,
            { backgroundColor: colors.cardBg, borderColor: colors.border },
          ]}
        >
          {/* Category Selector Tabs */}
          <View style={[styles.categoryHeader, { borderColor: colors.border }]}>
            {(
              Object.keys(EMOJI_CATEGORIES) as Array<
                keyof typeof EMOJI_CATEGORIES
              >
            ).map((cat) => (
              <TouchableOpacity
                key={cat}
                style={[
                  styles.categoryTab,
                  activeCategory === cat && { backgroundColor: colors.primary },
                ]}
                onPress={() => setActiveCategory(cat)}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color:
                      activeCategory === cat ? '#FFFFFF' : colors.subText,
                  }}
                >
                  {cat}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Emoji Grid */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.emojiGrid}
          >
            {EMOJI_CATEGORIES[activeCategory].map((emoji, index) => (
              <TouchableOpacity
                key={index}
                style={styles.emojiItem}
                onPress={() => setInputText((prev) => prev + emoji)}
              >
                <Text style={styles.emojiText}>{emoji}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Bottom Message Input Bar */}
      <View
        style={[
          styles.inputBar,
          { backgroundColor: colors.cardBg, borderColor: colors.border },
        ]}
      >
        <TouchableOpacity
          style={styles.emojiToggle}
          onPress={() => setShowEmojis(!showEmojis)}
        >
          <Smile color={colors.primary} size={22} />
        </TouchableOpacity>

        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: colors.background,
              borderColor: colors.border,
              color: colors.inputText,
            },
          ]}
          placeholder="Send a sweet message..."
          placeholderTextColor="#A0AEC0"
          value={inputText}
          onChangeText={setInputText}
        />

        <TouchableOpacity
          style={[styles.sendButton, { backgroundColor: colors.primary }]}
          onPress={sendMessage}
        >
          <Send color="#FFFFFF" size={18} />
        </TouchableOpacity>
      </View>

      {/* Functional Voice / Video Call Overlay Modal */}
      <CallOverlay
        coupleId={coupleId}
        userId={userId}
        isOpen={isCallOpen}
        callType={activeCallType}
        onClose={() => setIsCallOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topCallBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  callHeaderTitle: { fontSize: 16, fontWeight: '800' },
  callIconGroup: { flexDirection: 'row', gap: 10 },
  callButton: {
    padding: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  messagesList: { padding: 15 },
  bubble: {
    padding: 12,
    borderRadius: 18,
    marginVertical: 4,
    maxWidth: '80%',
  },
  voiceRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 10, borderRadius: 12, marginBottom: 6, alignSelf: 'flex-start' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderTopWidth: 1,
    gap: 10,
  },
  emojiToggle: { padding: 5 },
  input: {
    flex: 1,
    borderRadius: 25,
    paddingHorizontal: 18,
    paddingVertical: 10,
    fontSize: 15,
    borderWidth: 1,
  },
  sendButton: { padding: 12, borderRadius: 25 },
  emojiPickerContainer: {
    borderTopWidth: 1,
    paddingVertical: 8,
  },
  categoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderBottomWidth: 1,
    paddingBottom: 6,
  },
  categoryTab: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
  },
  emojiGrid: { paddingHorizontal: 15, paddingVertical: 10, gap: 12 },
  emojiItem: { padding: 6 },
  emojiText: { fontSize: 24 },
});