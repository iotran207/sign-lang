// Màn hình camera: đánh vần bằng ký hiệu tay → văn bản → dịch sang ngôn ngữ đã chọn.
// Nút ✨: trợ thủ AI viết thành câu hoàn chỉnh (hỏi trước khi dùng ghi chú cũ), đọc to và ghi nhớ.
import * as Clipboard from "expo-clipboard";
import * as Speech from "expo-speech";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAssistant } from "../ai/useAssistant";
import { ConsentModal } from "../components/ConsentModal";
import { Icon } from "../components/Icon";
import { Button, HoldChip, IconButton, PickerModal } from "../components/ui";
import { appendSign } from "../lib/hold";
import { t } from "../lib/i18n";
import { SOURCE_LANGUAGES, TARGET_LANGUAGES, Translator, findLanguage } from "../lib/translate";
import { useModel } from "../state/models";
import { useSettings } from "../state/settings";
import { colors, radius } from "../theme";
import { HandCamera, type Facing } from "../vision/HandCamera";
import { useSignRecognizer } from "../vision/useSignRecognizer";

const TRANSLATE_DELAY_MS = 500;

export function CameraScreen() {
  const insets = useSafeAreaInsets();
  const { settings, update } = useSettings();
  const { classifier, activeId } = useModel();
  const [active, setActive] = useState(true);
  const [facing, setFacing] = useState<Facing>("user");
  const [text, setText] = useState("");
  const [translated, setTranslated] = useState("");
  const [translateState, setTranslateState] = useState<"ok" | "pending" | "error">("ok");
  const [picker, setPicker] = useState(false);
  const [copied, setCopied] = useState(false);
  const translator = useMemo(() => new Translator(), []);
  const seq = useRef(0);
  const ai = useAssistant();
  const { phase } = ai;

  const { pred, progress, onFeatures } = useSignRecognizer(classifier, (display) => setText((prev) => appendSign(prev, display)));

  useEffect(() => {
    if (!text.trim()) {
      setTranslated("");
      setTranslateState("ok");
      return;
    }
    setTranslateState("pending");
    const id = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const result = await translator.translate(text, settings.srcLang, settings.dstLang);
        if (id !== seq.current) return;
        setTranslated(result);
        setTranslateState("ok");
      } catch (err: any) {
        if (id !== seq.current || err?.name === "AbortError") return;
        console.warn("Lỗi dịch:", err);
        setTranslateState("error");
      }
    }, TRANSLATE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, settings.srcLang, settings.dstLang, translator]);

  function speak() {
    const content = translated || text;
    if (!content.trim()) return;
    Speech.stop();
    Speech.speak(content, { language: findLanguage(translated ? settings.dstLang : settings.srcLang).speech });
  }

  async function copy() {
    const content = translated || text;
    if (!content.trim()) return;
    await Clipboard.setStringAsync(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }

  const srcIndex = SOURCE_LANGUAGES.indexOf(settings.srcLang);

  return (
    <View style={styles.root}>
      <HandCamera active={active} facing={facing} onFeatures={onFeatures} style={StyleSheet.absoluteFill} />

      <View style={[styles.topbar, { paddingTop: insets.top + 10 }]}>
        <View style={styles.brand}>
          <View style={styles.logo}>
            <Icon name="hand" size={20} color={colors.accentText} strokeWidth={2} />
          </View>
          <Text style={styles.brandText}>Signa</Text>
        </View>
        <View style={styles.pill}>
          <Text style={styles.pillText}>{activeId ? t("personalModel") : t("baseModel")}</Text>
        </View>
      </View>

      {active && (
        <View style={[styles.chip, { top: insets.top + 64 }]}>
          <HoldChip text={pred ? pred.display : "–"} confidence={pred?.confidence} progress={progress} />
        </View>
      )}

      <View style={styles.bottomStack}>
        {ai.toast && (
          <View style={styles.toast}>
            <Icon name="brain" size={16} color={colors.accent} />
            <Text style={styles.toastText} numberOfLines={2}>
              {ai.toast}
            </Text>
          </View>
        )}

        {phase.kind === "loading" && (
          <View style={[styles.aiCard, styles.aiRow]}>
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.aiMuted}>{t("smoothing")}</Text>
          </View>
        )}

        {phase.kind === "error" && (
          <View style={styles.aiCard}>
            <Text style={[styles.aiMuted, { color: colors.danger }]}>{phase.message}</Text>
            <View style={styles.aiActions}>
              <Button compact kind="secondary" label={t("retry")} onPress={ai.retry} />
              <IconButton icon="close" label={t("cancel")} onPress={ai.cancel} size={36} />
            </View>
          </View>
        )}

        {phase.kind === "suggestion" && (
          <View style={styles.aiCard}>
            <Text style={styles.aiLabel}>✨ {t("suggestion")}</Text>
            <Text style={styles.aiSentence}>{phase.sentence}</Text>
            {phase.used.length > 0 && (
              <Text style={styles.aiMuted}>
                {t("usedMemories")} {phase.used.map((m) => m.text).join("; ")}
              </Text>
            )}
            <View style={styles.aiActions}>
              <Button
                compact
                label={t("useIt")}
                icon="speak"
                onPress={() => {
                  ai.speakAndSave(phase.sentence, phase.draft);
                  setText("");
                }}
              />
              <Button compact kind="secondary" label={t("retry")} onPress={ai.retry} />
              <IconButton icon="close" label={t("cancel")} onPress={ai.cancel} size={36} />
            </View>
          </View>
        )}

        <View style={styles.sheet}>
          <View style={styles.row}>
            <Pressable
              style={styles.langTag}
              accessibilityLabel={t("sourceLang")}
              onPress={() => update({ srcLang: SOURCE_LANGUAGES[(srcIndex + 1) % SOURCE_LANGUAGES.length] })}
            >
              <Text style={styles.langTagText}>{settings.srcLang.toUpperCase()}</Text>
            </Pressable>
            <Text style={[styles.spelled, !text && styles.placeholder]} numberOfLines={3}>
              {text || t("empty")}
            </Text>
            <IconButton icon="space" label={t("space")} onPress={() => setText((s) => s + " ")} size={36} />
            <IconButton icon="back" label={t("backspace")} onPress={() => setText((s) => [...s].slice(0, -1).join(""))} size={36} />
            <IconButton icon="clear" label={t("clear")} onPress={() => setText("")} size={36} />
          </View>
          <View style={[styles.row, styles.rowTarget]}>
            <Pressable style={[styles.langTag, { flexDirection: "row", gap: 4 }]} onPress={() => setPicker(true)} accessibilityLabel={t("targetLang")}>
              <Icon name="arrow" size={14} color={colors.accent} />
              <Text style={[styles.langTagText, { color: colors.accent }]}>{settings.dstLang.toUpperCase()}</Text>
            </Pressable>
            <Text
              style={[
                styles.translation,
                translateState === "pending" && { color: colors.muted },
                translateState === "error" && { color: colors.danger, fontSize: 15 },
              ]}
              numberOfLines={3}
            >
              {translateState === "error" ? t("translateError") : translated}
            </Text>
            <IconButton icon="speak" label={t("speak")} onPress={speak} size={36} />
            <IconButton icon={copied ? "check" : "copy"} label={t("copy")} onPress={copy} color={copied ? colors.good : colors.muted} size={36} />
          </View>
        </View>
      </View>

      <View style={styles.dock}>
        <IconButton
          icon="sparkle"
          label={t("smooth")}
          onPress={() => ai.start(text)}
          disabled={!text.trim() || phase.kind === "loading"}
          color={colors.accent}
          size={48}
          style={styles.round}
        />
        <Pressable
          style={styles.shutter}
          onPress={() => setActive((a) => !a)}
          accessibilityRole="button"
          accessibilityLabel={t(active ? "stop" : "start")}
        >
          <View style={[styles.shutterInner, active && styles.shutterOn]} />
        </Pressable>
        <IconButton
          icon="flip"
          label={t("flip")}
          onPress={() => setFacing((f) => (f === "user" ? "environment" : "user"))}
          disabled={!active}
          color={colors.text}
          size={48}
          style={styles.round}
        />
      </View>

      <ConsentModal phase={phase} onToggle={ai.toggle} onNever={ai.neverUse} onConfirm={ai.confirm} onClose={ai.cancel} />

      <PickerModal
        visible={picker}
        title={t("targetLang")}
        options={TARGET_LANGUAGES.map((l) => ({ value: l.code, label: l.name }))}
        value={settings.dstLang}
        onSelect={(v) => update({ dstLang: v })}
        onClose={() => setPicker(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topbar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 8, marginRight: "auto" },
  logo: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center" },
  brandText: { color: colors.text, fontSize: 18, fontWeight: "700" },
  pill: { backgroundColor: colors.glass, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: colors.line },
  pillText: { color: colors.text, fontSize: 13 },
  chip: { position: "absolute", right: 16 },
  bottomStack: { position: "absolute", left: 12, right: 12, bottom: 104, gap: 8 },
  toast: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: radius.md, backgroundColor: colors.glassStrong },
  toastText: { color: colors.text, fontSize: 13, flex: 1 },
  aiCard: {
    padding: 14,
    gap: 6,
    borderRadius: radius.md,
    backgroundColor: colors.glassStrong,
    borderWidth: 1,
    borderColor: "rgba(255,214,10,0.35)",
  },
  aiRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  aiLabel: { color: colors.accent, fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  aiSentence: { color: colors.text, fontSize: 18, fontWeight: "600", lineHeight: 25 },
  aiMuted: { color: colors.muted, fontSize: 13 },
  aiActions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" },
  sheet: {
    borderRadius: radius.lg,
    backgroundColor: colors.glassStrong,
    borderWidth: 1,
    borderColor: colors.line,
    overflow: "hidden",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 10, paddingLeft: 12, paddingRight: 6, minHeight: 58 },
  rowTarget: { borderTopWidth: 1, borderTopColor: colors.line },
  langTag: {
    height: 30,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 6,
  },
  langTagText: { color: colors.text, fontSize: 12, fontWeight: "700", letterSpacing: 0.5 },
  spelled: { flex: 1, color: colors.text, fontSize: 17, fontWeight: "600", letterSpacing: 1.5 },
  placeholder: { color: colors.muted, fontWeight: "400", letterSpacing: 0 },
  translation: { flex: 1, color: colors.text, fontSize: 20, fontWeight: "600" },
  dock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 96,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 48,
  },
  round: { borderRadius: 24, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.line },
  shutter: { width: 74, height: 74, borderRadius: 37, borderWidth: 4, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: "#fff" },
  shutterOn: { width: 28, height: 28, borderRadius: 8, backgroundColor: "#ff453a" },
});
