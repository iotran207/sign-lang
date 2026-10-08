// Các thành phần giao diện nhỏ dùng chung.
import type { ReactNode } from "react";
import { FlatList, Modal, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { colors, radius } from "../theme";
import { Icon, type IconName } from "./Icon";

export function Button({
  label,
  onPress,
  icon,
  kind = "primary",
  disabled,
  style,
  compact,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  kind?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const fg = kind === "primary" ? colors.accentText : kind === "danger" ? colors.danger : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        kind === "primary" && { backgroundColor: colors.accent },
        kind === "secondary" && { backgroundColor: colors.surface2 },
        kind === "danger" && { backgroundColor: "rgba(248,113,113,0.12)" },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.75 },
        style,
      ]}
    >
      {icon && <Icon name={icon} size={18} color={fg} />}
      <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  color = colors.muted,
  size = 40,
  disabled,
  style,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  color?: string;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: 12, alignItems: "center", justifyContent: "center" },
        pressed && { backgroundColor: "rgba(255,255,255,0.08)" },
        disabled && { opacity: 0.35 },
        style,
      ]}
    >
      <Icon name={icon} color={color} />
    </Pressable>
  );
}

// Vòng tiến độ "giữ yên để chốt" kèm chữ đang nhận diện.
const RING_R = 29;
const RING_LEN = 2 * Math.PI * RING_R;

export function HoldChip({ text, confidence, progress, size = 88 }: { text: string; confidence?: number; progress: number; size?: number }) {
  const done = progress >= 1;
  // Ký hiệu mang cụm từ/câu dài: vòng hiện biểu tượng, chữ đầy đủ nằm ở nhãn bên dưới
  const long = [...text].length > 3;
  return (
    <View style={{ alignItems: "flex-end", gap: 6 }}>
      <View style={[styles.chip, { width: size, height: size, borderRadius: size / 2 }]}>
        <Svg width={size} height={size} viewBox="0 0 64 64" style={StyleSheet.absoluteFill}>
          <Circle cx="32" cy="32" r={RING_R} stroke={colors.line} strokeWidth={4} fill="none" />
          <Circle
            cx="32"
            cy="32"
            r={RING_R}
            stroke={done ? colors.good : colors.accent}
            strokeWidth={4}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${RING_LEN}`}
            strokeDashoffset={RING_LEN * (1 - progress)}
            transform="rotate(-90 32 32)"
          />
        </Svg>
        {long ? (
          <Icon name="hand" size={size * 0.38} color={done ? colors.good : colors.accent} />
        ) : (
          <Text style={[styles.chipText, { fontSize: size * 0.41 }]}>{text}</Text>
        )}
        {confidence !== undefined && <Text style={styles.chipConf}>{Math.round(confidence * 100)}%</Text>}
      </View>
      {long && (
        <View style={[styles.chipLabel, done && { borderColor: colors.good }]}>
          <Text style={styles.chipLabelText} numberOfLines={3}>
            {text}
          </Text>
        </View>
      )}
    </View>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  style,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.segmented, style]}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => onChange(o.value)}
          accessibilityRole="tab"
          accessibilityState={{ selected: o.value === value }}
          style={[styles.segment, o.value === value && styles.segmentOn]}
        >
          <Text style={[styles.segmentText, o.value === value && { color: colors.accentText }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// Danh sách chọn dạng bảng trượt (React Native không có <select>).
export function PickerModal({
  visible,
  title,
  options,
  value,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: { value: string; label: string }[];
  value: string;
  onSelect: (v: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{title}</Text>
          <FlatList
            data={options}
            keyExtractor={(o) => o.value}
            renderItem={({ item }) => (
              <Pressable
                style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.surface2 }]}
                onPress={() => {
                  onSelect(item.value);
                  onClose();
                }}
              >
                <Text style={[styles.optionText, item.value === value && { color: colors.accent, fontWeight: "700" }]}>{item.label}</Text>
                {item.value === value && <Icon name="check" size={18} color={colors.accent} />}
              </Pressable>
            )}
          />
        </View>
      </Pressable>
    </Modal>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
    height: 46,
    borderRadius: radius.pill,
  },
  buttonCompact: { height: 36, paddingHorizontal: 14 },
  buttonText: { fontWeight: "700", fontSize: 15 },
  chip: { alignItems: "center", justifyContent: "center", backgroundColor: colors.glass },
  chipText: { color: colors.text, fontSize: 36, fontWeight: "700", marginTop: -6, textAlign: "center" },
  chipLabel: {
    maxWidth: 240,
    backgroundColor: colors.glassStrong,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipLabelText: { color: colors.text, fontSize: 15, fontWeight: "600" },
  chipConf: { position: "absolute", bottom: 12, color: colors.muted, fontSize: 11 },
  segmented: { flexDirection: "row", backgroundColor: colors.surface2, borderRadius: radius.pill, padding: 4 },
  segment: { flex: 1, height: 34, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: colors.accent },
  segmentText: { color: colors.muted, fontWeight: "600", fontSize: 14 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: 16,
    paddingBottom: 28,
    maxHeight: "70%",
  },
  sheetTitle: { color: colors.muted, fontSize: 13, fontWeight: "600", paddingHorizontal: 20, paddingBottom: 8, textTransform: "uppercase" },
  option: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14 },
  optionText: { color: colors.text, fontSize: 16 },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: 14 },
  sectionTitle: { color: colors.muted, fontSize: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5, marginTop: 18, marginBottom: 8 },
});
