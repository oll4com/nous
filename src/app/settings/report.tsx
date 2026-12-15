import * as Application from 'expo-application';
import * as Device from 'expo-device';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';

import { useT } from '@/lib/i18n';
import { useNous } from '@/lib/nous-store';
import { colors, radius, space } from '@/lib/theme';
import { Button, Card, IconButton, Notice, text } from '@/ui/kit';
import { fileTooLarge } from '@/ui/message-files';
import { SettingsPage } from '@/ui/settings-cards';

interface Photo { uri: string; name: string; mimeType: string; size: number | null; file?: File }

/** The first line marks the message as a problem report for Nous; the words stay as written (operator decision 71898, option A). */
const reportText = (words: string) =>
  `Problem report from the Nous app ${Application.nativeApplicationVersion ?? ''} (${`${Device.modelName ?? ''} Android ${Device.osVersion ?? ''}`.trim()}):\n\n${words}`;

/**
 * Help › Report a problem (operator decision 71898, option A): the words and photos go as a Nous message to the person's own SpaceApp,
 * through the conversation's outbox (it waits offline and retries), so nothing leaves their server and SpaceApp needs no new route.
 */
export default function ReportScreen() {
  const t = useT();
  const router = useRouter();
  const { queue } = useNous();
  const [draft, setDraft] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const pick = async (camera: boolean) => {
    setError(null);
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) { setError(t('Android did not allow the camera. Turn it on for Nous in Android settings.')); return; }
    const result = camera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85, exif: false })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false, allowsMultipleSelection: true });
    if (result.canceled) return;
    const fresh: Photo[] = result.assets.map((asset) => ({ uri: asset.uri, name: asset.fileName ?? `Photo_${Date.now()}.jpg`, mimeType: asset.mimeType ?? 'image/jpeg', size: asset.fileSize ?? null, ...(asset.file ? { file: asset.file } : {}) }));
    // Each photo keeps the conversation's own size limit.
    const tooLarge = fresh.map((photo) => fileTooLarge(photo, t)).find(Boolean);
    if (tooLarge) setError(tooLarge);
    setPhotos((current) => [...current, ...fresh.filter((photo) => !fileTooLarge(photo, t) && !current.some((known) => known.uri === photo.uri))]);
  };
  const send = () => {
    queue(reportText(draft.trim()), photos);
    setSent(true);
    setDraft('');
    setPhotos([]);
  };

  return (
    <SettingsPage title="Report a problem">
      {sent ? (
        <Card title={t('Sent')}>
          <Text style={text.body}>{t('Your report went to Nous as a message in the Conversation, marked as a problem report. It stays on your own SpaceApp.')}</Text>
          <Button label={t('Open the conversation')} icon="message-square" tone="primary" onPress={() => router.navigate('/')} />
          <Button label={t('Report another problem')} icon="plus" onPress={() => setSent(false)} />
        </Card>
      ) : (
        <Card>
          <Text style={text.body}>{t('Tell Nous what went wrong. Photos or screenshots help.')}</Text>
          <TextInput value={draft} onChangeText={setDraft} multiline maxLength={4000} textAlignVertical="top" style={styles.input}
            placeholder={t('What happened?')} placeholderTextColor={colors.muted} accessibilityLabel={t('What happened?')} />
          {photos.length ? (
            <View style={styles.photos}>
              {photos.map((photo, index) => (
                <View key={photo.uri}>
                  <Image source={{ uri: photo.uri }} style={styles.photo} accessibilityLabel={t('Photo {n}', { n: String(index + 1) })} />
                  <IconButton label={t('Remove photo {n}', { n: String(index + 1) })} icon="x" onPress={() => setPhotos((current) => current.filter((entry) => entry.uri !== photo.uri))} />
                </View>
              ))}
            </View>
          ) : null}
          <View style={styles.row}>
            <Button label={t('Take a photo')} icon="camera" onPress={() => void pick(true)} />
            <Button label={t('Choose photos')} icon="image" onPress={() => void pick(false)} />
          </View>
          {error ? <Notice text={error} /> : null}
          <Button label={t('Send')} icon="send" tone="primary" disabled={!draft.trim()} onPress={send} />
        </Card>
      )}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 140, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.raised, color: colors.text, padding: space.md, fontSize: 15 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  photo: { width: 88, height: 88, borderRadius: radius.sm, backgroundColor: colors.raised },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
