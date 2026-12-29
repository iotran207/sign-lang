// Studio: người dùng tự dạy app ký hiệu riêng, kiểu "AI Studio" rút gọn — 3 bước trên một màn:
// Dữ liệu (thu mẫu bằng camera) → Huấn luyện (train MLP ngay trên máy, xem biểu đồ) → Thử & dùng.
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Line, Polyline } from "react-native-svg";
import baseSamplesJson from "../assets/base_samples.json";
import { Icon } from "../components/Icon";
import { Button, Card, HoldChip, IconButton, SectionTitle, Segmented } from "../components/ui";
import {
  addSamples,
  addSign,
  allSamples,
  deleteModel,
  deleteSamples,
  deleteSign,
  getModel,
  listModels,
  listSigns,
  sampleCounts,
  saveModel,
  type SavedModel,
  type Sign,
} from "../db";
import { SignClassifier, type ModelJson } from "../lib/classifier";
import { FEATURE_VERSION } from "../lib/features";
import { MAX_SIGN_TEXT, makeSignLabel } from "../lib/hold";
import { t } from "../lib/i18n";
import { DEFAULT_TRAIN_OPTIONS, trainModel, type EpochStats, type TrainResult } from "../lib/trainer";
import { useModel } from "../state/models";
import { colors, radius } from "../theme";
import { HandCamera, type Facing } from "../vision/HandCamera";
import { useSignRecognizer } from "../vision/useSignRecognizer";
import { MotionSection } from "./MotionStudio";

const BASE_SAMPLES = (baseSamplesJson as { samples: Record<string, number[][]> }).samples;
const BASE_LETTERS = Object.keys(BASE_SAMPLES).sort();
const MIN_SAMPLES = 20; // tối thiểu cho mỗi ký hiệu riêng
const RECORD_INTERVAL_MS = 100; // ~10 mẫu/giây khi giữ nút ghi

type Tab = "data" | "train" | "test";

export function StudioScreen() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>("data");
  const [signs, setSigns] = useState<Sign[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  const refresh = useCallback(async () => {
    const [s, c] = await Promise.all([listSigns(), sampleCounts()]);
    setSigns(s);
    setCounts(c);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Studio</Text>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "data", label: `1 · ${t("studioData")}` },
            { value: "train", label: `2 · ${t("studioTrain")}` },
            { value: "test", label: `3 · ${t("studioTest")}` },
          ]}
        />
      </View>
      {tab === "data" && <DataTab signs={signs} counts={counts} refresh={refresh} />}
      {tab === "train" && <TrainTab signs={signs} counts={counts} onSaved={() => setTab("test")} />}
      {tab === "test" && <TestTab />}
    </View>
  );
}

// ---------------- 1. Dữ liệu ----------------

function DataTab({ signs, counts, refresh }: { signs: Sign[]; counts: Record<string, number>; refresh: () => Promise<void> }) {
  const [creating, setCreating] = useState(false);
  const [newText, setNewText] = useState("");
  const [recording, setRecording] = useState<{ label: string; display: string; custom: boolean } | null>(null);

  async function create() {
    const display = newText.trim().replace(/\s+/g, " ");
    if (!display) return;
    if (signs.some((s) => s.display.toLowerCase() === display.toLowerCase())) {
      Alert.alert(t("newSign"), t("signExists"));
      return;
    }
    const label = makeSignLabel(display, [...BASE_LETTERS, ...signs.map((s) => s.label)]);
    await addSign(label, display);
    await refresh();
    setCreating(false);
    setNewText("");
    setRecording({ label, display, custom: true });
  }

  // Xuất toàn bộ mẫu của người dùng ra JSON để train trên máy tính (mobile/scripts/train-export.mjs),
  // rồi nạp model lại bằng "Nhập model".
  async function exportSamples() {
    const rows = await allSamples();
    if (!rows.length) {
      Alert.alert(t("exportSamples"), t("noSamples"));
      return;
    }
    const samples: Record<string, number[][]> = {};
    for (const r of rows) (samples[r.label] ??= []).push(r.features);
    const file = new File(Paths.cache, `handspeak-samples-${Date.now()}.json`);
    file.write(JSON.stringify({ format: "handspeak-samples", feature_version: FEATURE_VERSION, signs, samples }));
    await Sharing.shareAsync(file.uri, { mimeType: "application/json" });
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.sectionRow}>
        <SectionTitle>{t("mySigns")}</SectionTitle>
        <Button compact label={t("newSign")} icon="plus" onPress={() => setCreating(true)} />
      </View>
      {signs.length === 0 && <Text style={styles.muted}>{t("noCustomSigns")}</Text>}
      {signs.map((s) => {
        const n = counts[s.label] ?? 0;
        return (
          <Pressable key={s.label} onPress={() => setRecording({ label: s.label, display: s.display, custom: true })}>
            <Card style={styles.signRow}>
              <View style={styles.signBadge}>
                <Icon name="hand" size={20} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.signName} numberOfLines={3}>
                  {s.display}
                </Text>
                <Text style={[styles.muted, n < MIN_SAMPLES && { color: colors.danger }]}>{t("sampleCount", { n })}</Text>
              </View>
              <Icon name="arrow" size={18} color={colors.muted} />
            </Card>
          </Pressable>
        );
      })}
      {Object.keys(counts).length > 0 && (
        <Button compact kind="secondary" label={t("exportSamples")} icon="send" onPress={exportSamples} />
      )}

      <MotionSection />

      <SectionTitle>{t("baseLetters")}</SectionTitle>
      <View style={styles.grid}>
        {BASE_LETTERS.map((l) => (
          <Pressable key={l} style={styles.tile} onPress={() => setRecording({ label: l, display: l, custom: false })}>
            <Text style={styles.tileLetter}>{l}</Text>
            {(counts[l] ?? 0) > 0 && <Text style={styles.tileCount}>+{counts[l]}</Text>}
          </Pressable>
        ))}
      </View>

      <Modal visible={creating} transparent animationType="fade" onRequestClose={() => setCreating(false)}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>{t("newSign")}</Text>
            <Text style={styles.muted}>{t("signText")}</Text>
            <TextInput
              autoFocus
              value={newText}
              onChangeText={setNewText}
              placeholder={t("signTextPlaceholder")}
              placeholderTextColor={colors.muted}
              style={[styles.textInput, { minHeight: 80, textAlignVertical: "top" }]}
              multiline
              maxLength={MAX_SIGN_TEXT}
            />
            <Text style={[styles.muted, { alignSelf: "flex-end", fontSize: 12 }]}>
              {newText.length}/{MAX_SIGN_TEXT}
            </Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button kind="secondary" label={t("cancel")} onPress={() => setCreating(false)} style={{ flex: 1 }} />
              <Button label={t("create")} onPress={create} disabled={!newText.trim()} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {recording && (
        <Recorder
          {...recording}
          mine={counts[recording.label] ?? 0}
          base={BASE_SAMPLES[recording.label]?.length ?? 0}
          onChanged={refresh}
          onClose={() => setRecording(null)}
        />
      )}
    </ScrollView>
  );
}

function Recorder({
  label,
  display,
  custom,
  mine,
  base,
  onChanged,
  onClose,
}: {
  label: string;
  display: string;
  custom: boolean;
  mine: number;
  base: number;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [isRecording, setIsRecording] = useState(false);
  const [pending, setPending] = useState(0);
  const [handSeen, setHandSeen] = useState(false);
  const [facing, setFacing] = useState<Facing>("user");
  const buffer = useRef<number[][]>([]);
  const recordingRef = useRef(false);
  const lastAt = useRef(0);

  const onFeatures = useCallback((features: Float64Array | null) => {
    setHandSeen((seen) => (seen === !!features ? seen : !!features));
    if (!recordingRef.current || !features) return;
    const now = Date.now();
    if (now - lastAt.current < RECORD_INTERVAL_MS) return;
    lastAt.current = now;
    buffer.current.push(Array.from(features, (v) => Math.round(v * 1e5) / 1e5));
    setPending(buffer.current.length);
  }, []);

  async function stop() {
    recordingRef.current = false;
    setIsRecording(false);
    const batch = buffer.current;
    buffer.current = [];
    await addSamples(label, batch);
    await onChanged();
    setPending(0);
  }

  function confirm(action: () => Promise<void>) {
    Alert.alert(t("confirmTitle"), t("confirmBody"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("ok"), style: "destructive", onPress: action },
    ]);
  }

  const total = mine + pending;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.recorder}>
        <HandCamera active facing={facing} onFeatures={onFeatures} style={StyleSheet.absoluteFill} />
        <View style={[styles.recorderTop, { paddingTop: insets.top + 8 }]}>
          <IconButton icon="close" label={t("done")} onPress={onClose} color={colors.text} />
          <View style={{ flex: 1, alignItems: "center" }}>
            <Text style={styles.recorderTitle} numberOfLines={2} adjustsFontSizeToFit>
              {display}
            </Text>
            <Text style={styles.recorderSub}>{custom ? t("sampleCount", { n: total }) : t("baseAndMine", { base, mine: total })}</Text>
          </View>
          <IconButton icon="flip" label={t("flip")} onPress={() => setFacing((f) => (f === "user" ? "environment" : "user"))} color={colors.text} />
        </View>

        <View style={[styles.recorderBottom, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={styles.recordHint}>{handSeen ? t("recordHint") : t("noHandSeen")}</Text>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.min(total / 50, 1) * 100}%` }]} />
          </View>
          <Pressable
            onPressIn={() => {
              recordingRef.current = true;
              setIsRecording(true);
            }}
            onPressOut={stop}
            style={[styles.recordBtn, isRecording && styles.recordBtnOn]}
            accessibilityLabel={t("holdToRecord")}
          >
            <View style={[styles.recordDot, isRecording && { borderRadius: 8, width: 30, height: 30 }]} />
          </Pressable>
          <Text style={styles.recordLabel}>{isRecording ? t("recording") : t("holdToRecord")}</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {mine > 0 && (
              <Button compact kind="danger" label={t("deleteMySamples")} onPress={() => confirm(async () => {
                await deleteSamples(label);
                await onChanged();
              })} />
            )}
            {custom && (
              <Button compact kind="danger" label={t("deleteSign")} icon="trash" onPress={() => confirm(async () => {
                await deleteSign(label);
                await onChanged();
                onClose();
              })} />
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ---------------- 2. Huấn luyện ----------------

const EPOCH_CHOICES = [30, 60, 120];
const LR_CHOICES = [0.001, 0.003, 0.01];
const HIDDEN_CHOICES = [32, 64, 128];

function TrainTab({ signs, counts, onSaved }: { signs: Sign[]; counts: Record<string, number>; onSaved: () => void }) {
  const { setActive } = useModel();
  const [includeBase, setIncludeBase] = useState(true);
  const [advanced, setAdvanced] = useState(false);
  const [epochs, setEpochs] = useState(DEFAULT_TRAIN_OPTIONS.epochs);
  const [lr, setLr] = useState(DEFAULT_TRAIN_OPTIONS.learningRate);
  const [hidden, setHidden] = useState(DEFAULT_TRAIN_OPTIONS.hidden);
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<EpochStats[]>([]);
  const [result, setResult] = useState<TrainResult | null>(null);
  const [saved, setSaved] = useState(false);
  const stopRef = useRef(false);

  const personalLetters = BASE_LETTERS.filter((l) => (counts[l] ?? 0) > 0);
  const numSigns = (includeBase ? BASE_LETTERS.length : personalLetters.length) + signs.length;
  const numSamples =
    (includeBase ? BASE_LETTERS.reduce((n, l) => n + BASE_SAMPLES[l].length, 0) : 0) +
    Object.values(counts).reduce((a, b) => a + b, 0);

  async function train() {
    const tooFew = signs.find((s) => (counts[s.label] ?? 0) < MIN_SAMPLES);
    if (tooFew) {
      Alert.alert(t("train"), t("needMoreSamples", { sign: tooFew.display, n: MIN_SAMPLES }));
      return;
    }
    const mine = await allSamples();
    const data = [
      ...(includeBase ? BASE_LETTERS.flatMap((l) => BASE_SAMPLES[l].map((features) => ({ label: l, features }))) : []),
      ...mine,
    ];
    if (new Set(data.map((d) => d.label)).size < 2) {
      Alert.alert(t("train"), t("needTwoSigns"));
      return;
    }
    stopRef.current = false;
    setRunning(true);
    setHistory([]);
    setResult(null);
    setSaved(false);
    try {
      const display = Object.fromEntries(signs.map((s) => [s.label, s.display]));
      const res = await trainModel(
        data,
        display,
        { epochs, learningRate: lr, hidden },
        {
          onEpoch: (s) => setHistory((h) => [...h, s]),
          shouldStop: () => stopRef.current,
          yieldFn: () => new Promise((r) => setTimeout(r, 0)),
        },
      );
      setResult(res);
    } catch (err: any) {
      Alert.alert(t("train"), String(err?.message ?? err));
    } finally {
      setRunning(false);
    }
  }

  async function saveAndUse() {
    if (!result) return;
    const name = new Date().toLocaleString();
    const id = await saveModel(name, result.model, result.valAcc);
    await setActive(id);
    setSaved(true);
    Alert.alert(t("saveAndUse"), t("savedModel"), [{ text: t("ok"), onPress: onSaved }]);
  }

  const last = history[history.length - 1];
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Card style={{ gap: 12 }}>
        <Text style={styles.summary}>{t("trainSummary", { signs: numSigns, samples: numSamples })}</Text>
        <View style={styles.switchRow}>
          <Text style={styles.label}>{t("includeBase")}</Text>
          <Switch value={includeBase} onValueChange={setIncludeBase} trackColor={{ true: colors.accent }} thumbColor="#fff" />
        </View>
        <Pressable onPress={() => setAdvanced((a) => !a)} style={styles.switchRow}>
          <Text style={styles.label}>{t("advanced")}</Text>
          <Text style={styles.muted}>{advanced ? "▲" : "▼"}</Text>
        </Pressable>
        {advanced && (
          <View style={{ gap: 10 }}>
            <ChoiceRow label={t("epochs")} values={EPOCH_CHOICES} value={epochs} onChange={setEpochs} />
            <ChoiceRow label={t("learningRate")} values={LR_CHOICES} value={lr} onChange={setLr} />
            <ChoiceRow label={t("hiddenSize")} values={HIDDEN_CHOICES} value={hidden} onChange={setHidden} />
          </View>
        )}
        {running ? (
          <Button kind="secondary" label={t("stopTraining")} onPress={() => (stopRef.current = true)} />
        ) : (
          <Button label={t("train")} icon="sparkle" onPress={train} />
        )}
      </Card>

      {history.length > 0 && (
        <Card style={{ marginTop: 14, gap: 10 }}>
          <View style={styles.switchRow}>
            <Text style={styles.label}>{t("trainingProgress", { epoch: last.epoch, total: epochs })}</Text>
            <Text style={styles.accuracy}>{Math.round(last.valAcc * 100)}%</Text>
          </View>
          <LossChart history={history} total={epochs} />
          <View style={{ flexDirection: "row", gap: 16 }}>
            <Legend color={colors.accent} label={`${t("loss")} (train)`} />
            <Legend color={colors.good} label={`${t("loss")} (val)`} />
            <Legend color="#60a5fa" label={t("accuracy")} />
          </View>
        </Card>
      )}

      {result && (
        <Card style={{ marginTop: 14, gap: 10 }}>
          <Text style={styles.label}>{t("accuracy")}</Text>
          <Text style={styles.bigNumber}>{(result.valAcc * 100).toFixed(1)}%</Text>
          {result.confusions.length > 0 && (
            <>
              <Text style={styles.label}>{t("confusions")}</Text>
              {result.confusions.map((c) => (
                <Text key={`${c.actual}-${c.predicted}`} style={styles.muted}>
                  {result.model.display?.[c.actual] ?? c.actual} → {result.model.display?.[c.predicted] ?? c.predicted} ({c.count})
                </Text>
              ))}
            </>
          )}
          <Button label={t("saveAndUse")} icon="check" onPress={saveAndUse} disabled={saved} />
        </Card>
      )}
    </ScrollView>
  );
}

function ChoiceRow({ label, values, value, onChange }: { label: string; values: number[]; value: number; onChange: (v: number) => void }) {
  return (
    <View style={styles.switchRow}>
      <Text style={styles.muted}>{label}</Text>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {values.map((v) => (
          <Pressable key={v} onPress={() => onChange(v)} style={[styles.choice, v === value && styles.choiceOn]}>
            <Text style={[styles.choiceText, v === value && { color: colors.accentText }]}>{v}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 10, height: 3, backgroundColor: color, borderRadius: 2 }} />
      <Text style={[styles.muted, { fontSize: 12 }]}>{label}</Text>
    </View>
  );
}

function LossChart({ history, total }: { history: EpochStats[]; total: number }) {
  const W = 300;
  const H = 120;
  const maxLoss = Math.max(...history.map((h) => Math.max(h.loss, h.valLoss)), 0.1);
  const x = (epoch: number) => ((epoch - 1) / Math.max(total - 1, 1)) * W;
  const points = (f: (h: EpochStats) => number) => history.map((h) => `${x(h.epoch)},${H - f(h) * H}`).join(" ");
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <Line x1="0" y1={H} x2={W} y2={H} stroke={colors.line} strokeWidth="1" />
      <Line x1="0" y1={H / 2} x2={W} y2={H / 2} stroke={colors.line} strokeWidth="1" strokeDasharray="4 4" />
      <Polyline points={points((h) => h.loss / maxLoss)} fill="none" stroke={colors.accent} strokeWidth="2" />
      <Polyline points={points((h) => h.valLoss / maxLoss)} fill="none" stroke={colors.good} strokeWidth="2" />
      <Polyline points={points((h) => h.valAcc)} fill="none" stroke="#60a5fa" strokeWidth="2" />
    </Svg>
  );
}

// ---------------- 3. Thử & dùng ----------------

function TestTab() {
  const { classifier, activeId, setActive } = useModel();
  const [models, setModels] = useState<SavedModel[]>([]);
  const { pred, progress, onFeatures } = useSignRecognizer(classifier);

  const refresh = useCallback(() => listModels().then(setModels), []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const top = pred
    ? pred.probs
        .map((p, i) => ({ label: classifier.displayOf(classifier.labels[i]), p }))
        .sort((a, b) => b.p - a.p)
        .slice(0, 5)
    : [];

  async function exportModel(m: SavedModel) {
    const json = await getModel(m.id);
    if (!json) return;
    const file = new File(Paths.cache, `handspeak-model-${m.id}.json`);
    file.write(JSON.stringify(json));
    await Sharing.shareAsync(file.uri, { mimeType: "application/json" });
  }

  async function importModel() {
    try {
      const picked = await File.pickFileAsync({ mimeTypes: ["application/json", "text/plain", "*/*"] });
      if (picked.canceled) return;
      const json = JSON.parse(await picked.result.text()) as ModelJson;
      new SignClassifier(json); // kiểm tra định dạng
      if (!Array.isArray(json.labels) || !Array.isArray(json.layers)) throw new Error("bad model");
      const id = await saveModel(picked.result.name || "import", json, null);
      await setActive(id);
      refresh();
    } catch (err) {
      console.warn(err);
      Alert.alert(t("importModel"), t("importError"));
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.testCamera}>
        <HandCamera active facing="user" onFeatures={onFeatures} style={StyleSheet.absoluteFill} />
        <View style={{ position: "absolute", top: 10, right: 10 }}>
          <HoldChip text={pred ? pred.display : "–"} progress={progress} size={70} />
        </View>
      </View>
      <Text style={[styles.muted, { textAlign: "center", marginVertical: 8 }]}>{t("testHint")}</Text>
      {top.map((r) => (
        <View key={r.label} style={styles.barRow}>
          <Text style={styles.barLabel} numberOfLines={1}>
            {r.label}
          </Text>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${r.p * 100}%` }]} />
          </View>
          <Text style={styles.barValue}>{Math.round(r.p * 100)}%</Text>
        </View>
      ))}

      <View style={styles.sectionRow}>
        <SectionTitle>{t("models")}</SectionTitle>
        <Button compact kind="secondary" label={t("importModel")} onPress={importModel} />
      </View>
      <Card style={[styles.modelRow, activeId === null && styles.modelActive]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.signName}>{t("baseModel")}</Text>
          <Text style={styles.muted}>A–Z</Text>
        </View>
        {activeId === null ? (
          <Text style={styles.activeTag}>{t("active")}</Text>
        ) : (
          <Button compact kind="secondary" label={t("useModel")} onPress={() => setActive(null)} />
        )}
      </Card>
      {models.map((m) => (
        <Card key={m.id} style={[styles.modelRow, activeId === m.id && styles.modelActive]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.signName}>{m.name}</Text>
            <Text style={styles.muted} numberOfLines={1}>
              {m.labels.length} · {m.accuracy !== null ? `${(m.accuracy * 100).toFixed(1)}%` : "—"}
            </Text>
          </View>
          {activeId === m.id ? (
            <Text style={styles.activeTag}>{t("active")}</Text>
          ) : (
            <Button compact kind="secondary" label={t("useModel")} onPress={() => setActive(m.id)} />
          )}
          <IconButton icon="send" label={t("exportModel")} onPress={() => exportModel(m)} size={36} />
          <IconButton
            icon="trash"
            label={t("deleteModel")}
            size={36}
            onPress={() =>
              Alert.alert(t("confirmTitle"), t("confirmBody"), [
                { text: t("cancel"), style: "cancel" },
                {
                  text: t("ok"),
                  style: "destructive",
                  onPress: async () => {
                    if (activeId === m.id) await setActive(null);
                    await deleteModel(m.id);
                    refresh();
                  },
                },
              ])
            }
          />
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 16, gap: 12, paddingBottom: 8 },
  title: { color: colors.text, fontSize: 22, fontWeight: "700" },
  scroll: { padding: 16, paddingBottom: 40 },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  signRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  signBadge: { width: 40, height: 40, borderRadius: 12, backgroundColor: "rgba(255,214,10,0.12)", alignItems: "center", justifyContent: "center" },
  signName: { color: colors.text, fontSize: 16, fontWeight: "600" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  tileLetter: { color: colors.text, fontSize: 20, fontWeight: "700" },
  tileCount: { position: "absolute", bottom: 3, right: 5, color: colors.good, fontSize: 10, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "center", padding: 20 },
  dialog: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 20, gap: 12 },
  dialogTitle: { color: colors.text, fontSize: 20, fontWeight: "700" },
  textInput: { backgroundColor: colors.surface2, color: colors.text, borderRadius: radius.sm, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  recorder: { flex: 1, backgroundColor: "#000" },
  recorderTop: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, backgroundColor: "rgba(0,0,0,0.35)", paddingBottom: 8 },
  recorderTitle: { color: colors.text, fontSize: 22, fontWeight: "700" },
  recorderSub: { color: colors.muted, fontSize: 13 },
  recorderBottom: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", gap: 12, paddingHorizontal: 20, paddingTop: 16, backgroundColor: "rgba(0,0,0,0.55)" },
  recordHint: { color: colors.text, textAlign: "center", fontSize: 14, lineHeight: 20 },
  progressTrack: { alignSelf: "stretch", height: 6, borderRadius: 3, backgroundColor: colors.line, overflow: "hidden" },
  progressFill: { height: 6, backgroundColor: colors.good },
  recordBtn: { width: 82, height: 82, borderRadius: 41, borderWidth: 4, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  recordBtnOn: { borderColor: "#ff453a" },
  recordDot: { width: 62, height: 62, borderRadius: 31, backgroundColor: "#ff453a" },
  recordLabel: { color: colors.text, fontWeight: "600" },
  summary: { color: colors.text, fontSize: 16, fontWeight: "600" },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  label: { color: colors.text, fontSize: 15, fontWeight: "600" },
  choice: { paddingHorizontal: 12, height: 32, borderRadius: radius.pill, backgroundColor: colors.surface2, justifyContent: "center" },
  choiceOn: { backgroundColor: colors.accent },
  choiceText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  accuracy: { color: "#60a5fa", fontSize: 16, fontWeight: "700" },
  bigNumber: { color: colors.good, fontSize: 40, fontWeight: "800" },
  testCamera: { height: 300, borderRadius: radius.lg, overflow: "hidden" },
  barRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 },
  barLabel: { color: colors.text, width: 120, fontWeight: "600" },
  barTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.surface2, overflow: "hidden" },
  barFill: { height: 10, backgroundColor: colors.accent },
  barValue: { color: colors.muted, width: 42, textAlign: "right", fontSize: 13 },
  modelRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  modelActive: { borderColor: colors.accent },
  activeTag: { color: colors.accent, fontWeight: "700", fontSize: 13, paddingHorizontal: 8 },
});
