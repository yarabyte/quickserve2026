import { Text as RNText, type TextProps } from "react-native";
import { MAX_FONT_SCALE } from "@/lib/design/tokens";

type Props = TextProps & { className?: string };

/**
 * Drop-in for react-native's Text. It caps system font enlargement at
 * MAX_FONT_SCALE: past that, fixed-height controls (buttons, tab bar, chips)
 * start to clip. Text still grows with the user's setting up to the cap.
 * Pass `maxFontSizeMultiplier` to override on one element.
 */
export function Text({ maxFontSizeMultiplier = MAX_FONT_SCALE, ...props }: Props) {
  return <RNText maxFontSizeMultiplier={maxFontSizeMultiplier} {...props} />;
}
