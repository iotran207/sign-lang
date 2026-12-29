// Studio: người dùng tự dạy app ký hiệu riêng, kiểu "AI Studio" rút gọn — 3 bước trên một màn:
// Dạy (thu mẫu bằng camera) → Học (train MLP ngay trên máy) → Thử (và chọn model đang dùng).
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Line, Polyline } from "react-native-svg";
import baseSamplesJson from "../assets/base_samples.json";
import { Glass, GlassButton } from "../components/Glass";
import { Icon } from "../components/Icon";
import { Sea } from "../components/Sea";
import { Button, Card, Dialog, HoldChip, IconButton, SectionTitle, Segmented } from "../components/ui";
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
import { SIGN_PHOTOS } from "../lib/signPhotos";
import { DEFAULT_TRAIN_OPTIONS, trainModel, type EpochStats, type TrainResult } from "../lib/trainer";
import { useModel } from "../state/models";
import { ForceScheme, radius, themed, useTheme } from "../theme";
import { HandCamera, type Facing } from "../vision/HandCamera";
import { useSignRecognizer } from "../vision/useSignRecognizer";

const BASE_SAMPLES = (baseSamplesJson as { samples: Record<string, number[][]> }).samples;
const BASE_LETTERS = Object.keys(BASE_SAMPLES).sort();
const MIN_SAMPLES = 20; // tối thiểu cho mỗi ký hiệu riêng
const RECORD_INTERVAL_MS = 100; // ~10 mẫu/giây khi giữ nút ghi

type Tab = "data" | "train" | "test";

export function StudioScreen({ onBack }: { onBack: () => void }) {
  const styles = useStyles();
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
      <Sea />
      <View style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <GlassButton label={t("tabTalk")} onPress={onBack} style={{ width: 48, height: 48, borderRadius: 24 }}>
            <Icon name="home" size={20} />
          </GlassButton>
          <Text style={styles.title}>{t("teachSigns")}</Text>
        </View>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "data", label: t("studioData") },
            { value: "train", label: t("studioTrain") },
            { value: "test", label: t("studioTest") },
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
  const styles = useStyles();
  const c = useTheme();
  const bottomSpace = useSafeAreaInsets().bottom;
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
    await file.write(JSON.stringify({ format: "handspeak-samples", feature_version: FEATURE_VERSION, signs, samples }));
    await Sharing.shareAsync(file.uri, { mimeType: "application/json" });
  }

  return (
    <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpace + 16 }]}>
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
                <Icon name="hand" size={22} color={c.accentText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.signName} numberOfLines={3}>
                  {s.display}
                </Text>
                <Text style={[styles.muted, n < MIN_SAMPLES && { color: c.danger }]}>{t("sampleCount", { n })}</Text>
              </View>
              <Icon name="chevron" size={18} color={c.muted} />
            </Card>
          </Pressable>
        );
      })}
      {Object.keys(counts).length > 0 && (
        <Button compact kind="secondary" label={t("exportSamples")} icon="share" onPress={exportSamples} style={{ alignSelf: "flex-start", marginTop: 4 }} />
      )}

      <SectionTitle>{t("baseLetters")}</SectionTitle>
      <View style={styles.grid}>
        {BASE_LETTERS.map((l) => (
          <Pressable key={l} style={styles.tile} accessibilityRole="button" accessibilityLabel={l} onPress={() => setRecording({ label: l, display: l, custom: false })}>
            {SIGN_PHOTOS[l] && <Image source={SIGN_PHOTOS[l]} style={styles.tilePhoto} />}
            <Text style={[styles.tileLetter, !!SIGN_PHOTOS[l] && styles.tileOnPhoto]}>{l}</Text>
            {(counts[l] ?? 0) > 0 && (
              <View style={styles.tileCount}>
                <Text style={styles.tileCountText}>+{counts[l]}</Text>
              </View>
            )}
          </Pressable>
        ))}
        <View style={styles.tileFill} />
      </View>

      <Dialog visible={creating} title={t("newSign")} onClose={() => setCreating(false)}>
        <Text style={styles.muted}>{t("signText")}</Text>
        <TextInput
          autoFocus
          value={newText}
          onChangeText={setNewText}
          placeholder={t("signTextPlaceholder")}
          placeholderTextColor={c.muted}
          accessibilityLabel={t("signText")}
          style={styles.textInput}
          multiline
          maxLength={MAX_SIGN_TEXT}
        />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button kind="secondary" label={t("cancel")} onPress={() => setCreating(false)} style={{ flex: 1 }} />
          <Button label={t("create")} onPress={create} disabled={!newText.trim()} style={{ flex: 1 }} />
        </View>
      </Dialog>

      {recording && (
        <ForceScheme value="dark">
          <Recorder
            {...recording}
            mine={counts[recording.label] ?? 0}
            base={BASE_SAMPLES[recording.label]?.length ?? 0}
            onChanged={refresh}
            onClose={() => setRecording(null)}
          />
        </ForceScheme>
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
  const styles = useStyles();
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
        <View style={[styles.recorderTop, { top: insets.top + 8 }]}>
          <GlassButton label={t("done")} onPress={onClose}>
            <Icon name="close" size={20} />
          </GlassButton>
          <Glass style={styles.recorderTitleBox}>
            <Text style={styles.recorderTitle} numberOfLines={2} adjustsFontSizeToFit>
              {display}
            </Text>
            <Text style={styles.recorderSub}>{custom ? t("sampleCount", { n: total }) : t("baseAndMine", { base, mine: total })}</Text>
          </Glass>
          <GlassButton label={t("flip")} onPress={() => setFacing((f) => (f === "user" ? "environment" : "user"))}>
            <Icon name="flip" size={20} />
          </GlassButton>
        </View>

        <Glass style={[styles.recorderBottom, { bottom: insets.bottom + 12 }]}>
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
            accessibilityRole="button"
            accessibilityLabel={t("holdToRecord")}
          >
            <View style={[styles.recordDot, isRecording && { borderRadius: 8, width: 30, height: 30 }]} />
          </Pressable>
          <Text style={styles.recordLabel}>{isRecording ? t("recording") : t("holdToRecord")}</Text>
          {(mine > 0 || custom) && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
              {mine > 0 && (
                <Button compact kind="danger" label={t("deleteMySamples")} onPress={() => confirm(async () => {
                  await deleteSamples(label);
                  await onChanged();
                })} />
              )}
              {custom && (
                <Button compact kind="danger" label={t("deleteSign")} onPress={() => confirm(async () => {
                  await deleteSign(label);
                  await onChanged();
                  onClose();
                })} />
              )}
            </View>
          )}
        </Glass>
      </View>
    </Modal>
  );
}

// ---------------- 2. Huấn luyện ----------------

const EPOCH_CHOICES = [30, 60, 120];
const LR_CHOICES = [0.001, 0.003, 0.01];
const HIDDEN_CHOICES = [32, 64, 128];
const ACCURACY_LINE = "#f0803c";

function TrainTab({ signs, counts, onSaved }: { signs: Sign[]; counts: Record<string, number>; onSaved: () => void }) {
  const styles = useStyles();
  const c = useTheme();
  const bottomSpace = useSafeAreaInsets().bottom;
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
    <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpace + 16 }]}>
      <Card style={{ gap: 14 }}>
        <Text style={styles.summary}>{t("trainSummary", { signs: numSigns, samples: numSamples })}</Text>
        <View style={styles.switchRow}>
          <Text style={styles.label}>{t("includeBase")}</Text>
          <Switch value={includeBase} onValueChange={setIncludeBase} trackColor={{ true: c.accent }} accessibilityLabel={t("includeBase")} />
        </View>
        {running ? (
          <Button kind="secondary" label={t("stopTraining")} onPress={() => (stopRef.current = true)} />
        ) : (
          <Button kind={result && !saved ? "secondary" : "primary"} label={t("train")} onPress={train} />
        )}
        {history.length > 0 && (
          <View style={{ gap: 8 }}>
            <View style={styles.switchRow}>
              <Text style={styles.muted}>{t("trainingProgress", { epoch: last.epoch, total: epochs })}</Text>
              <Text style={styles.muted}>
                {t("accuracy")} {Math.round(last.valAcc * 100)}%
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${(last.epoch / epochs) * 100}%` }]} />
            </View>
          </View>
        )}
      </Card>

      {result && (
        <Card style={{ marginTop: 14, gap: 10 }}>
          <Text style={styles.muted}>{t("accuracy")}</Text>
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
          <Button label={t("saveAndUse")} onPress={saveAndUse} disabled={saved} />
        </Card>
      )}

      <Pressable
        onPress={() => setAdvanced((a) => !a)}
        accessibilityRole="button"
        accessibilityState={{ expanded: advanced }}
        style={[styles.switchRow, styles.advanced]}
      >
        <Text style={styles.label}>{t("advanced")}</Text>
        <View style={{ transform: [{ rotate: advanced ? "-90deg" : "90deg" }] }}>
          <Icon name="chevron" size={18} color={c.muted} />
        </View>
      </Pressable>
      {advanced && (
        <Card style={{ gap: 12 }}>
          <ChoiceRow label={t("epochs")} values={EPOCH_CHOICES} value={epochs} onChange={setEpochs} />
          <ChoiceRow label={t("learningRate")} values={LR_CHOICES} value={lr} onChange={setLr} />
          <ChoiceRow label={t("hiddenSize")} values={HIDDEN_CHOICES} value={hidden} onChange={setHidden} />
          {history.length > 0 && (
            <>
              <LossChart history={history} total={epochs} />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
                <Legend color={c.accent} label={`${t("loss")} (train)`} />
                <Legend color={c.good} label={`${t("loss")} (val)`} />
                <Legend color={ACCURACY_LINE} label={t("accuracy")} />
              </View>
            </>
          )}
        </Card>
      )}
    </ScrollView>
  );
}

function ChoiceRow({ label, values, value, onChange }: { label: string; values: number[]; value: number; onChange: (v: number) => void }) {
  const styles = useStyles();
  const c = useTheme();
  return (
    <View style={styles.switchRow}>
      <Text style={styles.muted}>{label}</Text>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {values.map((v) => (
          <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="button" accessibilityState={{ selected: v === value }} style={[styles.choice, v === value && styles.choiceOn]}>
            <Text style={[styles.choiceText, v === value && { color: c.accentText }]}>{v}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 10, height: 3, backgroundColor: color, borderRadius: 2 }} />
      <Text style={[styles.muted, { fontSize: 12 }]}>{label}</Text>
    </View>
  );
}

function LossChart({ history, total }: { history: EpochStats[]; total: number }) {
  const c = useTheme();
  const W = 300;
  const H = 120;
  const maxLoss = Math.max(...history.map((h) => Math.max(h.loss, h.valLoss)), 0.1);
  const x = (epoch: number) => ((epoch - 1) / Math.max(total - 1, 1)) * W;
  const points = (f: (h: EpochStats) => number) => history.map((h) => `${x(h.epoch)},${H - f(h) * H}`).join(" ");
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <Line x1="0" y1={H} x2={W} y2={H} stroke={c.line} strokeWidth="1" />
      <Line x1="0" y1={H / 2} x2={W} y2={H / 2} stroke={c.line} strokeWidth="1" strokeDasharray="4 4" />
      <Polyline points={points((h) => h.loss / maxLoss)} fill="none" stroke={c.accent} strokeWidth="2" />
      <Polyline points={points((h) => h.valLoss / maxLoss)} fill="none" stroke={c.good} strokeWidth="2" />
      <Polyline points={points((h) => h.valAcc)} fill="none" stroke={ACCURACY_LINE} strokeWidth="2" />
    </Svg>
  );
}

// ---------------- 3. Thử & dùng ----------------

function TestTab() {
  const styles = useStyles();
  const bottomSpace = useSafeAreaInsets().bottom;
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
    await file.write(JSON.stringify(json));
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
    <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpace + 16 }]}>
      <View style={styles.testCamera}>
        <HandCamera active facing="user" onFeatures={onFeatures} style={StyleSheet.absoluteFill} />
        <ForceScheme value="dark">
          <View style={{ position: "absolute", bottom: 12, right: 12 }}>
            <HoldChip text={pred ? pred.display : "–"} progress={progress} size={72} />
          </View>
        </ForceScheme>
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
          <IconButton icon="share" label={t("exportModel")} onPress={() => exportModel(m)} size={38} />
          <IconButton
            icon="trash"
            label={t("deleteModel")}
            size={38}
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

const useStyles = themed((c) => ({
  root: { flex: 1, backgroundColor: c.bg },
  header: { paddingHorizontal: 20, gap: 14, paddingBottom: 10 },
  title: { color: c.text, fontSize: 28, fontWeight: "700" },
  scroll: { paddingHorizontal: 20, paddingTop: 6 },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  muted: { color: c.muted, fontSize: 15, lineHeight: 21 },
  signRow: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 10 },
  signBadge: { width: 48, height: 48, borderRadius: 24, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" },
  signName: { color: c.text, fontSize: 18, fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 },
  tile: { width: "31.5%", aspectRatio: 1, borderRadius: 22, overflow: "hidden", backgroundColor: c.card, borderWidth: 1, borderColor: c.glassEdge, alignItems: "center", justifyContent: "center" },
  tileFill: { width: "31.5%" },
  tilePhoto: { position: "absolute", width: "100%", height: "100%" },
  tileLetter: { color: c.text, fontSize: 40, fontWeight: "700" },
  tileOnPhoto: { position: "absolute", left: 11, top: 6, fontSize: 24, fontWeight: "700", color: "#0b2a30" },
  tileCount: { position: "absolute", bottom: 7, right: 7, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: "#0b2a30" },
  tileCountText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  textInput: {
    backgroundColor: c.fill,
    color: c.text,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 17,
    minHeight: 88,
    textAlignVertical: "top",
  },
  recorder: { flex: 1, backgroundColor: "#000" },
  recorderTop: { position: "absolute", left: 14, right: 14, flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  recorderTitleBox: { flexShrink: 1, alignItems: "center", borderRadius: radius.md, paddingHorizontal: 18, paddingVertical: 8 },
  recorderTitle: { color: c.text, fontSize: 24, fontWeight: "700" },
  recorderSub: { color: c.muted, fontSize: 13 },
  recorderBottom: { position: "absolute", left: 12, right: 12, alignItems: "center", gap: 12, padding: 18, borderRadius: radius.lg },
  recordHint: { color: c.text, textAlign: "center", fontSize: 16, lineHeight: 23 },
  progressTrack: { alignSelf: "stretch", height: 6, borderRadius: 3, backgroundColor: c.fill, overflow: "hidden" },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: c.good },
  recordBtn: { width: 82, height: 82, borderRadius: 41, borderWidth: 4, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  recordBtnOn: { borderColor: "#ff453a" },
  recordDot: { width: 62, height: 62, borderRadius: 31, backgroundColor: "#ff453a" },
  recordLabel: { color: c.text, fontWeight: "600", fontSize: 15 },
  summary: { color: c.text, fontSize: 18, fontWeight: "700" },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  advanced: { minHeight: 48, marginTop: 10 },
  label: { color: c.text, fontSize: 16, fontWeight: "600", flexShrink: 1 },
  choice: { paddingHorizontal: 13, height: 36, borderRadius: radius.pill, backgroundColor: c.fill, justifyContent: "center" },
  choiceOn: { backgroundColor: c.accent },
  choiceText: { color: c.text, fontSize: 14, fontWeight: "600" },
  bigNumber: { color: c.good, fontSize: 44, fontWeight: "800" },
  testCamera: { height: 340, borderRadius: radius.lg, overflow: "hidden" },
  barRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  barLabel: { color: c.text, width: 110, fontSize: 15, fontWeight: "600" },
  barTrack: { flex: 1, height: 12, borderRadius: 6, backgroundColor: c.card, overflow: "hidden" },
  barFill: { height: 12, borderRadius: 6, backgroundColor: c.accent },
  barValue: { color: c.text, width: 42, textAlign: "right", fontSize: 14 },
  modelRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  modelActive: { borderColor: c.accent, borderWidth: 2 },
  activeTag: { color: c.accent, fontWeight: "700", fontSize: 14, paddingHorizontal: 6 },
}));
