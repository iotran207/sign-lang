import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { TabBar, type Tab } from "./src/components/TabBar";
import { CameraScreen } from "./src/screens/CameraScreen";
import { StudioScreen } from "./src/screens/StudioScreen";
import { ModelProvider } from "./src/state/models";
import { SettingsProvider, useSettings } from "./src/state/settings";
import { useTheme } from "./src/theme";

function Shell() {
  useSettings(); // vẽ lại khi đổi ngôn ngữ giao diện
  const c = useTheme();
  const [tab, setTab] = useState<Tab>("talk");

  // Chỉ màn hình đang mở được gắn vào cây → chỉ một camera chạy tại một thời điểm.
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {tab === "talk" ? <CameraScreen /> : <StudioScreen />}
      <TabBar tab={tab} onChange={setTab} />
      <StatusBar style={tab === "talk" ? "light" : "auto"} />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <ModelProvider>
          <Shell />
        </ModelProvider>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}
