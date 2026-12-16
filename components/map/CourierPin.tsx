import { Platform, View } from "react-native";
import Svg, { Path } from "react-native-svg";

export const COURIER_PIN_SIZE = 52;

export function CourierPin({
  heading,
  color = "#EE5A24",
}: {
  heading: number;
  color?: string;
}) {
  return (
    <View
      pointerEvents="none"
      // Purely decorative map marker (the courier's own position).
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: COURIER_PIN_SIZE,
        height: COURIER_PIN_SIZE,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View
        style={{
          position: "absolute",
          width: COURIER_PIN_SIZE,
          height: COURIER_PIN_SIZE,
          borderRadius: COURIER_PIN_SIZE / 2,
          backgroundColor: color,
          opacity: 0.18,
        }}
      />
      <View
        style={[
          {
            width: 34,
            height: 34,
            borderRadius: 17,
            backgroundColor: color,
            borderWidth: 3,
            borderColor: "#FFFFFF",
            alignItems: "center",
            justifyContent: "center",
          },
          Platform.select({
            ios: {
              shadowColor: "#000",
              shadowOpacity: 0.35,
              shadowRadius: 4,
              shadowOffset: { width: 0, height: 2 },
            },
            android: { elevation: 4 },
            default: {},
          }),
        ]}
      >
        <View style={{ transform: [{ rotate: `${heading}deg` }] }}>
          <Svg width={16} height={16} viewBox="0 0 24 24">
            <Path d="M12 2 20 21 12 16.5 4 21Z" fill="#FFFFFF" />
          </Svg>
        </View>
      </View>
    </View>
  );
}
