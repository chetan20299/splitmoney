import React, { useState } from 'react';
import { View, Pressable } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Camera } from '../../ui/icons';
import { useTheme, space } from '../../ui/theme';
import { Screen, Field, Button, Avatar, act, showError, T, goBack } from '../../ui/kit';
import { getPerson, savePerson } from '../../db/repo';
import { newId } from '../../core/id';
import { pickImage } from '../../services/files';

export default function PersonEdit() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const ex = id ? getPerson(id) : undefined;
  const [pid] = useState(id ?? newId());
  const [name, setName] = useState(ex?.name ?? '');
  const [phone, setPhone] = useState(ex?.phone ?? '');
  const [notes, setNotes] = useState(ex?.notes ?? '');
  const [image, setImage] = useState<string | null>(ex?.image_uri ?? null);

  const pick = async () => {
    try {
      const uri = await pickImage(320);
      if (uri) setImage(uri);
    } catch (e) { showError(e); }
  };
  const save = () => {
    const ok = act(() => savePerson({ id: pid, name, phone, notes, image_uri: image, is_self: false }), ex ? 'Saved' : 'Person added');
    if (ok) goBack();
  };

  return (
    <Screen title={ex ? 'Edit person' : 'Add person'} footer={<Button title={ex ? 'Save' : 'Add person'} onPress={save} disabled={!name.trim()} />}>
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Pressable onPress={pick} accessibilityRole="button" accessibilityLabel="Choose photo">
          <Avatar name={name || '?'} uri={image} size={96} />
          <View style={{ position: 'absolute', right: 0, bottom: 0, backgroundColor: c.primary, borderRadius: 16, padding: 7 }}><Camera size={16} color="#fff" /></View>
        </Pressable>
        {image && <Button small variant="ghost" title="Remove photo" onPress={() => setImage(null)} />}
      </View>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Full name" autoFocus={!ex} maxLength={80} />
      <Field label="Mobile number (optional)" value={phone ?? ''} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+91 98xxxxxxx" maxLength={20} />
      <Field label="Notes (optional)" value={notes ?? ''} onChangeText={setNotes} multiline maxLength={2000} />
      <T v="caption" color={c.faint}>Stored only on this device. Contact details are left out of shared files unless you choose to include them.</T>
    </Screen>
  );
}
