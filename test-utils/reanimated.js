/**
 * Stand-in for react-native-reanimated under jest: the worklet runtime is not
 * available, and the tests only need the components to render and the hooks to
 * keep a stable shape. Use it with:
 *   jest.mock("react-native-reanimated", () => require("../../test-utils/reanimated"));
 */
const { View, Text } = jest.requireActual("react-native");
const { useRef } = jest.requireActual("react");

const identity = (value) => value;

module.exports = {
  __esModule: true,
  default: { View, Text },
  Easing: { out: identity, cubic: identity, quad: identity, inOut: identity },
  runOnJS: identity,
  cancelAnimation: () => {},
  // Stable identity, like the real hook (components use it as an effect dependency).
  useSharedValue: (initial) => useRef({ value: initial }).current,
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => module.exports.__reduced,
  withTiming: identity,
  withSpring: identity,
  withDelay: (_delay, value) => value,
  withRepeat: identity,
  withSequence: (...values) => values[values.length - 1],
  __reduced: false,
};
