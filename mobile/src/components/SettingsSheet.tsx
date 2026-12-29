// Mọi cài đặt trong một danh sách. Không cần mạng, nên vẫn dùng được khi linh vật không trả lời.
import { useState } from "react";
import { Modal, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MAX_CONTEXT } from "../ai/settingsChat";
import { TOGGLES, confirmClear } from "../ai/useChat";
import { STRINGS, UI_LANGUAGES, t } from "../lib/i18n";
import { TARGET_LANGUAGES, findLanguage } from "../lib/translate";
import { NotesScreen } from "../screens/NotesScreen";
import { useSettings } from "../state/settings";
import { radius, themed, useTheme } from "../theme";
import { Icon } from "./Icon";
import { Sea } from "./Sea";
import { Button, Card, Dialog, IconButton, PickerModal } from "./ui";

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const styles = useStyles();
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { settings, update } = useSettings();
  const [open, setOpen] = useState<"ui" | "ai" | "context" | "notes" | null>(null);
  const [draft, setDraft] = useState(settings.context);
  const close = () => setOpen(null);

  const row = (label: string, value: string, onPress: () => void, danger = false, last = false) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, last && styles.last, pressed && { opacity: 0.6 }]}>
      <Text style={[styles.label, danger && { color: c.danger }]}>{label}</Text>
      <Text style={styles.value} numberOfLines={1}>
        {value}
      </Text>
      {!danger && <Icon name="chevron" size={16} color={c.muted} />}
    </Pressable>
  );
  const saveContext = (value: string) => {
    update({ context: value.trim().replace(/\s+/g, " ") });
    close();
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top + 12 }]}>
        <Sea />
        <View style={styles.header}>
          <Text style={styles.title}>{t("settingsTitle")}</Text>
          <IconButton icon="close" label={t("done")} onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: insets.bottom + 28 }}>
          <Card style={styles.group}>
            {TOGGLES.map(([key, label], i) => (
              <View key={key} style={[styles.row, i === TOGGLES.length - 1 && styles.last]}>
                <Text style={styles.label}>{t(label)}</Text>
                <Switch value={settings[key]} onValueChange={(v) => update({ [key]: v })} trackColor={{ true: c.good }} accessibilityLabel={t(label)} />
              </View>
            ))}
          </Card>
          <Card style={styles.group}>
            {row(t("context"), settings.context, () => {
              setDraft(settings.context);
              setOpen("context");
            })}
            {row(t("aiLanguage"), findLanguage(settings.aiLang).name, () => setOpen("ai"))}
            {row(t("uiLanguage"), STRINGS[settings.uiLang].name, () => setOpen("ui"))}
            {row(t("notesTitle"), "", () => setOpen("notes"), false, true)}
          </Card>
          <Card style={styles.group}>
            {row(t("clearHistory"), "", () => confirmClear("clearHistory"), true)}
            {row(t("clearMemories"), "", () => confirmClear("clearMemories"), true, true)}
          </Card>
          <Text style={styles.note}>{t("privacyNote")}</Text>
          <Text style={styles.note}>{t("mascotCredit")}</Text>
        </ScrollView>
      </View>

      <Dialog visible={open === "context"} title={t("context")} onClose={close}>
        <Text style={styles.hint}>{t("contextHint")}</Text>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={t("contextPlaceholder")}
          placeholderTextColor={c.muted}
          accessibilityLabel={t("context")}
          style={styles.input}
          maxLength={MAX_CONTEXT}
          autoFocus
        />
        <View style={styles.presets}>
          {t("contextPresets")
            .split("|")
            .map((p) => (
              <Pressable
                key={p}
                onPress={() => setDraft(p)}
                accessibilityRole="button"
                accessibilityState={{ selected: draft === p }}
                style={[styles.preset, draft === p && { backgroundColor: c.accent }]}
              >
                <Text style={[styles.presetText, draft === p && { color: c.accentText }]}>{p}</Text>
              </Pressable>
            ))}
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button kind="secondary" label={t("contextClear")} onPress={() => saveContext("")} />
          <Button label={t("done")} onPress={() => saveContext(draft)} style={{ flex: 1 }} />
        </View>
      </Dialog>
      <PickerModal
        visible={open === "ui"}
        title={t("uiLanguage")}
        options={UI_LANGUAGES.map((code) => ({ value: code, label: STRINGS[code].name }))}
        value={settings.uiLang}
        onSelect={(v) => update({ uiLang: v })}
        onClose={close}
      />
      <PickerModal
        visible={open === "ai"}
        title={t("aiLanguage")}
        options={TARGET_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))}
        value={settings.aiLang}
        onSelect={(v) => update({ aiLang: v })}
        onClose={close}
      />
      <Modal visible={open === "notes"} animationType="slide" onRequestClose={close}>
        <NotesScreen onClose={close} />
      </Modal>
    </Modal>
  );
}

const useStyles = themed((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 22, paddingBottom: 6 },
  title: { color: c.text, fontSize: 32, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 60, borderBottomWidth: 1, borderBottomColor: c.line },
  last: { borderBottomWidth: 0 },
  group: { paddingVertical: 2, marginTop: 14 },
  label: { flex: 1, color: c.text, fontSize: 18 },
  value: { color: c.muted, fontSize: 16, maxWidth: "45%" },
  note: { color: c.text, fontSize: 14, lineHeight: 20, marginTop: 18 },
  hint: { color: c.muted, fontSize: 16, lineHeight: 22 },
  input: { backgroundColor: c.fill, color: c.text, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 14, fontSize: 17 },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  preset: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.pill, backgroundColor: c.fill },
  presetText: { color: c.text, fontSize: 15 },
}));
