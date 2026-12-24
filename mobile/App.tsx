import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "./src/components/Icon";
import { t } from "./src/lib/i18n";
import { AssistantScreen } from "./src/screens/AssistantScreen";
import { CameraScreen } from "./src/screens/CameraScreen";
import { NotesScreen } from "./src/screens/NotesScreen";
import { StudioScreen } from "./src/screens/StudioScreen";
import { ModelProvider } from "./src/state/models";
import { SettingsProvider, useSettings } from "./src/state/settings";
import { colors } from "./src/theme";

type Tab = "camera" | "notes" | "studio" | "assistant";

const TABS: { key: Tab; icon: IconName; label: string }[] = [
  { key: "camera", icon: "camera", label: "tabCamera" },
  { key: "notes", icon: "brain", label: "tabNotes" },
  { key: "studio", icon: "studio", label: "tabStudio" },
  { key: "assistant", icon: "chat", label: "tabAssistant" },
];

function Shell() {
  useSettings(); // vẽ lại khi đổi ngôn ngữ giao diện
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>("camera");

  // Chỉ màn hình đang mở được gắn vào cây → chỉ một camera chạy tại một thời điểm.
  return (
    <View style={styles.root}>
      <View style={styles.screen}>
        {tab === "camera" && <CameraScreen onOpenAssistant={() => setTab("assistant")} />}
        {tab === "notes" && <NotesScreen />}
        {tab === "studio" && <StudioScreen />}
        {tab === "assistant" && <AssistantScreen />}
      </View>
      <View style={[styles.tabbar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {TABS.map(({ key, icon, label }) => {
          const on = key === tab;
          return (
            <Pressable
              key={key}
              style={styles.tab}
              onPress={() => setTab(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={t(label)}
            >
              <Icon name={icon} size={22} color={on ? colors.accent : colors.muted} />
              <Text style={[styles.tabLabel, on && { color: colors.accent }]}>{t(label)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <ModelProvider>
          <Shell />
          <StatusBar style="light" />
        </ModelProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  screen: { flex: 1 },
  tabbar: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
    paddingTop: 8,
  },
  tab: { flex: 1, alignItems: "center", gap: 3 },
  tabLabel: { color: colors.muted, fontSize: 11, fontWeight: "600" },
});
