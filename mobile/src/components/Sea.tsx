// Nền các màn phụ: cùng ảnh biển với màn chính nhưng nhoè đi và chỉ lấy phần nước, nên thẻ trong mờ đặt lên trông như kính mờ. Đặt làm phần tử đầu tiên.
import { Image, Platform, StyleSheet, View } from "react-native";
import { PHOTO } from "../scene/photo";
import { useTheme } from "../theme";

export function Sea() {
  const c = useTheme();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, overflow: "hidden" }]} pointerEvents="none">
      <Image source={{ uri: PHOTO }} blurRadius={Platform.OS === "ios" ? 34 : 14} resizeMode="cover" style={{ position: "absolute", left: "-30%", bottom: "-6%", width: "160%", height: "190%" }} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.veil }]} />
    </View>
  );
}
