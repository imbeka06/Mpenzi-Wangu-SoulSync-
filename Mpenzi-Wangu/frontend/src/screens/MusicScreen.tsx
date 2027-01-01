import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  Alert,
  Vibration,
  Linking,
} from 'react-native';
import {
  Music,
  Play,
  Pause,
  Heart,
  Send,
  Radio,
  Star,
  Tv,
  Mic,
  PhoneCall,
  ChevronLeft,
  Disc,
  PlusCircle,
  Square,
  Trash2,
} from 'lucide-react-native';
import YoutubePlayer from 'react-native-youtube-iframe';
import { WebView } from 'react-native-webview';
import {
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { doc, onSnapshot, setDoc, collection, addDoc, query, orderBy, serverTimestamp, deleteDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTheme } from '../context/ThemeContext';
import { logActivity } from '../lib/activity';

// Short low bit rate voice jingles stored in chat messages.
const JINGLE_MAX_B64 = 800000;
const JINGLE_MAX_SECONDS = 60;
const JINGLE_RECORDING_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 32000,
  android: {
    extension: '.m4a',
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
  },
  ios: {
    extension: '.m4a',
    outputFormat: 'aac ',
    audioQuality: 64,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 32000,
  },
};

export default function MusicScreen({
  coupleId = '',
  userId = '',
  onStartVoiceCall,
}: {
  coupleId?: string;
  userId?: string;
  onStartVoiceCall?: () => void;
}) {
  const { colors } = useTheme();

  // Navigation State inside Music Screen
  const [activeTab, setActiveTab] = useState<
    'hub' | 'jamRoom' | 'songWall' | 'jingles'
  >('hub');

  // Jam Room States
  const [jamSource, setJamSource] = useState<'youtube' | 'spotify'>('youtube');
  const [isPlaying, setIsPlaying] = useState(false);
  const [youtubeVideoId, setYoutubeVideoId] = useState('mFBJtuQ1Llc');
  const [spotifyTrackId, setSpotifyTrackId] = useState('0KH3p7X1E3k4m4s3');
  const [songTitle, setSongTitle] = useState('Sauti Sol - Suzzanna 💕');
  const [dedicationNote, setDedicationNote] = useState('Our favorite road trip anthem!');

  // Per-Section Link Inputs in Jam Room
  const [youtubeJamInput, setYoutubeJamInput] = useState('');
  const [spotifyJamInput, setSpotifyJamInput] = useState('');

  // Dedicated Wall States & Active Tab
  const [wallTab, setWallTab] = useState<'youtube' | 'spotify'>('youtube');
  const [wallPlayingId, setWallPlayingId] = useState<string | null>(null);
  const [wallSongs, setWallSongs] = useState<any[]>([]);
  
  // Dedicated Wall Add Song Form Inputs
  const [showAddForm, setShowAddForm] = useState(false);
  const [wallSongTitle, setWallSongTitle] = useState('');
  const [wallSongUrl, setWallSongUrl] = useState('');
  const [wallSongNote, setWallSongNote] = useState('');

  // Voice Jingle Input
  const [jingleNote, setJingleNote] = useState('');
  const [jingleAudio, setJingleAudio] = useState<{ base64: string; ext: string; dur: number } | null>(null);
  const [sendingJingle, setSendingJingle] = useState(false);
  const jingleRecorder = useAudioRecorder(JINGLE_RECORDING_OPTIONS);
  const jingleState = useAudioRecorderState(jingleRecorder, 250);
  const jingleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPlayingRef = useRef(false);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // 1. Real-time Firestore Sync for Jam Room Session
  useEffect(() => {
    if (!coupleId) return;

    const sessionRef = doc(db, 'couples', coupleId, 'musicRoom', 'session');
    const unsubscribe = onSnapshot(sessionRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (data.isPlaying !== undefined) setIsPlaying(data.isPlaying);
        if (data.youtubeVideoId) setYoutubeVideoId(data.youtubeVideoId);
        if (data.spotifyTrackId) setSpotifyTrackId(data.spotifyTrackId);
        if (data.songTitle) setSongTitle(data.songTitle);
        if (data.dedicationNote) setDedicationNote(data.dedicationNote);
        if (data.jamSource) setJamSource(data.jamSource);
      }
    });

    return () => unsubscribe();
  }, [coupleId]);

  // 2. Real-time Firestore Sync for Dedicated Wall Songs
  useEffect(() => {
    if (!coupleId) return;

    const wallRef = collection(db, 'couples', coupleId, 'musicWall');
    const q = query(wallRef, orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedSongs = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      setWallSongs(fetchedSongs);
    });

    return () => unsubscribe();
  }, [coupleId]);

  // Handle Loading Music directly inside Jam Room
  const handleLoadJamYouTube = async () => {
    if (!youtubeJamInput.trim()) return;
    let videoId = youtubeJamInput.trim();
    if (videoId.includes('v=')) {
      videoId = videoId.split('v=')[1].split('&')[0];
    } else if (videoId.includes('youtu.be/')) {
      videoId = videoId.split('youtu.be/')[1].split('?')[0];
    }

    const title = `YouTube Song (${videoId})`;
    setYoutubeVideoId(videoId);
    setSongTitle(title);
    setIsPlaying(true);
    setYoutubeJamInput('');

    if (coupleId) {
      await setDoc(
        doc(db, 'couples', coupleId, 'musicRoom', 'session'),
        {
          youtubeVideoId: videoId,
          songTitle: title,
          dedicationNote: 'Listening together in YouTube Jam Room 💕',
          isPlaying: true,
          jamSource: 'youtube',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }
  };

  const handleLoadJamSpotify = async () => {
    if (!spotifyJamInput.trim()) return;
    let trackId = spotifyJamInput.trim();
    if (trackId.includes('track/')) {
      trackId = trackId.split('track/')[1].split('?')[0];
    }

    const title = `Spotify Track (${trackId})`;
    setSpotifyTrackId(trackId);
    setSongTitle(title);
    setIsPlaying(true);
    setSpotifyJamInput('');

    if (coupleId) {
      await setDoc(
        doc(db, 'couples', coupleId, 'musicRoom', 'session'),
        {
          spotifyTrackId: trackId,
          songTitle: title,
          dedicationNote: 'Listening together in Spotify Jam Room 💕',
          isPlaying: true,
          jamSource: 'spotify',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }
  };

  // Toggle Jam Room Sync Play/Pause
  const togglePlayPause = async () => {
    const nextState = !isPlaying;
    setIsPlaying(nextState);

    if (coupleId) {
      await setDoc(
        doc(db, 'couples', coupleId, 'musicRoom', 'session'),
        {
          isPlaying: nextState,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }
  };

  // Set Current Song as Home Screen Song of the Day Banner
  const handleSetSongOfTheDay = async () => {
    if (!coupleId) return;

    try {
      await setDoc(
        doc(db, 'couples', coupleId, 'settings', 'songOfTheDay'),
        {
          title: songTitle,
          artist: jamSource.toUpperCase(),
          dedication: dedicationNote || 'Always thinking of you 💕',
          setBy: 'Your Mpenzi',
          source: jamSource,
          youtubeVideoId,
          spotifyTrackId,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      logActivity({
        coupleId,
        actorId: userId,
        type: 'music',
        title: 'New Song of the Day 🌟',
        body: `${songTitle} — ${dedicationNote || 'With love'}`,
      });

      Alert.alert(
        'Song of the Day Set! 🌟',
        'Your partner will see this scrolling on their Home Screen marquee banner!'
      );
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  // Save New Song to Dedicated Songs Wall Subcollection
  const handleDeleteWallSong = async (song: any) => {
    if (!coupleId || !song?.id) return;
    Alert.alert('Delete song?', `Remove "${song.title}" from the wall?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDoc(doc(db, 'couples', coupleId, 'musicWall', song.id));
            if (wallPlayingId === song.id) setWallPlayingId(null);
          } catch (e: any) {
            Alert.alert('Delete Error', e?.message || 'Could not delete this song.');
          }
        },
      },
    ]);
  };

  const handleAddWallSong = async () => {
    if (!wallSongTitle.trim() || !wallSongUrl.trim()) {
      Alert.alert('Missing Info', 'Please enter a song title and link.');
      return;
    }

    let videoId = '';
    let trackId = '';

    if (wallTab === 'youtube') {
      videoId = wallSongUrl.trim();
      if (videoId.includes('v=')) videoId = videoId.split('v=')[1].split('&')[0];
      else if (videoId.includes('youtu.be/')) videoId = videoId.split('youtu.be/')[1].split('?')[0];
    } else {
      trackId = wallSongUrl.trim();
      if (trackId.includes('track/')) trackId = trackId.split('track/')[1].split('?')[0];
    }

    try {
      await addDoc(collection(db, 'couples', coupleId, 'musicWall'), {
        title: wallSongTitle,
        note: wallSongNote || 'Added with love 💕',
        url: wallSongUrl,
        type: wallTab,
        videoId,
        trackId,
        addedBy: userId,
        createdAt: new Date().toISOString(),
      });

      logActivity({
        coupleId,
        actorId: userId,
        type: 'music',
        title: 'New song on the Wall 🎵',
        body: wallSongTitle,
      });

      Alert.alert('Song Saved! 📜', `Added to your ${wallTab.toUpperCase()} Dedicated Wall!`);
      setWallSongTitle('');
      setWallSongUrl('');
      setWallSongNote('');
      setShowAddForm(false);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  // Record a real voice jingle with the phone microphone.
  const startJingleRecording = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone', 'Allow microphone access to record a voice jingle.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await jingleRecorder.prepareToRecordAsync();
      jingleRecorder.record();
      if (jingleTimerRef.current) clearTimeout(jingleTimerRef.current);
      jingleTimerRef.current = setTimeout(() => {
        stopJingleRecording();
      }, JINGLE_MAX_SECONDS * 1000);
    } catch (e: any) {
      Alert.alert('Record Error', e?.message || 'Could not start recording.');
    }
  };

  const stopJingleRecording = async () => {
    try {
      if (jingleTimerRef.current) {
        clearTimeout(jingleTimerRef.current);
        jingleTimerRef.current = null;
      }
      await jingleRecorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      const uri = jingleRecorder.uri;
      if (!uri) throw new Error('No recording file.');
      const file = new File(uri);
      const base64 = await file.base64();
      if (base64.length > JINGLE_MAX_B64) {
        Alert.alert('Jingle too long', 'Keep the voice jingle under 1 minute so it can be saved.');
        return;
      }
      const rawExt = uri.split('.').pop()?.toLowerCase() || 'm4a';
      const ext = /^[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : 'm4a';
      const dur = Math.max(1, Math.round((jingleState.durationMillis || 0) / 1000));
      setJingleAudio({ base64, ext, dur });
    } catch (e: any) {
      Alert.alert('Record Error', e?.message || 'Could not save recording.');
    }
  };

  // Send Voice Jingle Directly into Partner's Chat
  const handleSendVoiceJingleToChat = async () => {
    if (!coupleId) return;
    if (!jingleAudio && !jingleNote.trim()) {
      Alert.alert('Empty Jingle', 'Record a voice note or write a short note first.');
      return;
    }
    setSendingJingle(true);
    try {
      await addDoc(collection(db, 'couples', coupleId, 'messages'), {
        senderId: userId,
        text: `🎙️ Love Voice Jingle${jingleNote.trim() ? `: "${jingleNote.trim()}"` : ''}`,
        audioBase64: jingleAudio?.base64 || '',
        audioExt: jingleAudio?.ext || '',
        audioDur: jingleAudio?.dur || 0,
        createdAt: serverTimestamp(),
        type: 'voiceNote',
      });

      logActivity({
        coupleId,
        actorId: userId,
        type: 'chat',
        title: 'New voice jingle 🎙️',
        body: jingleNote || 'A voice note is waiting in Talk',
      });

      Alert.alert(
        'Jingle Sent! 💌',
        'Delivered to your chat. Both of you can play it in the Talk section.'
      );
      setJingleNote('');
      setJingleAudio(null);
      setActiveTab('hub');
    } catch (e: any) {
      Alert.alert('Error', e.message);
    } finally {
      setSendingJingle(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      {/* HEADER WITH BACK BUTTON */}
      <View style={[styles.headerCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        {activeTab !== 'hub' && (
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
            onPress={() => setActiveTab('hub')}
          >
            <ChevronLeft color={colors.primary} size={20} />
            <Text style={[styles.backText, { color: colors.primary }]}>Back to Cards</Text>
          </TouchableOpacity>
        )}

        <Radio color={colors.primary} size={32} />
        <Text style={[styles.title, { color: colors.headerText }]}>Love Playlist Hub 💕</Text>
        <Text style={[styles.subtitle, { color: colors.subText }]}>
          Virtual Music Dates, Shared Playlists & Audio Notes
        </Text>
      </View>

      {/* VIEW 1: MAIN ARRANGED CARDS MENU */}
      {activeTab === 'hub' && (
        <View style={styles.gridContainer}>
          <TouchableOpacity
            style={[styles.hubCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
            onPress={() => setActiveTab('jamRoom')}
          >
            <View style={[styles.cardIconBox, { backgroundColor: '#E53E3E20' }]}>
              <Radio color="#E53E3E" size={28} />
            </View>
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>Virtual Jam Room 📻</Text>
            <Text style={[styles.cardDesc, { color: colors.subText }]}>
              Live music playback, add songs on the fly, talk over music & send heartbeat vibes
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.hubCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
            onPress={() => setActiveTab('songWall')}
          >
            <View style={[styles.cardIconBox, { backgroundColor: '#1DB95420' }]}>
              <Disc color="#1DB954" size={28} />
            </View>
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>Dedicated Songs Wall 📜</Text>
            <Text style={[styles.cardDesc, { color: colors.subText }]}>
              Categorized YouTube tracks & Spotify playlists with custom notes
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.hubCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}
            onPress={() => setActiveTab('jingles')}
          >
            <View style={[styles.cardIconBox, { backgroundColor: '#8E44AD20' }]}>
              <Mic color="#8E44AD" size={28} />
            </View>
            <Text style={[styles.cardTitle, { color: colors.inputText }]}>Love Voice Jingles 🎙️</Text>
            <Text style={[styles.cardDesc, { color: colors.subText }]}>
              Record audio notes with sweet messages sent directly into your chat timeline
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* VIEW 2: JAM ROOM (WITH SEPARATE YOUTUBE/SPOTIFY INPUTS & VOICE CALL) */}
      {activeTab === 'jamRoom' && (
        <View style={[styles.subCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Text style={[styles.subCardTitle, { color: colors.primary }]}>🔴 LIVE JAM ROOM — MUSIC DATE</Text>

          {/* Source Switcher Tabs */}
          <View style={styles.sourceToggleRow}>
            <TouchableOpacity
              style={[
                styles.sourceTab,
                { backgroundColor: jamSource === 'youtube' ? '#E53E3E' : colors.background, borderColor: colors.border },
              ]}
              onPress={() => setJamSource('youtube')}
            >
              <Tv color={jamSource === 'youtube' ? '#FFF' : colors.inputText} size={16} />
              <Text style={{ fontWeight: '800', color: jamSource === 'youtube' ? '#FFF' : colors.inputText }}>YouTube Free</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.sourceTab,
                { backgroundColor: jamSource === 'spotify' ? '#1DB954' : colors.background, borderColor: colors.border },
              ]}
              onPress={() => setJamSource('spotify')}
            >
              <Music color={jamSource === 'spotify' ? '#FFF' : colors.inputText} size={16} />
              <Text style={{ fontWeight: '800', color: jamSource === 'spotify' ? '#FFF' : colors.inputText }}>Spotify Sync</Text>
            </TouchableOpacity>
          </View>

          {/* Talk Over Music Voice Call Button */}
          <TouchableOpacity style={[styles.callOverlayBtn, { backgroundColor: colors.primary }]} onPress={onStartVoiceCall}>
            <PhoneCall color="#FFF" size={18} />
            <Text style={styles.callOverlayText}>Talk Over Music (Voice Call) 📞</Text>
          </TouchableOpacity>

          {/* PER-SECTION LINK INPUTS */}
          {jamSource === 'youtube' ? (
            <View style={styles.inRoomInputRow}>
              <TextInput
                style={[styles.miniInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText }]}
                placeholder="Paste YouTube URL to play now..."
                placeholderTextColor="#A0AEC0"
                value={youtubeJamInput}
                onChangeText={setYoutubeJamInput}
              />
              <TouchableOpacity style={[styles.miniLoadBtn, { backgroundColor: colors.primary }]} onPress={handleLoadJamYouTube}>
                <PlusCircle color="#FFF" size={20} />
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.inRoomInputRow}>
              <TextInput
                style={[styles.miniInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText }]}
                placeholder="Paste Spotify track URL..."
                placeholderTextColor="#A0AEC0"
                value={spotifyJamInput}
                onChangeText={setSpotifyJamInput}
              />
              <TouchableOpacity style={[styles.miniLoadBtn, { backgroundColor: '#1DB954' }]} onPress={handleLoadJamSpotify}>
                <PlusCircle color="#FFF" size={20} />
              </TouchableOpacity>
            </View>
          )}

          {/* PLAYERS */}
          {jamSource === 'youtube' ? (
            <View style={styles.playerContainer}>
              <YoutubePlayer
                height={190}
                play={isPlaying}
                key={`yt-${youtubeVideoId}`}
                videoId={youtubeVideoId}
                onChangeState={(state: string) => {
                  const syncPlay = (playing: boolean) => {
                    setIsPlaying(playing);
                    if (coupleId) {
                      setDoc(
                        doc(db, 'couples', coupleId, 'musicRoom', 'session'),
                        { isPlaying: playing, updatedAt: new Date().toISOString() },
                        { merge: true }
                      ).catch(() => {});
                    }
                  };
                  if (state === 'ended') {
                    syncPlay(false);
                  } else if (state === 'playing' && !isPlayingRef.current) {
                    syncPlay(true);
                  } else if (state === 'paused' && isPlayingRef.current) {
                    syncPlay(false);
                  }
                }}
              />
            </View>
          ) : (
            <View style={styles.spotifyFrameContainer}>
              <WebView
                key={`sp-${spotifyTrackId}-${isPlaying}`}
                style={{ height: 180, borderRadius: 16 }}
                source={{
                  uri: `https://open.spotify.com/embed/track/${spotifyTrackId}?utm_source=generator&theme=0&autoplay=${isPlaying ? 1 : 0}`,
                }}
                allowsInlineMediaPlayback={true}
                mediaPlaybackRequiresUserAction={false}
              />
            </View>
          )}

          <Text style={[styles.songTitle, { color: colors.headerText }]}>{songTitle}</Text>
          <Text style={[styles.dedicationText, { color: colors.subText }]}>"{dedicationNote}"</Text>

          {/* Controls */}
          <View style={styles.controlsRow}>
            <TouchableOpacity style={[styles.playPauseBtn, { backgroundColor: colors.primary }]} onPress={togglePlayPause}>
              {isPlaying ? <Pause color="#FFF" size={22} /> : <Play color="#FFF" size={22} />}
            </TouchableOpacity>

            <TouchableOpacity style={[styles.vibeBtn, { backgroundColor: '#E53E3E' }]} onPress={() => Vibration.vibrate([0, 150, 100, 150])}>
              <Heart color="#FFF" size={22} fill="#FFF" />
            </TouchableOpacity>
          </View>

          {/* Set as Home Banner Ticker Button */}
          <TouchableOpacity style={[styles.tickerSetBtn, { backgroundColor: colors.background, borderColor: colors.border }]} onPress={handleSetSongOfTheDay}>
            <Star color="#F1C40F" size={16} fill="#F1C40F" />
            <Text style={[styles.tickerSetText, { color: colors.inputText }]}>Set as Home Screen "Song of the Day" Banner 🌟</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* VIEW 3: DEDICATED SONGS WALL (NO CALL BUTTON HERE, SEPARATE ADD FORMS) */}
      {activeTab === 'songWall' && (
        <View style={{ gap: 15 }}>
          <Text style={[styles.subCardTitle, { color: colors.headerText }]}>Our Dedicated Songs Wall 📜</Text>

          {/* Category Toggle Tabs */}
          <View style={styles.sourceToggleRow}>
            <TouchableOpacity
              style={[styles.sourceTab, { backgroundColor: wallTab === 'youtube' ? '#E53E3E' : colors.cardBg, borderColor: colors.border }]}
              onPress={() => setWallTab('youtube')}
            >
              <Tv color={wallTab === 'youtube' ? '#FFF' : colors.inputText} size={16} />
              <Text style={{ fontWeight: '800', color: wallTab === 'youtube' ? '#FFF' : colors.inputText }}>🔴 YouTube Tracks</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.sourceTab, { backgroundColor: wallTab === 'spotify' ? '#1DB954' : colors.cardBg, borderColor: colors.border }]}
              onPress={() => setWallTab('spotify')}
            >
              <Music color={wallTab === 'spotify' ? '#FFF' : colors.inputText} size={16} />
              <Text style={{ fontWeight: '800', color: wallTab === 'spotify' ? '#FFF' : colors.inputText }}>🟢 Spotify Playlists</Text>
            </TouchableOpacity>
          </View>

          {/* Add Song Toggle Button */}
          <TouchableOpacity
            style={[styles.addSongToggleBtn, { backgroundColor: colors.primary }]}
            onPress={() => setShowAddForm(!showAddForm)}
          >
            <PlusCircle color="#FFF" size={18} />
            <Text style={styles.addSongToggleText}>{showAddForm ? 'Close Form' : `Add ${wallTab.toUpperCase()} Track`}</Text>
          </TouchableOpacity>

          {/* Add Song Form */}
          {showAddForm && (
            <View style={[styles.addFormCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText }]}
                placeholder="Song Title & Artist..."
                placeholderTextColor="#A0AEC0"
                value={wallSongTitle}
                onChangeText={setWallSongTitle}
              />
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText }]}
                placeholder={wallTab === 'youtube' ? 'Paste YouTube URL...' : 'Paste Spotify Track/Playlist URL...'}
                placeholderTextColor="#A0AEC0"
                value={wallSongUrl}
                onChangeText={setWallSongUrl}
              />
              <TextInput
                style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText }]}
                placeholder="Write your custom dedication note..."
                placeholderTextColor="#A0AEC0"
                value={wallSongNote}
                onChangeText={setWallSongNote}
              />
              <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.primary }]} onPress={handleAddWallSong}>
                <Send color="#FFF" size={16} />
                <Text style={styles.submitText}>Save to Wall</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Song List */}
          {wallSongs
            .filter((s) => s.type === wallTab)
            .map((song) => {
              const playing = wallPlayingId === song.id;
              return (
                <View key={song.id} style={[styles.songCard, { backgroundColor: colors.cardBg, borderColor: colors.border, flexDirection: 'column' }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%' }}>
                    {song.type === 'spotify' ? (
                      <Music color="#1DB954" size={22} />
                    ) : (
                      <Heart color={colors.primary} size={22} fill={colors.primary} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.songTitleText, { color: colors.inputText }]}>{song.title}</Text>
                      <Text style={[styles.songNoteText, { color: colors.subText }]}>"{song.note}"</Text>
                    </View>
                    <TouchableOpacity onPress={() => setWallPlayingId(playing ? null : song.id)}>
                      {playing ? <Pause color={colors.primary} size={18} /> : <Play color={colors.primary} size={18} />}
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDeleteWallSong(song)}>
                      <Trash2 color="#E53E3E" size={18} />
                    </TouchableOpacity>
                  </View>
                  {playing && (
                    <View style={{ width: '100%', marginTop: 10 }}>
                      {song.type === 'spotify' ? (
                        <WebView
                          style={{ height: 152, borderRadius: 12 }}
                          source={{
                            uri: `https://open.spotify.com/embed/track/${song.trackId || '0KH3p7X1E3k4m4s3'}?utm_source=generator&theme=0&autoplay=1`,
                          }}
                          allowsInlineMediaPlayback={true}
                          mediaPlaybackRequiresUserAction={false}
                        />
                      ) : (
                        <YoutubePlayer height={180} play={true} videoId={song.videoId || 'mFBJtuQ1Llc'} />
                      )}
                    </View>
                  )}
                </View>
              );
            })}
        </View>
      )}

      {/* VIEW 4: LOVE VOICE JINGLES (DELIVERS DIRECTLY TO CHAT) */}
      {activeTab === 'jingles' && (
        <View style={[styles.subCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          <Text style={[styles.subCardTitle, { color: colors.inputText }]}>Record Voice Love Jingle 🎙️</Text>
          <Text style={[styles.cardDesc, { color: colors.subText, marginBottom: 15 }]}>
            Record an audio love note and attach a sweet message. It will be delivered straight to your Chat timeline for both of you to hear!
          </Text>

          <TextInput
            style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText }]}
            placeholder="Add a sweet accompanying note..."
            placeholderTextColor="#A0AEC0"
            value={jingleNote}
            onChangeText={setJingleNote}
          />

          {jingleAudio ? (
            <View style={[styles.jingleReadyBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              <Mic color={colors.primary} size={16} />
              <Text style={{ color: colors.inputText, fontSize: 12, fontWeight: '700', flex: 1, marginLeft: 8 }}>
                Voice jingle ready · {jingleAudio.dur}s
              </Text>
              <TouchableOpacity onPress={() => setJingleAudio(null)}>
                <Trash2 color="#E53E3E" size={16} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[
                styles.recordBtn,
                { backgroundColor: jingleState.isRecording ? '#E53E3E' : colors.primary, opacity: sendingJingle ? 0.6 : 1 },
              ]}
              onPress={jingleState.isRecording ? stopJingleRecording : startJingleRecording}
              disabled={sendingJingle}
            >
              {jingleState.isRecording ? <Square color="#FFF" size={20} /> : <Mic color="#FFF" size={24} />}
              <Text style={styles.recordText}>
                {jingleState.isRecording
                  ? `Stop Recording (${Math.round((jingleState.durationMillis || 0) / 1000)}s)`
                  : 'Record Voice Jingle (up to 1 minute)'}
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.recordBtn, { backgroundColor: colors.primary, marginTop: 10, opacity: sendingJingle ? 0.6 : 1 }]}
            onPress={handleSendVoiceJingleToChat}
            disabled={sendingJingle}
          >
            <Send color="#FFF" size={18} />
            <Text style={styles.recordText}>{sendingJingle ? 'Sending...' : 'Send Jingle to Chat 💌'}</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20 },
  headerCard: { padding: 20, borderRadius: 24, alignItems: 'center', borderWidth: 1, marginBottom: 20 },
  backBtn: { flexDirection: 'row', alignItems: 'center', position: 'absolute', top: 15, left: 15, padding: 8, borderRadius: 16, borderWidth: 1, gap: 4 },
  backText: { fontSize: 11, fontWeight: '700' },
  title: { fontSize: 22, fontWeight: '800', marginTop: 10 },
  subtitle: { fontSize: 12, marginTop: 2 },

  gridContainer: { gap: 15 },
  hubCard: { padding: 20, borderRadius: 22, borderWidth: 1, gap: 8 },
  cardIconBox: { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 17, fontWeight: '800' },
  cardDesc: { fontSize: 12 },

  subCard: { padding: 20, borderRadius: 24, borderWidth: 1, alignItems: 'center', width: '100%' },
  subCardTitle: { fontSize: 16, fontWeight: '800', marginBottom: 12 },

  sourceToggleRow: { flexDirection: 'row', gap: 10, width: '100%', marginBottom: 12 },
  sourceTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 12, borderRadius: 16, borderWidth: 1, gap: 6 },

  callOverlayBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 18, gap: 8, marginBottom: 12 },
  callOverlayText: { color: '#FFF', fontWeight: '800', fontSize: 12 },

  inRoomInputRow: { flexDirection: 'row', gap: 8, width: '100%', marginBottom: 12 },
  miniInput: { flex: 1, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, fontSize: 12 },
  miniLoadBtn: { padding: 8, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },

  playerContainer: { width: '100%', borderRadius: 16, overflow: 'hidden', marginBottom: 10 },
  spotifyFrameContainer: { width: '100%', borderRadius: 16, overflow: 'hidden', marginBottom: 10 },

  songTitle: { fontSize: 16, fontWeight: '800', marginTop: 4 },
  dedicationText: { fontSize: 12, fontStyle: 'italic', marginTop: 2 },

  controlsRow: { flexDirection: 'row', gap: 15, marginTop: 12, marginBottom: 12, alignItems: 'center' },
  playPauseBtn: { padding: 14, borderRadius: 30 },
  vibeBtn: { padding: 14, borderRadius: 30 },

  tickerSetBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, gap: 6 },
  tickerSetText: { fontSize: 11, fontWeight: '700' },

  addSongToggleBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 14, gap: 6, marginBottom: 10 },
  addSongToggleText: { color: '#FFF', fontWeight: '800', fontSize: 12 },

  addFormCard: { padding: 16, borderRadius: 18, borderWidth: 1, width: '100%', gap: 10, marginBottom: 15 },
  input: { width: '100%', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, fontSize: 12 },
  submitBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 14, gap: 6, justifyContent: 'center' },
  submitText: { color: '#FFF', fontWeight: '800', fontSize: 12 },

  songCard: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 18, borderWidth: 1, gap: 12, width: '100%', marginBottom: 8 },
  songTitleText: { fontSize: 14, fontWeight: '700' },
  songNoteText: { fontSize: 12, fontStyle: 'italic' },

  recordBtn: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 22, borderRadius: 25, gap: 10, marginTop: 10 },
  jingleReadyBox: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 14, borderWidth: 1, width: '100%' },
  recordText: { color: '#FFF', fontWeight: '800', fontSize: 14 },
});