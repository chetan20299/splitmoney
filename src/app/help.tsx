// "How to use": every feature explained with examples. Topics expand on tap.
import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { ChevronRight } from '../ui/icons';
import { useTheme, type, space } from '../ui/theme';
import { Screen, Divider, HelpBody, T } from '../ui/kit';
import { ListCard } from '../ui/rows';
import { HELP } from '../config/help';
import { BRAND } from '../config/brand';

export default function Help() {
  const c = useTheme();
  const [open, setOpen] = useState<string | null>('start');
  return (
    <Screen title="How to use" subtitle={`${HELP.length} topics · tap one to open`}>
      <T v="caption" color={c.sub}>{BRAND.name} in a minute: create a group, add expenses, and settle up with the fewest payments. Below is everything else, with examples.</T>
      <ListCard>
        {HELP.map((t, i) => {
          const on = open === t.id;
          return (
            <View key={t.id}>
              {i > 0 && <Divider />}
              <Pressable onPress={() => setOpen(on ? null : t.id)} accessibilityRole="button" accessibilityState={{ expanded: on }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 14, opacity: pressed ? 0.6 : 1 })}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: on ? c.primary : c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: on ? '#fff' : c.primary, fontSize: 12, fontWeight: '800' }}>{i + 1}</Text>
                </View>
                <Text style={[type.bodyStrong, { color: c.text, flex: 1 }]}>{t.title}</Text>
                <ChevronRight size={18} color={c.faint} style={{ transform: [{ rotate: on ? '90deg' : '0deg' }] }} />
              </Pressable>
              {on && <View style={{ paddingBottom: space.lg }}><HelpBody id={t.id} /></View>}
            </View>
          );
        })}
      </ListCard>
      <View style={{ height: space.lg }} />
    </Screen>
  );
}
