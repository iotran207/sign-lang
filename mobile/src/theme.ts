// Hai bảng màu sáng/tối theo cài đặt máy: xanh biển sâu trên nền sáng, lấy từ ảnh biển. Đỏ chỉ dành cho ghi mẫu và lỗi.
import { createContext, useContext } from "react";
import { StyleSheet, useColorScheme, type TextStyle, type ViewStyle } from "react-native";

const light = {
  bg: "#e9f3f2",
  surface: "#fbfefe", // hộp thoại, thẻ
  card: "rgba(255,255,255,0.72)", // thẻ trong mờ nằm trên nền Sea
  veil: "rgba(226,243,243,0.42)", // phủ lên ảnh nền nhoè
  button: "#ffffff", // nút tròn khi chưa vẽ được kính
  fill: "rgba(12,42,48,0.08)", // nút phụ, ô nhập
  glass: "rgba(255,255,255,0.86)",
  glassEdge: "rgba(255,255,255,0.85)",
  line: "rgba(12,42,48,0.12)",
  text: "#0b2a30",
  muted: "rgba(11,42,48,0.74)",
  accent: "#0b2a30",
  accentText: "#ffffff",
  good: "#0b7a5c",
  danger: "#c02a22",
};

export type Palette = typeof light;

export const dark: Palette = {
  bg: "#08171b",
  surface: "#12262b",
  card: "rgba(14,38,45,0.66)",
  veil: "rgba(4,18,24,0.62)",
  button: "#1d363c",
  fill: "rgba(226,245,246,0.13)",
  glass: "rgba(9,30,36,0.66)",
  glassEdge: "rgba(255,255,255,0.28)",
  line: "rgba(226,245,246,0.13)",
  text: "#eef9f9",
  muted: "rgba(238,249,249,0.74)",
  accent: "#eef9f9",
  accentText: "#0b2a30",
  good: "#6fd8b4",
  danger: "#ff9a8f",
};

export type Scheme = "light" | "dark";
const palettes: Record<Scheme, Palette> = { light, dark };

// <ForceScheme value="dark"> cho phần nằm trên hình camera, để chữ luôn đọc rõ.
const SchemeContext = createContext<Scheme | null>(null);
export const ForceScheme = SchemeContext.Provider;

export function useScheme(): Scheme {
  const forced = useContext(SchemeContext);
  const system = useColorScheme();
  return forced ?? (system === "dark" ? "dark" : "light");
}

export const useTheme = () => palettes[useScheme()];

// React Native không có phông mặc định chung, nên themed() tự đổi độ đậm của mọi kiểu chữ sang đúng tệp phông.
export const FONT = { semibold: "PlusJakartaSans_500Medium", bold: "PlusJakartaSans_700Bold" };

function withFont(styles: Record<string, ViewStyle | TextStyle>) {
  return Object.fromEntries(
    Object.entries(styles).map(([key, style]) => {
      if (!("fontSize" in style) && !("fontWeight" in style)) return [key, style];
      const { fontWeight, ...rest } = style as TextStyle;
      return [key, { ...rest, fontFamily: Number(fontWeight ?? 400) >= 700 ? FONT.bold : FONT.semibold }];
    }),
  );
}

// const useStyles = themed((c) => ({ ... })) → trong component: const styles = useStyles();
export function themed<T extends Record<string, ViewStyle | TextStyle>>(make: (c: Palette) => T): () => T {
  const sheets = { light: StyleSheet.create(withFont(make(light))) as T, dark: StyleSheet.create(withFont(make(dark))) as T };
  return () => sheets[useScheme()];
}

export const radius = { sm: 14, md: 24, lg: 32, pill: 999 };
