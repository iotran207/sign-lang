// Biểu tượng có sẵn của hệ máy: SF Symbols trên iPhone, Material Symbols trên Android.
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useTheme } from "../theme";

type Names = Exclude<SymbolViewProps["name"], string>;

const ICONS = {
  hand: { ios: "hand.raised.fill", android: "back_hand", web: "back_hand" },
  sign: { ios: "hands.and.sparkles.fill", android: "sign_language", web: "sign_language" },
  keyboard: { ios: "keyboard.fill", android: "keyboard", web: "keyboard" },
  chat: { ios: "bubble.left.and.bubble.right.fill", android: "forum", web: "forum" },
  speak: { ios: "speaker.wave.2.fill", android: "volume_up", web: "volume_up" },
  tune: { ios: "slider.horizontal.3", android: "tune", web: "tune" },
  flip: { ios: "arrow.triangle.2.circlepath.camera.fill", android: "cameraswitch", web: "cameraswitch" },
  shrink: { ios: "arrow.down.right.and.arrow.up.left", android: "close_fullscreen", web: "close_fullscreen" },
  studio: { ios: "hands.and.sparkles.fill", android: "sign_language", web: "sign_language" },
  back: { ios: "delete.left.fill", android: "backspace", web: "backspace" },
  home: { ios: "chevron.left", android: "arrow_back", web: "arrow_back" },
  check: { ios: "checkmark", android: "check", web: "check" },
  chevron: { ios: "chevron.right", android: "chevron_right", web: "chevron_right" },
  send: { ios: "arrow.up", android: "arrow_upward", web: "arrow_upward" },
  share: { ios: "square.and.arrow.up", android: "ios_share", web: "ios_share" },
  plus: { ios: "plus", android: "add", web: "add" },
  pin: { ios: "mappin.and.ellipse", android: "location_on", web: "location_on" },
  close: { ios: "xmark", android: "close", web: "close" },
  retry: { ios: "arrow.counterclockwise", android: "refresh", web: "refresh" },
  trash: { ios: "trash.fill", android: "delete", web: "delete" },
  brain: { ios: "note.text", android: "sticky_note_2", web: "sticky_note_2" },
} as const satisfies Record<string, Names>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const c = useTheme();
  return <SymbolView name={ICONS[name]} size={size} tintColor={color ?? c.text} resizeMode="scaleAspectFit" style={{ width: size, height: size }} />;
}
