import Svg, { Circle, Path, Rect } from "react-native-svg";

export type IconProps = {
  size?: number;
  color?: string;
  strokeWidth?: number;
};

const stroke = (strokeWidth: number) => ({
  fill: "none" as const,
  strokeWidth,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

/** Quick Serve logomark — Q monogram with lightning bolt. */
export function Logo({ size = 24, color = "#fff" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M11.15 3.25a7.75 7.75 0 1 1 0 15.5 7.75 7.75 0 0 1 0-15.5Z"
        stroke={color}
        strokeWidth={3.1}
      />
      <Path
        d="m15.85 15.85 3.75 3.75"
        stroke={color}
        strokeWidth={3.1}
        strokeLinecap="round"
      />
      <Path d="M12.25 7.1 9.05 11.7h2.55l-.55 4.4 3.7-5.1h-2.5z" fill={color} />
    </Svg>
  );
}

export function ChevronDown({ size = 16, color = "#EE5A24", strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="m6 9 6 6 6-6" />
    </Svg>
  );
}

export function ChevronLeft({ size = 20, color = "#211C18", strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="m15 18-6-6 6-6" />
    </Svg>
  );
}

export function ChevronRight({ size = 18, color = "#B0A594", strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="m9 6 6 6-6 6" />
    </Svg>
  );
}

export function ChevronsRight({ size = 24, color = "#fff", strokeWidth = 2.6 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="m9 6 6 6-6 6" />
      <Path d="m14 6 6 6-6 6" opacity={0.5} />
    </Svg>
  );
}

export function Search({ size = 20, color = "#8C8279", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Circle cx={11} cy={11} r={7} />
      <Path d="m20 20-3.5-3.5" />
    </Svg>
  );
}

/** Heart / favorite toggle — the design reuses the MapPin teardrop shape without its dot. */
export function Heart({
  size = 18,
  color = "#211C18",
  strokeWidth = 2,
  filled = false,
}: IconProps & { filled?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path
        d="M12 21s-7-4.5-9.5-9A5 5 0 0 1 12 6a5 5 0 0 1 9.5 6C19 16.5 12 21 12 21Z"
        fill={filled ? color : "none"}
      />
    </Svg>
  );
}

/** Rounded map-pin (address / location rows). */
export function MapPin({ size = 20, color = "#EE5A24", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 5a5.5 5.5 0 0 1 9.5 7C19 16.5 12 21 12 21Z" />
      <Circle cx={12} cy={10} r={2.4} />
    </Svg>
  );
}

/** Pointed map-pin (delivery note). */
export function MapPinPointed({ size = 20, color = "#F79256", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Z" />
      <Circle cx={12} cy={9} r={2.5} />
    </Svg>
  );
}

export function Star({ size = 15, color = "#EE5A24" }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="m12 2 3 6.5 7 .8-5.2 4.8 1.4 6.9L12 18.5 5.4 21l1.4-6.9L1.6 9.3l7-.8z"
        fill={color}
      />
    </Svg>
  );
}

export function Share({ size = 19, color = "#211C18", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Circle cx={18} cy={5} r={2.5} />
      <Circle cx={6} cy={12} r={2.5} />
      <Circle cx={18} cy={19} r={2.5} />
      <Path d="m8 11 8-4M8 13l8 4" />
    </Svg>
  );
}

export function Plus({ size = 20, color = "#fff", strokeWidth = 2.6 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export function Minus({ size = 20, color = "#211C18", strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M5 12h14" />
    </Svg>
  );
}

export function Clock({ size = 16, color = "#8C8279", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3 2" />
    </Svg>
  );
}

export function Bag({ size = 24, color = "#B0A594", strokeWidth = 1.9 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M6 8h12l-1 12H7z" />
      <Path d="M9 8V6a3 3 0 0 1 6 0v2" />
    </Svg>
  );
}

export function Home({ size = 24, color = "#B0A594", strokeWidth = 1.9 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M3 10.5 12 3l9 7.5" />
      <Path d="M5 9.5V21h14V9.5" />
    </Svg>
  );
}

export function User({ size = 24, color = "#B0A594", strokeWidth = 1.9 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
    </Svg>
  );
}

export function CreditCard({ size = 21, color = "#211C18", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Rect x={2} y={5} width={20} height={14} rx={3} />
      <Path d="M2 10h20" />
    </Svg>
  );
}

export function Mail({ size = 20, color = "#EE5A24", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M4 8V5h16v3M4 8l8 5 8-5M4 8v11h16V8" />
    </Svg>
  );
}

export function Phone({ size = 21, color = "#211C18", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.4-1.2a2 2 0 0 1 2.1-.5c.9.3 1.7.6 2.7.7a2 2 0 0 1 1.7 2Z" />
    </Svg>
  );
}

export function MessageSquare({ size = 21, color = "#211C18", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
    </Svg>
  );
}

export function Settings({ size = 20, color = "#A3A3AD", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Circle cx={12} cy={12} r={3} />
      <Path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2l-.4-2.6H8.9l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 4 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h4.2l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z" />
    </Svg>
  );
}

export function Bike({ size = 26, color = "#EE5A24", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Circle cx={6.5} cy={17.5} r={3} />
      <Circle cx={17.5} cy={17.5} r={3} />
      <Path d="M6.5 17.5h6l2.5-8H19" />
      <Path d="M4 6h4l1 3.5" />
    </Svg>
  );
}

export function TrendingUp({ size = 13, color = "#fff", strokeWidth = 2.6 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M3 17l6-6 4 4 8-8" />
      <Path d="M21 7v6h-6" />
    </Svg>
  );
}

export function Send({ size = 16, color = "#F79256", strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M3 11l19-9-9 19-2-8-8-2Z" />
    </Svg>
  );
}

export function SlidersHorizontal({ size = 14, color = "#fff", strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M4 6h16M7 12h10M10 18h4" />
    </Svg>
  );
}

export function ClipboardList({ size = 20, color = "#A3A3AD", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Rect x={4} y={4} width={16} height={16} rx={2} />
      <Path d="M9 9h6M9 13h6M9 17h3" />
    </Svg>
  );
}

export function FileText({ size = 20, color = "#EE5A24", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <Path d="M14 3v5h5" />
      <Path d="M9 13h6M9 17h4" />
    </Svg>
  );
}

export function Gift({ size = 21, color = "#EE5A24", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M20 12v9H4v-9" />
      <Path d="M2 7h20v5H2z" />
      <Path d="M12 7v14M12 7 8.5 3.5M12 7l3.5-3.5" />
    </Svg>
  );
}

export function HelpCircle({ size = 21, color = "#EE5A24", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M9.5 9.5a2.5 2.5 0 0 1 4.5 1.5c0 1.7-2.5 2-2.5 3.5" />
      <Path d="M12 17.5h.01" />
    </Svg>
  );
}

export function Pencil({ size = 18, color = "#211C18", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M12 20h9" />
      <Path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </Svg>
  );
}

export function AppleLogo({ size = 17, color = "#211C18" }: IconProps) {
  return (
    <Svg width={size} height={(size * 20) / 17} viewBox="0 0 17 20" fill="none">
      <Path
        d="M14 15.6c-.3.7-.6 1.3-1 1.9-.6.9-1.1 1.5-1.6 1.8-.7.5-1.4.7-2.2.7-.6 0-1.3-.2-2-.5-.8-.3-1.5-.5-2.1-.5-.7 0-1.4.2-2.2.5-.8.3-1.4.5-1.9.5-.8 0-1.5-.3-2.2-.8C-1.5 20-2 19.4-2.6 18.5m0 0"
        fill={color}
      />
      <Path
        d="M11.6 4.4c.6-.7 1-1.7.9-2.7-.9.04-2 .6-2.6 1.3-.6.6-1 1.6-.9 2.6 1 .07 2-.5 2.6-1.2Z"
        fill={color}
      />
    </Svg>
  );
}

export function Lock({ size = 20, color = "#EE5A24", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Rect x={4} y={11} width={16} height={9} rx={2.5} />
      <Path d="M7.5 11V7.5a4.5 4.5 0 0 1 9 0V11" />
    </Svg>
  );
}

export function Eye({ size = 20, color = "#8C8279", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <Circle cx={12} cy={12} r={3} />
    </Svg>
  );
}

export function EyeOff({ size = 20, color = "#8C8279", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M9.9 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.7 17.7 0 0 1-3.2 4.1M6.6 6.6C3.4 8.5 2 12 2 12s3.6 7 10 7c1.5 0 2.8-.3 4-.8" />
      <Path d="M9.9 14.1a3 3 0 0 0 4.2-4.2" />
      <Path d="M2 2l20 20" />
    </Svg>
  );
}

export function Shield({ size = 20, color = "#EE5A24", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M12 3 5 6v6c0 5 3.2 8.4 7 9.5 3.8-1.1 7-4.5 7-9.5V6l-7-3Z" />
      <Path d="M12 8v4" />
      <Path d="M12 16h.01" />
    </Svg>
  );
}

export function CheckCircle({ size = 28, color = "#17B877", strokeWidth = 2.2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M8.5 12.2l2.4 2.4 4.6-4.8" />
    </Svg>
  );
}

export function Pause({ size = 20, color = "#A3A3AD", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M10 9v6M14 9v6" />
    </Svg>
  );
}

export function Wallet({ size = 20, color = "#A3A3AD", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
      <Rect x={4} y={8} width={16} height={11} rx={2.5} />
      <Path d="M16 13.5h1.5" />
    </Svg>
  );
}

export function Power({ size = 20, color = "#FFFFFF", strokeWidth = 2.4 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Path d="M12 3.5v8" />
      <Path d="M6.6 6.8a7.5 7.5 0 1 0 10.8 0" />
    </Svg>
  );
}

export function QrCode({ size = 20, color = "#FFFFFF", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Rect x={3.5} y={3.5} width={6.5} height={6.5} rx={1.2} />
      <Rect x={14} y={3.5} width={6.5} height={6.5} rx={1.2} />
      <Rect x={3.5} y={14} width={6.5} height={6.5} rx={1.2} />
      <Path d="M14 14h2.5v2.5H14zM18 18h2.5M18 14h2.5M14 20.5V18" />
    </Svg>
  );
}

export function Banknote({ size = 20, color = "#FFFFFF", strokeWidth = 2 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...stroke(strokeWidth)}>
      <Rect x={2.5} y={6} width={19} height={12} rx={2.2} />
      <Circle cx={12} cy={12} r={2.6} />
      <Path d="M6 9.5v.01M18 14.5v.01" />
    </Svg>
  );
}
