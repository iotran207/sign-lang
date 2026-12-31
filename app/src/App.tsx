import { TalkScreen } from "./screens/TalkScreen";
import { ModelProvider } from "./state/models";
import { RoomProvider } from "./state/room";
import { SettingsProvider } from "./state/settings";
import { AskHost } from "./ui/ask";

export function App() {
  return (
    <SettingsProvider>
      <ModelProvider>
        <RoomProvider>
          <TalkScreen />
          <AskHost />
        </RoomProvider>
      </ModelProvider>
    </SettingsProvider>
  );
}
