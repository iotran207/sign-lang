import { PlusJakartaSans_500Medium } from "@expo-google-fonts/plus-jakarta-sans/500Medium";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { CameraScreen } from "./src/screens/CameraScreen";
import { StudioScreen } from "./src/screens/StudioScreen";
import { ModelProvider } from "./src/state/models";
import { SettingsProvider, useSettings } from "./src/state/settings";

function Shell() {
  useSettings(); // vẽ lại khi đổi ngôn ngữ giao diện
  const [studio, setStudio] = useState(false);
  // Chỉ màn hình đang mở được gắn vào cây → chỉ một camera chạy tại một thời điểm.
  return (
    <>
      {studio ? <StudioScreen onBack={() => setStudio(false)} /> : <CameraScreen onOpenStudio={() => setStudio(true)} />}
      <StatusBar style="auto" />
    </>
  );
}

export default function App() {
  const [loaded, error] = useFonts({ PlusJakartaSans_500Medium, PlusJakartaSans_700Bold });
  if (!loaded && !error) return null; // phông lỗi thì vẫn mở app bằng phông của máy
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
