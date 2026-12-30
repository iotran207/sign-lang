import { TalkScreen } from "./screens/TalkScreen";
import { ModelProvider } from "./state/models";
import { SettingsProvider } from "./state/settings";
import { AskHost } from "./ui/ask";

export function App() {
  return (
    <SettingsProvider>
      <ModelProvider>
        <TalkScreen />
        <AskHost />
      </ModelProvider>
    </SettingsProvider>
  );
}
