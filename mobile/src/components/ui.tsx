// Các thành phần giao diện nhỏ dùng chung.
import type { ReactNode } from "react";
import { FlatList, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { radius, themed, useTheme } from "../theme";
import { Glass } from "./Glass";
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
  kind?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const styles = useStyles();
  const c = useTheme();
  const fg = kind === "primary" ? c.accentText : kind === "danger" ? c.danger : c.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={label}
      hitSlop={compact ? 4 : 0}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        kind === "primary" && { backgroundColor: c.accent },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.7 },
        style,
      ]}
    >
      {icon && <Icon name={icon} size={compact ? 16 : 19} color={fg} />}
      <Text style={[styles.buttonText, compact && { fontSize: 14 }, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  color,
  size = 44,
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
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: c.fill },
        (pressed || disabled) && { opacity: disabled ? 0.35 : 0.6 },
        style,
      ]}
    >
      <Icon name={icon} size={20} color={color ?? c.text} />
    </Pressable>
  );
}

// Vòng tiến độ "giữ yên để chốt" kèm chữ đang nhận diện.
const RING_R = 29;
const RING_LEN = 2 * Math.PI * RING_R;

export function HoldChip({ text, confidence, progress, size = 84 }: { text: string; confidence?: number; progress: number; size?: number }) {
  const styles = useStyles();
  const c = useTheme();
  const done = progress >= 1;
  // Ký hiệu mang cụm từ/câu dài: vòng hiện biểu tượng, chữ đầy đủ nằm ở nhãn bên trên
  const long = [...text].length > 3;
  return (
    <View style={{ alignItems: "flex-end", gap: 8 }}>
      {long && (
        <Glass style={styles.chipLabel}>
          <Text style={styles.chipLabelText} numberOfLines={3}>
            {text}
          </Text>
        </Glass>
      )}
      <Glass style={[styles.chip, { width: size, height: size, borderRadius: size / 2 }]}>
        <Svg width={size} height={size} viewBox="0 0 64 64" style={StyleSheet.absoluteFill}>
          <Circle
            cx="32"
            cy="32"
            r={RING_R}
            stroke={done ? c.good : c.accent}
            strokeWidth={progress > 0 ? 4 : 0}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${RING_LEN}`}
            strokeDashoffset={RING_LEN * (1 - progress)}
            transform="rotate(-90 32 32)"
          />
        </Svg>
        {long ? <Icon name="hand" size={size * 0.38} color={done ? c.good : c.text} /> : <Text style={[styles.chipText, { fontSize: size * 0.4 }]}>{text}</Text>}
        {confidence !== undefined && <Text style={styles.chipConf}>{Math.round(confidence * 100)}%</Text>}
      </Glass>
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
  const styles = useStyles();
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
          <Text style={[styles.segmentText, o.value === value && styles.segmentTextOn]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// Hộp thoại nền đặc ở giữa màn hình, tự né bàn phím.
export function Dialog({ visible = true, title, onClose, children }: { visible?: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const styles = useStyles();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.dialogBackdrop}>
        <View style={styles.dialog}>
          <Text style={styles.dialogTitle}>{title}</Text>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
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
  const styles = useStyles();
  const c = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{title}</Text>
          <FlatList
            data={options}
            keyExtractor={(o) => o.value}
            renderItem={({ item }) => (
              <Pressable
                style={({ pressed }) => [styles.option, pressed && { backgroundColor: c.fill }]}
                accessibilityRole="button"
                accessibilityState={{ selected: item.value === value }}
                onPress={() => {
                  onSelect(item.value);
                  onClose();
                }}
              >
                <Text style={[styles.optionText, item.value === value && { color: c.accent, fontWeight: "700" }]}>{item.label}</Text>
                {item.value === value && <Icon name="check" size={18} color={c.accent} />}
              </Pressable>
            )}
          />
        </View>
      </Pressable>
    </Modal>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[useStyles().card, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={useStyles().sectionTitle}>{children}</Text>;
}

const useStyles = themed((c) => ({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
    height: 50,
    borderRadius: radius.pill,
    backgroundColor: c.fill,
  },
  buttonCompact: { height: 38, paddingHorizontal: 14, gap: 6 },
  buttonText: { fontWeight: "600", fontSize: 16, flexShrink: 1 },
  chip: { alignItems: "center", justifyContent: "center" },
  chipText: { color: c.text, fontWeight: "700", marginTop: -6, textAlign: "center" },
  chipLabel: { maxWidth: 220, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10 },
  chipLabelText: { color: c.text, fontSize: 15, fontWeight: "600" },
  chipConf: { position: "absolute", bottom: 11, color: c.muted, fontSize: 11 },
  segmented: { flexDirection: "row", backgroundColor: c.fill, borderRadius: radius.pill, padding: 3 },
  segment: { flex: 1, height: 40, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: c.raised, boxShadow: "0 2px 8px rgba(0,0,0,0.12)" },
  segmentText: { color: c.muted, fontWeight: "600", fontSize: 15 },
  segmentTextOn: { color: c.text },
  dialogBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: 20 },
  dialog: { backgroundColor: c.surface, borderRadius: radius.lg, padding: 22, gap: 14, maxHeight: "90%" },
  dialogTitle: { color: c.text, fontSize: 21, fontWeight: "700" },
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: 20,
    paddingBottom: 28,
    maxHeight: "70%",
  },
  sheetTitle: { color: c.muted, fontSize: 14, fontWeight: "600", paddingHorizontal: 22, paddingBottom: 8 },
  option: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 22, paddingVertical: 14 },
  optionText: { color: c.text, fontSize: 17 },
  card: { backgroundColor: c.card, borderRadius: radius.md, padding: 16 },
  sectionTitle: { color: c.text, fontSize: 19, fontWeight: "700", marginTop: 22, marginBottom: 10 },
}));
