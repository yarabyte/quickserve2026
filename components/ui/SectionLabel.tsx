import { Text } from "react-native";

export function SectionLabel({
  children,
  tone = "cream",
}: {
  children: string;
  tone?: "cream" | "night";
}) {
  return (
    <Text
      accessibilityRole="header"
      className={`mb-3 text-[14px] font-extrabold tracking-[1px] ${
        tone === "night" ? "text-amber" : "text-ink-muted"
      }`}
    >
      {children}
    </Text>
  );
}
