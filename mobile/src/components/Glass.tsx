// Mặt kính cho lớp điều khiển nổi (thanh tab, nút nổi, bảng dưới). Nội dung như danh sách, hộp thoại dùng nền đặc.
// iOS 26+: Liquid Glass thật · iOS cũ hơn: kính mờ · Android: lớp trong có viền sáng, không làm mờ để nhường GPU cho nhận diện tay.
import { BlurView } from "expo-blur";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useScheme, useTheme } from "../theme";

const LIQUID = Platform.OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

export function Glass({ children, style, tint, interactive }: { children?: ReactNode; style?: StyleProp<ViewStyle>; tint?: string; interactive?: boolean }) {
  const scheme = useScheme();
  const c = useTheme();
  if (LIQUID) {
    return (
      <GlassView colorScheme={scheme} tintColor={tint} isInteractive={interactive} style={style}>
        {children}
      </GlassView>
    );
  }
  const edge: ViewStyle = {
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: tint ?? c.glassEdge,
    boxShadow: `inset 0 1px 1px rgba(255,255,255,${scheme === "dark" ? 0.22 : 0.9}), 0 8px 28px rgba(0,0,0,${scheme === "dark" ? 0.3 : 0.12})`,
  };
  if (Platform.OS === "ios") {
    return (
      <BlurView intensity={60} tint={scheme === "dark" ? "systemThinMaterialDark" : "systemThinMaterialLight"} style={[edge, { overflow: "hidden" }, tint ? { backgroundColor: tint } : null, style]}>
        {children}
      </BlurView>
    );
  }
  return <View style={[edge, { backgroundColor: tint ?? c.glass }, style]}>{children}</View>;
}

// Nút kính nổi. on = đang bật (kính ngả xanh); truyền on thì trình đọc màn hình coi là công tắc.
export function GlassButton({
  children,
  label,
  onPress,
  on,
  style,
}: {
  children: ReactNode;
  label: string;
  onPress: () => void;
  on?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useTheme();
  return (
    <Glass interactive tint={on ? c.accent : undefined} style={[styles.button, style]}>
      <Pressable
        onPress={onPress}
        accessibilityRole={on === undefined ? "button" : "switch"}
        accessibilityState={on === undefined ? undefined : { checked: on }}
        accessibilityLabel={label}
        style={({ pressed }) => [styles.press, pressed && { opacity: 0.6 }]}
      >
        {children}
      </Pressable>
    </Glass>
  );
}

const styles = StyleSheet.create({
  button: { height: 44, minWidth: 44, borderRadius: 22 },
  press: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 12 },
});
