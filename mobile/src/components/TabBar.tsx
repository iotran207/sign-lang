// Thanh tab kính nổi. Màn hình chạy hết chiều cao phía sau nó, nên phần cuối mỗi màn phải chừa useBottomSpace().
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t } from "../lib/i18n";
import { themed, useTheme } from "../theme";
import { Glass } from "./Glass";
import { Icon, type IconName } from "./Icon";

export type Tab = "talk" | "studio";

const TABS: { key: Tab; icon: IconName; label: string }[] = [
  { key: "talk", icon: "chat", label: "tabTalk" },
  { key: "studio", icon: "studio", label: "tabStudio" },
];
const HEIGHT = 58;

const useEdge = () => Math.max(useSafeAreaInsets().bottom, 12);
export const useBottomSpace = () => useEdge() + HEIGHT + 12;

export function TabBar({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  const styles = useStyles();
  const c = useTheme();
  const bottom = useEdge();
  return (
    <View style={[styles.wrap, { bottom }]} pointerEvents="box-none">
      <Glass style={styles.bar}>
        {TABS.map(({ key, icon, label }) => {
          const on = key === tab;
          return (
            <Pressable
              key={key}
              onPress={() => onChange(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t(label)}
              style={[styles.tab, on && styles.tabOn]}
            >
              <Icon name={icon} size={21} color={on ? c.accentText : c.text} />
              <Text style={[styles.label, on && { color: c.accentText }]}>{t(label)}</Text>
            </Pressable>
          );
        })}
      </Glass>
    </View>
  );
}

const useStyles = themed((c) => ({
  wrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  bar: { flexDirection: "row", height: HEIGHT, borderRadius: HEIGHT / 2, padding: 5 },
  tab: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, borderRadius: HEIGHT / 2 },
  tabOn: { backgroundColor: c.accent },
  label: { color: c.text, fontSize: 15, fontWeight: "600" },
}));
