// Minimal Reanimated stand-in for component tests: animations become no-ops, layout props are ignored.
jest.mock('react-native-reanimated', () => {
  const RN = require('react-native');
  const chain = new Proxy(function () {}, { get: () => chain, apply: () => chain });
  return {
    __esModule: true,
    default: { View: RN.View, Text: RN.Text, ScrollView: RN.ScrollView },
    useSharedValue: (v) => ({ value: v, get() { return this.value; }, set(x) { if (typeof x === 'number') this.value = x; } }),
    useAnimatedStyle: () => ({}),
    withTiming: (v) => v, withSpring: (v) => v, withRepeat: (v) => v, withSequence: (...a) => a[a.length - 1],
    FadeIn: chain, FadeInDown: chain, FadeOut: chain, ZoomIn: chain, SlideInDown: chain, FadeInRight: chain, FadeOutLeft: chain,
  };
});
