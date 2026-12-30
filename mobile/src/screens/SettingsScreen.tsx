// Cài đặt: ngôn ngữ giao diện, trợ thủ AI (ngôn ngữ trả lời, tự ghi nhớ) và xoá dữ liệu.
import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, PickerModal, SectionTitle } from "../components/ui";
import { clearMemories, clearMessages } from "../db";
import { STRINGS, UI_LANGUAGES, t } from "../lib/i18n";
import { TARGET_LANGUAGES, findLanguage } from "../lib/translate";
import { motionEncoder } from "../state/motions";
import { useSettings } from "../state/settings";
import { colors } from "../theme";

export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { settings, update } = useSettings();
  const [picker, setPicker] = useState<"ui" | "ai" | null>(null);

  function confirm(action: () => Promise<void>) {
    Alert.alert(t("confirmTitle"), t("confirmBody"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("ok"), style: "destructive", onPress: action },
    ]);
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 8 }]} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>{t("tabSettings")}</Text>

      <SectionTitle>{t("uiLanguage")}</SectionTitle>
      <Pressable onPress={() => setPicker("ui")}>
        <Card style={styles.row}>
          <Text style={styles.label}>{STRINGS[settings.uiLang].name}</Text>
          <Text style={styles.muted}>▼</Text>
        </Card>
      </Pressable>

      <SectionTitle>{t("aiSection")}</SectionTitle>
      <Card style={{ gap: 12 }}>
        <Text style={styles.note}>{t("privacyNote")}</Text>
        <Pressable style={styles.row} onPress={() => setPicker("ai")}>
          <Text style={styles.label}>{t("aiLanguage")}</Text>
          <Text style={styles.value}>{findLanguage(settings.aiLang).name} ▼</Text>
        </Pressable>
        <View style={styles.row}>
          <Text style={[styles.label, { flex: 1, paddingRight: 12 }]}>{t("autoMemory")}</Text>
          <Switch value={settings.autoMemory} onValueChange={(v) => update({ autoMemory: v })} trackColor={{ true: colors.accent }} thumbColor="#fff" />
        </View>
        <View style={styles.row}>
          <Text style={[styles.label, { flex: 1, paddingRight: 12 }]}>{t("askMemory")}</Text>
          <Switch value={settings.askMemory} onValueChange={(v) => update({ askMemory: v })} trackColor={{ true: colors.accent }} thumbColor="#fff" />
        </View>
        <View style={styles.row}>
          <Text style={[styles.label, { flex: 1, paddingRight: 12 }]}>{t("clapToComplete")}</Text>
          <Switch value={settings.clapToComplete} onValueChange={(v) => update({ clapToComplete: v })} trackColor={{ true: colors.accent }} thumbColor="#fff" />
        </View>
      </Card>

      <View style={{ gap: 10, marginTop: 20 }}>
        <Button kind="danger" label={t("clearHistory")} onPress={() => confirm(clearMessages)} />
        <Button kind="danger" label={t("clearMemories")} onPress={() => confirm(clearMemories)} />
      </View>

      <SectionTitle>{t("credits")}</SectionTitle>
      <Text style={styles.note}>{t("motionCredits", { n: motionEncoder.words.length })}</Text>

      <PickerModal
        visible={picker === "ui"}
        title={t("uiLanguage")}
        options={UI_LANGUAGES.map((code) => ({ value: code, label: STRINGS[code].name }))}
        value={settings.uiLang}
        onSelect={(v) => update({ uiLang: v })}
        onClose={() => setPicker(null)}
      />
      <PickerModal
        visible={picker === "ai"}
        title={t("aiLanguage")}
        options={TARGET_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))}
        value={settings.aiLang}
        onSelect={(v) => update({ aiLang: v })}
        onClose={() => setPicker(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: 16, paddingBottom: 48 },
  title: { color: colors.text, fontSize: 22, fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { color: colors.text, fontSize: 15, fontWeight: "600" },
  value: { color: colors.accent, fontSize: 15, fontWeight: "600" },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18 },
});
