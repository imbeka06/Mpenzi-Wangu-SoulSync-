import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  Modal,
  TextInput,
  Alert,
  Dimensions,
} from 'react-native';
import {
  Image as ImageIcon,
  PlusCircle,
  Grid,
  Heart,
  X,
  Calendar,
  Sparkles,
  Check,
  Trash2,
  Layers,
} from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import {
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  doc,
  deleteDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTheme } from '../context/ThemeContext';
import { pauseAppLock, resumeAppLock } from '../lib/lockPause';
import { logActivity } from '../lib/activity';

export default function GalleryScreen({
  coupleId = '',
  userId = '',
}: {
  coupleId?: string;
  userId?: string;
}) {
  const { colors } = useTheme();

  // Active Tab: 'grid' (Gallery) | 'collages' (Collages Gallery) | 'collage' (Collage Maker)
  const [activeTab, setActiveTab] = useState<'grid' | 'collages' | 'collage'>('grid');

  // Firestore Photos Array
  const [photos, setPhotos] = useState<any[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<any[]>([]);

  // Modals State
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedDetailPhoto, setSelectedDetailPhoto] = useState<any | null>(null);

  // Form Inputs for Adding Memory
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoTitle, setPhotoTitle] = useState('');
  const [photoNote, setPhotoNote] = useState('');

  // Collage Maker: selected photo ids and collage title/note
  const [selectedForCollage, setSelectedForCollage] = useState<string[]>([]);
  const [collageTitle, setCollageTitle] = useState('');
  const [collageNote, setCollageNote] = useState('');

  const pendingIds = new Set(pendingPhotos.map((p) => p.id));
  const galleryPhotos = [...pendingPhotos, ...photos.filter((p) => !pendingIds.has(p.id))];

  // A saved collage keeps ids of the gallery photos, not copies of the images.
  // This keeps each Firestore document small (under the 1 MB limit).
  const isCollage = (item: any) =>
    !!(item?.collagePhotoIds?.length || item?.imageUrls?.length);

  const collageImages = (item: any): string[] => {
    if (item?.collagePhotoIds?.length) {
      return item.collagePhotoIds
        .map((id: string) => photos.find((p) => p.id === id)?.imageUrl)
        .filter(Boolean)
        .slice(0, 4);
    }
    return (item?.imageUrls || []).slice(0, 4);
  };

  const singlePhotos = galleryPhotos.filter((p) => !isCollage(p));
  const collages = galleryPhotos.filter((p) => isCollage(p));

  // Real-time Firestore Listener for Gallery Photos
  useEffect(() => {
    if (!coupleId) return;

    const galleryRef = collection(db, 'couples', coupleId, 'gallery');
    const q = query(galleryRef, orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedPhotos = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      setPhotos(fetchedPhotos);
      // Remove optimistic entries that have now arrived from Firestore.
      setPendingPhotos((prev) =>
        prev.filter(
          (p) => !fetchedPhotos.some((f: any) => f.imageUrl === p.imageUrl && f.title === p.title)
        )
      );
    });

    return () => unsubscribe();
  }, [coupleId]);

  // Image Picker from Device Gallery
  const handlePickImage = async () => {
    // The phone gallery and permission dialogs send the app to the background.
    // Pause the app lock so the fingerprint screen does not cover the picker.
    pauseAppLock();
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        Alert.alert('Permission Required', 'Please allow access to your photo gallery.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.3,
        base64: true,
      });

      const asset = !result.canceled ? result.assets[0] : null;
      if (asset?.base64) {
        // Store a small copy in Firestore so the partner can see the photo too.
        if (asset.base64.length > 700000) {
          Alert.alert('Photo Too Large', 'Choose a smaller photo or crop it more.');
        } else {
          const mime = asset.mimeType || 'image/jpeg';
          setPhotoUrl(`data:${mime};base64,${asset.base64}`);
        }
      } else if (asset?.uri) {
        setPhotoUrl(asset.uri);
      }
    } catch (e: any) {
      Alert.alert('Photo Error', e?.message || 'Could not open the gallery.');
    } finally {
      resumeAppLock();
    }
  };

  // Save New Photo Memory to Firestore
  const handleSaveMemory = async () => {
    if (!photoUrl.trim() || !photoTitle.trim()) {
      Alert.alert('Missing Info', 'Please select or enter a photo URL and title.');
      return;
    }

    const pending = {
      id: `pending-${Date.now()}`,
      imageUrl: photoUrl.trim(),
      title: photoTitle.trim(),
      note: photoNote.trim() || 'A sweet memory together 💕',
      authorId: userId,
      createdAt: new Date().toISOString(),
    };
    // Show the photo at once while it uploads to Firestore.
    setPendingPhotos((prev) => [pending, ...prev]);

    try {
      await addDoc(collection(db, 'couples', coupleId, 'gallery'), {
        imageUrl: photoUrl.trim(),
        title: photoTitle.trim(),
        note: photoNote.trim() || 'A sweet memory together 💕',
        authorId: userId,
        createdAt: new Date().toISOString(),
      });

      logActivity({
        coupleId,
        actorId: userId,
        type: 'gallery',
        title: 'New memory in Gallery 📸',
        body: photoTitle.trim(),
      });

      Alert.alert('Memory Saved! 📸', 'Added to your private Couple Gallery!');
      setPhotoUrl('');
      setPhotoTitle('');
      setPhotoNote('');
      setShowAddModal(false);
    } catch (e: any) {
      Alert.alert('Error', e.message);
      setPendingPhotos((prev) => prev.filter((p) => p.id !== pending.id));
    }
  };

  const handleDeletePhoto = (item: any) => {
    if (!userId || item.authorId !== userId) return;
    const kind = isCollage(item) ? 'collage' : 'photo';
    Alert.alert('Delete memory?', `Delete this ${kind} "${item.title}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteDoc(doc(db, 'couples', coupleId, 'gallery', item.id));
            setSelectedDetailPhoto((cur: any) => (cur && cur.id === item.id ? null : cur));
            setSelectedForCollage((cur) =>
              cur.filter((u) => !(item.collagePhotoIds || item.imageUrls || []).includes(u))
            );
          } catch (e: any) {
            Alert.alert('Delete Error', e?.message || 'Could not delete this memory.');
          }
        },
      },
    ]);
  };

  const saveCollageToGallery = async () => {
    if (selectedForCollage.length < 2) {
      Alert.alert('Pick Photos', 'Select 2 to 4 photos first.');
      return;
    }
    const title = collageTitle.trim() || 'Our Collage';
    const note = collageNote.trim() || 'A collage made with love 💕';
    try {
      await addDoc(collection(db, 'couples', coupleId, 'gallery'), {
        collagePhotoIds: selectedForCollage.slice(0, 4),
        title,
        note,
        authorId: userId,
        createdAt: new Date().toISOString(),
      });
      logActivity({
        coupleId,
        actorId: userId,
        type: 'gallery',
        title: 'New collage in Gallery 🎨',
        body: title,
      });

      Alert.alert('Collage Saved! 🎨', 'Your collage is now in the Collages tab.');
      setSelectedForCollage([]);
      setCollageTitle('');
      setCollageNote('');
      setActiveTab('collages');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not save this collage.');
    }
  };

  // Toggle Image Selection for Collage
  const toggleCollageSelection = (id: string) => {
    if (selectedForCollage.includes(id)) {
      setSelectedForCollage(selectedForCollage.filter((u) => u !== id));
    } else {
      if (selectedForCollage.length >= 4) {
        Alert.alert('Limit Reached', 'You can select up to 4 photos for a collage.');
        return;
      }
      setSelectedForCollage([...selectedForCollage, id]);
    }
  };

  const renderCollageGrid = (item: any, style: any, tileStyle: any) => {
    const imgs = collageImages(item);
    return (
      <View style={style}>
        {imgs.map((u: string, i: number) => (
          <Image key={i} source={{ uri: u }} style={tileStyle} />
        ))}
      </View>
    );
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      {/* HEADER */}
      <View style={[styles.headerCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
        <ImageIcon color="#27AE60" size={32} />
        <Text style={[styles.title, { color: colors.headerText }]}>Our Gallery 🖼️</Text>
        <Text style={[styles.subtitle, { color: colors.subText }]}>
          Sweet memories & custom romantic collages
        </Text>

        {/* Action Tabs */}
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'grid' && { backgroundColor: colors.primary }]}
            onPress={() => setActiveTab('grid')}
          >
            <Grid color={activeTab === 'grid' ? '#FFF' : colors.inputText} size={14} />
            <Text style={[styles.tabBtnText, { color: activeTab === 'grid' ? '#FFF' : colors.inputText }]}>
              Gallery
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'collages' && { backgroundColor: colors.primary }]}
            onPress={() => setActiveTab('collages')}
          >
            <Layers color={activeTab === 'collages' ? '#FFF' : colors.inputText} size={14} />
            <Text style={[styles.tabBtnText, { color: activeTab === 'collages' ? '#FFF' : colors.inputText }]}>
              Collages
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === 'collage' && { backgroundColor: colors.primary }]}
            onPress={() => setActiveTab('collage')}
          >
            <Sparkles color={activeTab === 'collage' ? '#FFF' : colors.inputText} size={14} />
            <Text style={[styles.tabBtnText, { color: activeTab === 'collage' ? '#FFF' : colors.inputText }]}>
              Collage Maker
            </Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'grid' && (
          <TouchableOpacity
            style={[styles.addMemoryBtn, { backgroundColor: colors.primary }]}
            onPress={() => setShowAddModal(true)}
          >
            <PlusCircle color="#FFF" size={16} />
            <Text style={styles.addMemoryText}>Add Memory</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* VIEW 1: GALLERY PHOTO GRID (photos only) */}
      {activeTab === 'grid' && (
        <View style={styles.photoGrid}>
          {singlePhotos.length === 0 ? (
            <View style={[styles.emptyBox, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <Heart color={colors.subText} size={36} />
              <Text style={[styles.emptyText, { color: colors.subText }]}>
                No memories uploaded yet. Tap "Add Memory" to post your first photo!
              </Text>
            </View>
          ) : (
            singlePhotos.map((item) => {
              const isPending = pendingIds.has(item.id);
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.gridImageWrapper, { borderColor: colors.border }]}
                  onPress={() => setSelectedDetailPhoto(item)}
                >
                  <Image source={{ uri: item.imageUrl }} style={styles.gridImage} />
                  {item.authorId === userId && !isPending && (
                    <TouchableOpacity
                      style={styles.deleteBadge}
                      onPress={() => handleDeletePhoto(item)}
                    >
                      <Trash2 color="#FFF" size={13} />
                    </TouchableOpacity>
                  )}
                  <View style={styles.imageOverlay}>
                    <Text numberOfLines={1} style={styles.imageOverlayTitle}>
                      {isPending ? `⏳ ${item.title}` : item.title}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>
      )}

      {/* VIEW 2: COLLAGES GALLERY */}
      {activeTab === 'collages' && (
        <View style={styles.photoGrid}>
          {collages.length === 0 ? (
            <View style={[styles.emptyBox, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <Sparkles color={colors.subText} size={36} />
              <Text style={[styles.emptyText, { color: colors.subText }]}>
                No collages yet. Open "Collage Maker" to make your first one.
              </Text>
            </View>
          ) : (
            collages.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.gridImageWrapper, { borderColor: colors.border }]}
                onPress={() => setSelectedDetailPhoto(item)}
              >
                {renderCollageGrid(item, styles.gridCollage, styles.gridCollageTile)}
                {item.authorId === userId && (
                  <TouchableOpacity
                    style={styles.deleteBadge}
                    onPress={() => handleDeletePhoto(item)}
                  >
                    <Trash2 color="#FFF" size={13} />
                  </TouchableOpacity>
                )}
                <View style={styles.imageOverlay}>
                  <Text numberOfLines={1} style={styles.imageOverlayTitle}>
                    🎨 {item.title}
                  </Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>
      )}

      {/* VIEW 3: DYNAMIC COLLAGE MAKER */}
      {activeTab === 'collage' && (
        <View style={styles.collageContainer}>
          <Text style={[styles.sectionTitle, { color: colors.headerText }]}>
            Select 2 to 4 Photos to Create a Collage 🎨
          </Text>

          {/* Render Active Collage Preview */}
          {selectedForCollage.length >= 2 ? (
            <View style={[styles.collagePreviewBox, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <Text style={[styles.collageTag, { color: colors.primary }]}>✨ YOUR SWEET COLLAGE PREVIEW</Text>
              <View style={styles.collageGridFrame}>
                {selectedForCollage.map((id, idx) => {
                  const src = photos.find((p) => p.id === id)?.imageUrl;
                  return src ? <Image key={idx} source={{ uri: src }} style={styles.collageGridTile} /> : null;
                })}
              </View>

              <TextInput
                style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText, marginTop: 12 }]}
                placeholder="Collage Title (e.g., Our Trip to Diani 🌅)"
                placeholderTextColor="#A0AEC0"
                value={collageTitle}
                onChangeText={setCollageTitle}
              />
              <TextInput
                style={[styles.textArea, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText, marginTop: 8 }]}
                placeholder="Write a sweet note about this collage..."
                placeholderTextColor="#A0AEC0"
                multiline
                numberOfLines={3}
                value={collageNote}
                onChangeText={setCollageNote}
              />

              <TouchableOpacity
                style={[styles.saveCollageBtn, { backgroundColor: colors.primary }]}
                onPress={saveCollageToGallery}
              >
                <Heart color="#FFF" size={16} fill="#FFF" />
                <Text style={styles.saveMemoryText}>Save Collage</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={[styles.collagePlaceholder, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
              <Sparkles color={colors.subText} size={32} />
              <Text style={[styles.placeholderText, { color: colors.subText }]}>
                Tap photos below to build your sweet collage grid preview!
              </Text>
            </View>
          )}

          {/* Photo Selection Grid */}
          <Text style={[styles.subSectionTitle, { color: colors.subText }]}>Choose From Gallery:</Text>
          <View style={styles.photoSelectionGrid}>
            {singlePhotos.map((item) => {
              const isSelected = selectedForCollage.includes(item.id);
              return (
                <TouchableOpacity
                  key={item.id}
                  style={[
                    styles.selectionTile,
                    isSelected && { borderColor: colors.primary, borderWidth: 3 },
                  ]}
                  onPress={() => toggleCollageSelection(item.id)}
                >
                  <Image source={{ uri: item.imageUrl }} style={styles.selectionImage} />
                  {isSelected && (
                    <View style={[styles.checkBadge, { backgroundColor: colors.primary }]}>
                      <Check color="#FFF" size={14} />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* MODAL 1: ADD MEMORY FORM */}
      <Modal visible={showAddModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.headerText }]}>Add Sweet Memory 📸</Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)}>
                <X color={colors.inputText} size={22} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[styles.uploadPickerBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
              onPress={handlePickImage}
            >
              <ImageIcon color={colors.primary} size={24} />
              <Text style={[styles.pickerText, { color: colors.inputText }]}>
                {photoUrl ? 'Photo Selected! (Tap to Change)' : 'Pick Photo from Phone Gallery'}
              </Text>
            </TouchableOpacity>

            <Text style={[styles.orLabel, { color: colors.subText }]}>OR Paste Image Web URL:</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText }]}
              placeholder="https://images.unsplash.com/..."
              placeholderTextColor="#A0AEC0"
              value={photoUrl}
              onChangeText={setPhotoUrl}
            />

            <TextInput
              style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText }]}
              placeholder="Memory Title (e.g., Sunset in Diani 🌅)"
              placeholderTextColor="#A0AEC0"
              value={photoTitle}
              onChangeText={setPhotoTitle}
            />

            <TextInput
              style={[styles.textArea, { backgroundColor: colors.background, borderColor: colors.border, color: colors.inputText }]}
              placeholder="Write a sweet note about this memory..."
              placeholderTextColor="#A0AEC0"
              multiline
              numberOfLines={3}
              value={photoNote}
              onChangeText={setPhotoNote}
            />

            <TouchableOpacity style={[styles.saveMemoryBtn, { backgroundColor: colors.primary }]} onPress={handleSaveMemory}>
              <Heart color="#FFF" size={18} fill="#FFF" />
              <Text style={styles.saveMemoryText}>Save Memory to Gallery</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* MODAL 2: FULLSCREEN PHOTO / COLLAGE DETAIL VIEW */}
      <Modal visible={!!selectedDetailPhoto} transparent animationType="fade">
        <View style={styles.detailModalOverlay}>
          <View style={[styles.detailCard, { backgroundColor: colors.cardBg }]}>
            <TouchableOpacity style={styles.closeDetailBtn} onPress={() => setSelectedDetailPhoto(null)}>
              <X color="#FFF" size={24} />
            </TouchableOpacity>

            {selectedDetailPhoto && selectedDetailPhoto.authorId === userId && (
              <TouchableOpacity
                style={styles.detailDeleteBtn}
                onPress={() => handleDeletePhoto(selectedDetailPhoto)}
              >
                <Trash2 color="#FFF" size={16} />
                <Text style={styles.detailDeleteText}>Delete</Text>
              </TouchableOpacity>
            )}

            {selectedDetailPhoto && (
              <>
                {isCollage(selectedDetailPhoto) ? (
                  renderCollageGrid(selectedDetailPhoto, styles.detailCollage, styles.detailCollageTile)
                ) : (
                  <Image source={{ uri: selectedDetailPhoto.imageUrl }} style={styles.fullDetailImage} />
                )}
                <View style={styles.detailMetaBox}>
                  <Text style={[styles.detailTitle, { color: colors.headerText }]}>
                    {selectedDetailPhoto.title}
                  </Text>
                  <View style={styles.dateRow}>
                    <Calendar color={colors.subText} size={14} />
                    <Text style={[styles.detailDate, { color: colors.subText }]}>
                      {new Date(selectedDetailPhoto.createdAt).toLocaleDateString()}
                    </Text>
                  </View>
                  {!!selectedDetailPhoto.note && (
                    <Text style={[styles.detailNote, { color: colors.inputText }]}>
                      "{selectedDetailPhoto.note}"
                    </Text>
                  )}
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20 },
  headerCard: { padding: 20, borderRadius: 24, alignItems: 'center', borderWidth: 1, marginBottom: 20 },
  title: { fontSize: 22, fontWeight: '800', marginTop: 10 },
  subtitle: { fontSize: 12, marginTop: 2, marginBottom: 15 },

  actionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 8 },
  tabBar: { flexDirection: 'row', gap: 6, width: '100%' },
  tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 4, borderRadius: 14, gap: 4, borderWidth: 1, borderColor: 'rgba(128,128,128,0.3)' },
  tabBtnText: { fontSize: 10, fontWeight: '800' },

  addMemoryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, gap: 4, marginTop: 10, width: '100%' },
  addMemoryText: { color: '#FFF', fontWeight: '800', fontSize: 12 },

  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, width: '100%' },
  emptyBox: { width: '100%', padding: 30, borderRadius: 24, borderWidth: 1, alignItems: 'center', gap: 10 },
  emptyText: { fontSize: 13, textAlign: 'center' },

  gridImageWrapper: { width: '48%', height: 160, borderRadius: 18, overflow: 'hidden', borderWidth: 1 },
  gridImage: { width: '100%', height: '100%' },
  gridCollage: { flexDirection: 'row', flexWrap: 'wrap', width: '100%', height: '100%', backgroundColor: '#000' },
  gridCollageTile: { width: '50%', height: '50%' },
  deleteBadge: { position: 'absolute', top: 6, right: 6, backgroundColor: 'rgba(229,62,62,0.95)', padding: 6, borderRadius: 12, zIndex: 5 },
  imageOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.6)', padding: 8 },
  imageOverlayTitle: { color: '#FFF', fontSize: 12, fontWeight: '700', textAlign: 'center' },

  collageContainer: { width: '100%', gap: 15 },
  sectionTitle: { fontSize: 15, fontWeight: '800' },
  collagePreviewBox: { padding: 16, borderRadius: 22, borderWidth: 1, alignItems: 'center' },
  collageTag: { fontSize: 11, fontWeight: '800', letterSpacing: 1, marginBottom: 12 },
  collageGridFrame: { flexDirection: 'row', flexWrap: 'wrap', width: '100%', height: 220, borderRadius: 16, overflow: 'hidden', gap: 4, padding: 4, backgroundColor: '#000' },
  collageGridTile: { flex: 1, minWidth: '45%', height: '45%', borderRadius: 10 },

  collagePlaceholder: { padding: 25, borderRadius: 22, borderWidth: 1, alignItems: 'center', gap: 8 },
  placeholderText: { fontSize: 12, textAlign: 'center' },
  subSectionTitle: { fontSize: 13, fontWeight: '700' },

  photoSelectionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  selectionTile: { width: '30%', height: 90, borderRadius: 14, overflow: 'hidden', borderWidth: 1 },
  selectionImage: { width: '100%', height: '100%' },
  checkBadge: { position: 'absolute', top: 6, right: 6, padding: 4, borderRadius: 10 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 20 },
  modalCard: { padding: 20, borderRadius: 24, borderWidth: 1, gap: 12 },
  modalHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 18, fontWeight: '800' },

  uploadPickerBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 16, borderRadius: 16, borderWidth: 1, gap: 8 },
  pickerText: { fontSize: 12, fontWeight: '700' },
  orLabel: { fontSize: 11, fontWeight: '700', textAlign: 'center' },

  input: { width: '100%', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, fontSize: 12 },
  textArea: { width: '100%', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, fontSize: 12, textAlignVertical: 'top' },

  saveMemoryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: 16, gap: 8, marginTop: 6 },
  saveMemoryText: { color: '#FFF', fontWeight: '800', fontSize: 13 },

  detailModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  detailCard: { width: '100%', borderRadius: 24, overflow: 'hidden' },
  closeDetailBtn: { position: 'absolute', top: 15, right: 15, zIndex: 10, backgroundColor: 'rgba(0,0,0,0.6)', padding: 8, borderRadius: 20 },
  detailDeleteBtn: { position: 'absolute', top: 15, left: 15, zIndex: 10, backgroundColor: 'rgba(229,62,62,0.95)', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 4 },
  detailDeleteText: { color: '#FFF', fontWeight: '800', fontSize: 11 },
  fullDetailImage: { width: '100%', height: 320, resizeMode: 'cover' },
  detailCollage: { flexDirection: 'row', flexWrap: 'wrap', width: '100%', height: 300, backgroundColor: '#000', gap: 2, padding: 2 },
  detailCollageTile: { width: '49%', height: '49%' },
  saveCollageBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, gap: 8, marginTop: 14, width: '100%' },
  detailMetaBox: { padding: 20 },
  detailTitle: { color: '#FFF', fontSize: 20, fontWeight: '800' },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  detailDate: { color: '#A0AEC0', fontSize: 12 },
  detailNote: { color: '#FFF', fontSize: 14, fontStyle: 'italic', marginTop: 12, lineHeight: 20 },
});
