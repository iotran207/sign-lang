// Phần "Động tác" trong Studio: dạy ký hiệu dùng cả thân và hai tay. Hai tay đều bận nên không giữ nút:
// bấm Bắt đầu, lùi ra, rồi mỗi lần giơ tay → hạ tay là một mẫu.
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon } from "../components/Icon";
import { Button, Card, IconButton, SectionTitle } from "../components/ui";
import { addMotion, addMotionSample, deleteLastMotionSample, deleteMotion, listMotions, type Motion } from "../db";
import { MAX_SIGN_TEXT, makeSignLabel } from "../lib/hold";
import { t } from "../lib/i18n";
import { motionEncoder } from "../state/motions";
import { colors, radius } from "../theme";
import { HandCamera, type Facing } from "../vision/HandCamera";
import { useMotionClips } from "../vision/useMotionClips";

const GOOD_SAMPLES = 3;
const COUNTDOWN_S = 3;

export function MotionSection() {
  const [motions, setMotions] = useState<Motion[]>([]);
  const [creating, setCreating] = useState(false);
  const [text, setText] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const refresh = useCallback(async () => setMotions(await listMotions()), []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  async function create() {
    const display = text.trim().replace(/\s+/g, " ");
    if (!display) return;
    if (motions.some((m) => m.display.toLowerCase() === display.toLowerCase())) {
      Alert.alert(t("newMotion"), t("signExists"));
      return;
    }
    const label = makeSignLabel(display, motions.map((m) => m.label));
    await addMotion(label, display);
    await refresh();
    setCreating(false);
    setText("");
    setOpen(label);
  }

  const current = motions.find((m) => m.label === open);
  return (
    <View>
      <View style={styles.row}>
        <SectionTitle>{t("myMotions")}</SectionTitle>
        <Button compact label={t("newMotion")} icon="plus" onPress={() => setCreating(true)} />
      </View>
      <Text style={[styles.muted, { marginBottom: 8 }]}>{t("motionsHint", { n: motionEncoder.words.length })}</Text>
      {motions.map((m) => (
        <Pressable key={m.label} onPress={() => setOpen(m.label)} accessibilityRole="button">
          <Card style={styles.item}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={3}>
                {m.display}
              </Text>
              <Text style={[styles.muted, m.samples < GOOD_SAMPLES && { color: colors.danger }]}>{t("sampleCount", { n: m.samples })}</Text>
            </View>
            <Icon name="arrow" size={18} color={colors.muted} />
          </Card>
        </Pressable>
      ))}

      <Modal visible={creating} transparent animationType="fade" onRequestClose={() => setCreating(false)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>{t("newMotion")}</Text>
            <Text style={styles.muted}>{t("signText")}</Text>
            <TextInput
              autoFocus
              value={text}
              onChangeText={setText}
              placeholder={t("signTextPlaceholder")}
              placeholderTextColor={colors.muted}
              style={styles.input}
              maxLength={MAX_SIGN_TEXT}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button kind="secondary" label={t("cancel")} onPress={() => setCreating(false)} style={{ flex: 1 }} />
              <Button label={t("create")} onPress={create} disabled={!text.trim()} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {current && <MotionRecorder motion={current} onChanged={refresh} onClose={() => setOpen(null)} />}
    </View>
  );
}

function MotionRecorder({ motion, onChanged, onClose }: { motion: Motion; onChanged: () => Promise<void>; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [facing, setFacing] = useState<Facing>("user");
  const [listening, setListening] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const canSave = listening && countdown === 0;
  const canSaveRef = useRef(canSave);
  canSaveRef.current = canSave;

  const { status, onBodyFrame, reset } = useMotionClips(async (features) => {
    if (!canSaveRef.current) return;
    await addMotionSample(motion.label, features, motionEncoder);
    await onChanged();
  });

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => {
      if (countdown === 1) reset(); // bỏ đoạn "với tay bấm nút" trước khi bắt đầu ghi
      setCountdown(countdown - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdown, reset]);

  const hint = !listening
    ? t("motionSetup")
    : countdown > 0
      ? t("motionCountdown", { n: countdown })
      : t(status === "none" ? "motionNoBody" : status === "ready" ? "motionReady" : "motionRecording");

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.recorder}>
        <HandCamera active facing={facing} onBodyFrame={onBodyFrame} style={StyleSheet.absoluteFill} />
        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <IconButton icon="close" label={t("done")} onPress={onClose} color={colors.text} />
          <View style={{ flex: 1, alignItems: "center" }}>
            <Text style={styles.dialogTitle} numberOfLines={2} adjustsFontSizeToFit>
              {motion.display}
            </Text>
            <Text style={[styles.count, motion.samples >= GOOD_SAMPLES && { color: colors.good }]}>{t("sampleCount", { n: motion.samples })}</Text>
          </View>
          <IconButton icon="flip" label={t("flip")} onPress={() => setFacing((f) => (f === "user" ? "environment" : "user"))} color={colors.text} />
        </View>
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={[styles.hint, listening && styles.hintBig, canSave && status === "recording" && { color: colors.good }]}>{hint}</Text>
          <Button
            kind={listening ? "secondary" : "primary"}
            label={t(listening ? "motionStop" : "motionStart")}
            onPress={() => {
              setListening(!listening);
              setCountdown(listening ? 0 : COUNTDOWN_S);
            }}
            style={{ alignSelf: "stretch" }}
          />
          {!listening && (
            <View style={{ flexDirection: "row", gap: 10 }}>
              {motion.samples > 0 && (
                <Button
                  compact
                  kind="danger"
                  label={t("motionUndo")}
                  onPress={async () => {
                    await deleteLastMotionSample(motion.label);
                    await onChanged();
                  }}
                />
              )}
              <Button
                compact
                kind="danger"
                label={t("deleteSign")}
                icon="trash"
                onPress={() =>
                  Alert.alert(t("confirmTitle"), t("confirmBody"), [
                    { text: t("cancel"), style: "cancel" },
                    {
                      text: t("ok"),
                      style: "destructive",
                      onPress: async () => {
                        await deleteMotion(motion.label);
                        onClose();
                        await onChanged();
                      },
                    },
                  ])
                }
              />
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  item: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  name: { color: colors.text, fontSize: 16, fontWeight: "600" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "center", padding: 20 },
  dialog: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 20, gap: 12 },
  dialogTitle: { color: colors.text, fontSize: 20, fontWeight: "700" },
  input: { backgroundColor: colors.surface2, color: colors.text, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  recorder: { flex: 1, backgroundColor: "#000" },
  top: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingBottom: 8, backgroundColor: "rgba(0,0,0,0.35)" },
  count: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", gap: 12, paddingHorizontal: 20, paddingTop: 16, backgroundColor: "rgba(0,0,0,0.55)" },
  hint: { color: colors.text, textAlign: "center", fontSize: 15, lineHeight: 21 },
  hintBig: { fontSize: 24, lineHeight: 30, fontWeight: "700" },
});
