// Hai bảng màu sáng/tối theo cài đặt máy. Màu nhấn (xanh dương) chỉ dành cho nút chính và mục đang chọn.
import { createContext, useContext } from "react";
import { StyleSheet, useColorScheme, type TextStyle, type ViewStyle } from "react-native";

const light = {
  bg: "#f2f3f7",
  surface: "#ffffff", // hộp thoại
  card: "rgba(255,255,255,0.76)", // thẻ nằm trên nền ánh sáng
  raised: "#ffffff", // ô đang chọn trong thanh phân đoạn
  fill: "rgba(118,118,128,0.14)", // nút phụ, ô nhập
  glass: "rgba(255,255,255,0.82)", // chỉ dùng khi máy không có hiệu ứng kính
  glassEdge: "rgba(255,255,255,0.95)",
  line: "rgba(60,60,67,0.14)",
  text: "#111216",
  muted: "rgba(48,50,60,0.74)",
  accent: "#0071f0",
  accentSoft: "rgba(0,113,240,0.12)",
  accentText: "#ffffff",
  good: "#0f8a4d",
  danger: "#d3222f",
};

export type Palette = typeof light;

export const dark: Palette = {
  bg: "#0b0c10",
  surface: "#1a1c22",
  card: "rgba(30,32,42,0.72)",
  raised: "#5a5d68",
  fill: "rgba(140,142,156,0.28)",
  glass: "rgba(28,30,38,0.8)",
  glassEdge: "rgba(255,255,255,0.2)",
  line: "rgba(255,255,255,0.12)",
  text: "#f5f6f8",
  muted: "rgba(245,246,248,0.7)",
  accent: "#0a7cff",
  accentSoft: "rgba(10,124,255,0.24)",
  accentText: "#ffffff",
  good: "#34d399",
  danger: "#ff7b7b",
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

// const useStyles = themed((c) => ({ ... })) → trong component: const styles = useStyles();
export function themed<T extends Record<string, ViewStyle | TextStyle>>(make: (c: Palette) => T): () => T {
  const sheets = { light: StyleSheet.create(make(light)) as T, dark: StyleSheet.create(make(dark)) as T };
  return () => sheets[useScheme()];
}

export const radius = { sm: 12, md: 18, lg: 28, pill: 999 };
