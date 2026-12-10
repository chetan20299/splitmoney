// Small, dependency-free charts for My Spends. One series each, one hue (magnitude), labels in text colours,
// rounded data-ends on the far side from the baseline, tap a bar to read its exact value.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, type ScrollViewInstance } from 'react-native';
import { useTheme, type, space } from './theme';

/**
 * Vertical bars over time (days of a week or month). Hover a bar (or scroll a long month) to read its day and amount
 * above the chart; tap it to open that day. A week fits the width; a month scrolls sideways with every date labelled.
 */
export function TimeBars({ data, fmt, height = 120, scroll, onOpen, today }: {
  data: { key: string; label: string; full: string; v: number }[]; fmt: (v: number) => string; height?: number;
  scroll?: boolean; onOpen?: (key: string) => void; today?: string;
}) {
  const c = useTheme();
  const [sel, setSel] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const sv = useRef<ScrollViewInstance>(null);
  const auto = useRef(false); // our own scrollTo: don't treat it as the user browsing
  const max = Math.max(1, ...data.map((d) => d.v));
  const peak = data.reduce((b, d, i) => (d.v > data[b].v ? i : b), 0);
  const shown = sel ?? (data[peak]?.v ? peak : null);
  const COL = 34, GAP = 4; // month: one fixed column per date
  const at = (i: number) => i * (COL + GAP);
  // A month opens scrolled to today (this month) or to its highest day.
  useEffect(() => {
    if (!scroll || !width) return;
    const t = today ? data.findIndex((d) => d.key === today) : -1, i = t >= 0 ? t : peak;
    auto.current = true;
    sv.current?.scrollTo({ x: at(i), animated: false }); // side padding = half the width: bar i sits in the middle
  }, [scroll, width]); // eslint-disable-line react-hooks/exhaustive-deps -- once per mount; each period remounts (key)
  const onScroll = (x: number) => {
    if (auto.current) { auto.current = false; return; }
    setSel(Math.max(0, Math.min(data.length - 1, Math.round(x / (COL + GAP))))); // the bar in the middle
  };

  const bar = (d: (typeof data)[number], i: number) => {
    const on = shown === i, isToday = d.key === today;
    return (
      <Pressable key={d.key} onPress={() => (onOpen ? onOpen(d.key) : setSel(sel === i ? null : i))} onPressIn={() => setSel(i)} onHoverIn={() => setSel(i)}
        accessibilityRole="button" accessibilityLabel={`${d.full}: ${fmt(d.v)}`} accessibilityHint={onOpen ? 'Opens this day' : undefined}
        style={({ pressed }) => ({ width: scroll ? COL : undefined, flex: scroll ? undefined : 1, alignItems: 'stretch', gap: 6, opacity: pressed ? 0.7 : 1,
          borderRadius: 8, backgroundColor: on ? (c.dark ? 'rgba(59,130,246,0.12)' : 'rgba(37,99,235,0.06)') : 'transparent', paddingHorizontal: scroll ? 4 : 2, paddingTop: 4 })}>
        <View style={{ height, justifyContent: 'flex-end' }}>
          <View style={{ height: d.v ? Math.max(3, (d.v / max) * (height - 4)) : 0, backgroundColor: on ? c.primary : c.dark ? '#1E40AF' : '#93C5FD', borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
        </View>
        <Text style={{ textAlign: 'center', fontSize: 11, paddingBottom: 4, color: on ? c.text : isToday ? c.primary : c.sub, fontWeight: on || isToday ? '800' : '500' }} numberOfLines={1}>{d.label}</Text>
      </Pressable>
    );
  };
  return (
    <View style={{ gap: space.sm }} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      <Text style={[type.caption, { color: c.sub }]} numberOfLines={1} accessibilityLiveRegion="polite">
        {shown == null ? 'Nothing spent in this period' : `${sel == null ? 'Highest · ' : ''}${data[shown].full}: `}
        {shown != null && <Text style={{ color: c.text, fontWeight: '800' }}>{fmt(data[shown].v)}</Text>}
      </Text>
      {scroll ? (
        <ScrollView ref={sv} horizontal showsHorizontalScrollIndicator={false} onScroll={(e) => onScroll(e.nativeEvent.contentOffset.x)} scrollEventThrottle={32}
          contentContainerStyle={{ gap: GAP, paddingHorizontal: Math.max(0, width / 2 - COL / 2) }} style={{ borderBottomWidth: 1, borderColor: c.border }}>
          {data.map(bar)}
        </ScrollView>
      ) : (
        <View style={{ flexDirection: 'row', gap: 4, borderBottomWidth: 1, borderColor: c.border }}>{data.map(bar)}</View>
      )}
      {!!onOpen && <Text style={[type.caption, { color: c.faint, textAlign: 'center', fontSize: 12 }]}>{scroll ? 'Scroll or hover to read each day · tap a day to open it' : 'Tap a day to open it'}</Text>}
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
