// Bộ icon nét mảnh, cùng kiểu với bản web (vẽ bằng react-native-svg).
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useTheme } from "../theme";

const ICONS = {
  hand: (
    <>
      <Path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8" />
      <Path d="M18 8a2 2 0 0 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.4l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15" />
    </>
  ),
  camera: (
    <>
      <Path d="M20 7h-3.2l-1.6-2.4A2 2 0 0 0 13.5 4h-3a2 2 0 0 0-1.7.6L7.2 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2Z" />
      <Circle cx="12" cy="13" r="3.5" />
    </>
  ),
  flip: (
    <>
      <Path d="M20 7h-3.2l-1.6-2.4A2 2 0 0 0 13.5 4h-3a2 2 0 0 0-1.7.6L7.2 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2Z" />
      <Path d="M9 13.5a3 3 0 0 0 5.2 1.5M15 12.5a3 3 0 0 0-5.2-1.5" />
      <Path d="M14 16v-1h1M10 10v1H9" />
    </>
  ),
  chat: <Path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />,
  studio: (
    <>
      <Path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
      <Circle cx="12" cy="12" r="3" />
    </>
  ),
  settings: (
    <>
      <Path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
      <Circle cx="16" cy="6" r="2" />
      <Circle cx="10" cy="12" r="2" />
      <Circle cx="18" cy="18" r="2" />
    </>
  ),
  space: <Path d="M4 10v4h16v-4" />,
  back: (
    <>
      <Path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z" />
      <Path d="m16 10-4 4m0-4 4 4" />
    </>
  ),
  clear: <Path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />,
  speak: (
    <>
      <Path d="M11 5 6 9H3v6h3l5 4V5Z" />
      <Path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
    </>
  ),
  copy: (
    <>
      <Rect x="9" y="9" width="12" height="12" rx="2" />
      <Path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </>
  ),
  check: <Path d="m5 12 5 5 9-10" />,
  arrow: <Path d="M5 12h14m-5-5 5 5-5 5" />,
  chevron: <Path d="m9 5 7 7-7 7" />,
  send: <Path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" />,
  sparkle: <Path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  pin: <Path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />,
  close: <Path d="M6 6l12 12M18 6 6 18" />,
  retry: <Path d="M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5" />,
  trash: <Path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" />,
  globe: (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>
  ),
  brain: (
    <Path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1ZM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1" />
  ),
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color, strokeWidth = 1.8 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const c = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? c.text} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </Svg>
  );
}
