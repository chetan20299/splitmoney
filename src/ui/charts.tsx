// Small, dependency-free charts for My Spends. One series each, one hue (magnitude), labels in text colours,
// rounded data-ends on the far side from the baseline, tap a bar to read its exact value.
import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useTheme, type, space } from './theme';

/** Vertical bars over time (days of a week or month). Tap a bar: its label and value show above the chart. */
export function TimeBars({ data, fmt, height = 120, labelEvery = 1 }: { data: { key: string; label: string; full: string; v: number }[]; fmt: (v: number) => string; height?: number; labelEvery?: number }) {
  const c = useTheme();
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.v));
  const peak = data.reduce((b, d, i) => (d.v > data[b].v ? i : b), 0);
  const shown = sel ?? (data[peak]?.v ? peak : null);
  const many = data.length > 10;
  return (
    <View style={{ gap: space.sm }}>
      <Text style={[type.caption, { color: c.sub }]} numberOfLines={1} accessibilityLiveRegion="polite">
        {shown == null ? 'Nothing spent in this period' : `${sel == null ? 'Highest · ' : ''}${data[shown].full}: `}
        {shown != null && <Text style={{ color: c.text, fontWeight: '800' }}>{fmt(data[shown].v)}</Text>}
      </Text>
      <View style={{ height, flexDirection: 'row', alignItems: 'flex-end', gap: many ? 2 : 6, borderBottomWidth: 1, borderColor: c.border }}>
        {data.map((d, i) => (
          <Pressable key={d.key} onPress={() => setSel(sel === i ? null : i)} accessibilityRole="button" accessibilityLabel={`${d.full}: ${fmt(d.v)}`}
            style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }} hitSlop={{ top: 8, bottom: 8 }}>
            <View style={{ height: d.v ? Math.max(3, (d.v / max) * (height - 4)) : 0, backgroundColor: shown === i ? c.primary : c.dark ? '#1E40AF' : '#93C5FD',
              borderTopLeftRadius: many ? 2 : 4, borderTopRightRadius: many ? 2 : 4 }} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: many ? 2 : 6 }}>
        {data.map((d, i) => <Text key={d.key} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: shown === i ? c.text : c.faint, fontWeight: shown === i ? '800' : '500' }} numberOfLines={1}>{i % labelEvery === 0 || shown === i ? d.label : ''}</Text>)}
      </View>
    </View>
  );
}

/** Horizontal bars per category, largest first: name, amount and share always written out (no colour coding needed). */
export function CategoryBars({ data, fmt, selected, onPick }: { data: { id: string; name: string; v: number }[]; fmt: (v: number) => string; selected?: string | null; onPick?: (id: string) => void }) {
  const c = useTheme();
  const total = data.reduce((a, d) => a + d.v, 0);
  const max = Math.max(1, ...data.map((d) => d.v));
  return (
    <View style={{ gap: 12 }}>
      {data.map((d) => {
        const on = selected === d.id;
        return (
          <Pressable key={d.id} onPress={() => onPick?.(d.id)} accessibilityRole="button" accessibilityState={{ selected: on }}
            accessibilityLabel={`${d.name}: ${fmt(d.v)}, ${Math.round((d.v / total) * 100)}%`} style={({ pressed }) => ({ gap: 5, opacity: pressed ? 0.6 : selected && !on ? 0.55 : 1 })}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Text style={[type.bodyStrong, { color: c.text, flex: 1 }]} numberOfLines={1}>{d.name}</Text>
              <Text style={[type.caption, { color: c.sub }]}>{total ? Math.round((d.v / total) * 100) : 0}%</Text>
              <Text style={[type.amount, { color: c.text, minWidth: 70, textAlign: 'right' }]} numberOfLines={1}>{fmt(d.v)}</Text>
            </View>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: c.cardAlt }}>
              <View style={{ width: `${(d.v / max) * 100}%`, height: 8, borderRadius: 4, backgroundColor: on ? c.primary : c.dark ? '#3B82F6' : '#2563EB' }} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
