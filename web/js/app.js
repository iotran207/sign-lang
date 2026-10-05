import {
  DrawingUtils,
  FilesetResolver,
  HandLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/vision_bundle.mjs";
import { normalizeLandmarks } from "./features.js";
import { SignClassifier } from "./classifier.js";
import { STRINGS, UI_LANGUAGES, applyTranslations, pickLanguage, setLanguage, t } from "./i18n.js";
import { SOURCE_LANGUAGES, TARGET_LANGUAGES, Translator, findLanguage } from "./translate.js";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm";
const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const SIGN_MODEL_URL = "model/model.json";

const MIN_CONFIDENCE = 0.8; // dưới ngưỡng này không chốt chữ
const HOLD_MS = 600; // giữ cùng một chữ bao lâu thì chốt
const TRANSLATE_DELAY_MS = 500; // chờ người dùng ngừng thêm chữ rồi mới dịch
const RING_LENGTH = 182.2; // chu vi vòng tiến độ (2πr, r = 29)

const $ = (id) => document.getElementById(id);
const stage = $("stage");
const video = $("video");
const uploaded = $("uploaded");
const canvas = $("overlay");
const ctx = canvas.getContext("2d");
const drawing = new DrawingUtils(ctx);
const translator = new Translator();

let landmarker;
let classifier;
let stream = null;
let facingMode = "user";
let lastVideoTime = -1;
let text = "";
let translated = "";
let translateState = "ok"; // ok | pending | error
let translateTimer = 0;
let translateSeq = 0;
let statusKey = "loading";
let statusIsError = false;
const hold = { label: null, since: 0, committed: false };

// ---------- Lưu lựa chọn (localStorage có thể bị chặn nên luôn bọc try/catch) ----------
const prefs = {
  get(key) {
    try { return localStorage.getItem(`signa.${key}`); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(`signa.${key}`, value); } catch { /* bỏ qua */ }
  },
};

let srcLang = SOURCE_LANGUAGES.includes(prefs.get("src")) ? prefs.get("src") : "en";
let uiLang = setLanguage(pickLanguage(prefs.get("ui"), navigator.languages || [navigator.language]));
let dstLang = prefs.get("dst") || (uiLang !== srcLang ? uiLang : "vi");
if (!TARGET_LANGUAGES.some((l) => l.code === dstLang)) dstLang = "vi";

// ---------- Hiển thị ----------
function setStatus(key, isError = false) {
  statusKey = key;
  statusIsError = isError;
  renderStatus();
}

function renderStatus() {
  $("status").hidden = !statusKey;
  $("status").textContent = statusKey ? t(statusKey) : "";
  $("status").classList.toggle("error", statusIsError);
}

function renderLanguage() {
  applyTranslations();
  renderStatus();
  $("spelled").dataset.placeholder = t("empty");
  $("cameraBtn").title = t(stream ? "stop" : "start");
  $("cameraBtn").setAttribute("aria-label", $("cameraBtn").title);
  $("srcLang").textContent = srcLang.toUpperCase();
  renderTranslation();
}

function fillSelects() {
  $("uiLang").innerHTML = UI_LANGUAGES.map((code) => `<option value="${code}">${STRINGS[code].name}</option>`).join("");
  $("uiLang").value = uiLang;
  $("dstLang").innerHTML = TARGET_LANGUAGES.map((l) => `<option value="${l.code}">${l.name}</option>`).join("");
  $("dstLang").value = dstLang;
}

function showPrediction(pred) {
  $("letter").textContent = pred ? pred.label : "–";
  $("conf").textContent = pred ? `${Math.round(pred.confidence * 100)}%` : "";
}

function setRing(progress) {
  $("ring").style.strokeDashoffset = String(RING_LENGTH * (1 - progress));
}

function drawHand(result, width, height) {
  canvas.width = width;
  canvas.height = height;
  ctx.clearRect(0, 0, width, height);
  const scale = Math.max(width, height) / 640;
  for (const lms of result.landmarks) {
    drawing.drawConnectors(lms, HandLandmarker.HAND_CONNECTIONS, { color: "rgba(255,255,255,0.85)", lineWidth: 2.5 * scale });
    drawing.drawLandmarks(lms, { color: "#ffd60a", fillColor: "#ffd60a", lineWidth: 0, radius: 3.5 * scale });
  }
}

// ---------- Văn bản & dịch ----------
function setText(value) {
  text = value;
  $("spelled").textContent = text;
  scheduleTranslation();
}

function renderTranslation(state = translateState) {
  translateState = state;
  const el = $("translation");
  el.classList.toggle("pending", state === "pending");
  el.classList.toggle("error", state === "error");
  el.lang = findLanguage(dstLang).speech;
  el.textContent = state === "error" ? t("translateError") : translated;
}

function scheduleTranslation() {
  clearTimeout(translateTimer);
  if (!text.trim()) {
    translated = "";
    renderTranslation("ok");
    return;
  }
  renderTranslation("pending");
  translateTimer = setTimeout(runTranslation, TRANSLATE_DELAY_MS);
}

async function runTranslation() {
  const seq = ++translateSeq;
  try {
    const result = await translator.translate(text, srcLang, dstLang);
    if (seq !== translateSeq) return;
    translated = result;
    renderTranslation("ok");
  } catch (err) {
    if (seq !== translateSeq || err.name === "AbortError") return;
    console.warn("Lỗi dịch:", err);
    renderTranslation("error");
  }
}

function speak() {
  const content = translated || text;
  if (!content.trim() || !("speechSynthesis" in window)) return;
  const utter = new SpeechSynthesisUtterance(content);
  utter.lang = translated ? findLanguage(dstLang).speech : findLanguage(srcLang).speech;
  speechSynthesis.cancel();
  speechSynthesis.speak(utter);
}

async function copy() {
  const content = translated || text;
  if (!content.trim()) return;
  try {
    await navigator.clipboard.writeText(content);
  } catch {
    return;
  }
  $("copyIcon").setAttribute("href", "#i-check");
  $("copyBtn").classList.add("done");
  setTimeout(() => {
    $("copyIcon").setAttribute("href", "#i-copy");
    $("copyBtn").classList.remove("done");
  }, 1200);
}

// ---------- Nhận diện ----------
// Trả về dự đoán từ kết quả MediaPipe, hoặc null nếu không thấy tay.
function classify(result, aspectRatio) {
  if (!result.landmarks.length) return null;
  const isLeft = result.handedness[0][0].categoryName === "Left";
  try {
    return classifier.predict(normalizeLandmarks(result.landmarks[0], aspectRatio, isLeft));
  } catch {
    return null;
  }
}

// Chỉ chốt chữ khi nó được giữ ổn định đủ lâu với độ tin cậy cao.
// Mỗi lần giữ chỉ chốt một chữ; muốn gõ chữ lặp (LL) thì hạ tay rồi giơ lại.
function updateHold(pred, now) {
  const label = pred && pred.confidence >= MIN_CONFIDENCE ? pred.label : null;
  if (label !== hold.label) {
    hold.label = label;
    hold.since = now;
    hold.committed = false;
  }
  const progress = label ? Math.min((now - hold.since) / HOLD_MS, 1) : 0;
  if (progress >= 1 && !hold.committed) {
    setText(text + label);
    hold.committed = true;
    $("chip").classList.add("pop");
    setTimeout(() => $("chip").classList.remove("pop"), 250);
  }
  setRing(progress);
}

function loop() {
  if (!stream) return;
  if (video.currentTime !== lastVideoTime && video.videoWidth) {
    lastVideoTime = video.currentTime;
    const now = performance.now();
    const result = landmarker.detectForVideo(video, now);
    drawHand(result, video.videoWidth, video.videoHeight);
    const pred = classify(result, video.videoWidth / video.videoHeight);
    showPrediction(pred);
    updateHold(pred, now);
  }
  requestAnimationFrame(loop);
}

async function startCamera() {
  let newStream;
  try {
    newStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode },
      audio: false,
    });
  } catch (err) {
    console.warn(err);
    setStatus("cameraError", true);
    return;
  }
  stopStream();
  stream = newStream;
  await landmarker.setOptions({ runningMode: "VIDEO" });
  uploaded.hidden = true;
  video.hidden = false;
  video.srcObject = stream;
  await video.play();
  stage.classList.remove("contain");
  stage.classList.toggle("mirror", facingMode === "user");
  $("empty").hidden = true;
  $("chip").hidden = false;
  $("cameraBtn").classList.add("on");
  $("flipBtn").disabled = false;
  setStatus(null);
  renderLanguage();
  lastVideoTime = -1;
  requestAnimationFrame(loop);
}

function stopStream() {
  if (stream) stream.getTracks().forEach((track) => track.stop());
  stream = null;
}

function stopCamera() {
  stopStream();
  video.srcObject = null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  showPrediction(null);
  updateHold(null, performance.now());
  $("empty").hidden = false;
  $("chip").hidden = true;
  $("cameraBtn").classList.remove("on");
  $("flipBtn").disabled = true;
  renderLanguage();
}

async function detectImage(file) {
  stopCamera();
  if (uploaded.src) URL.revokeObjectURL(uploaded.src);
  uploaded.src = URL.createObjectURL(file);
  await uploaded.decode();
  uploaded.hidden = false;
  video.hidden = true;
  $("empty").hidden = true;
  $("chip").hidden = false;
  stage.classList.remove("mirror");
  stage.classList.add("contain");
  await landmarker.setOptions({ runningMode: "IMAGE" });
  const result = landmarker.detect(uploaded);
  drawHand(result, uploaded.naturalWidth, uploaded.naturalHeight);
  const pred = classify(result, uploaded.naturalWidth / uploaded.naturalHeight);
  showPrediction(pred);
  setRing(0);
  setStatus(pred ? null : "noHand", !pred);
  if (pred) setText(text + pred.label);
}

async function init() {
  fillSelects();
  renderLanguage();
  try {
    const [fileset, clf] = await Promise.all([
      FilesetResolver.forVisionTasks(WASM_URL),
      SignClassifier.load(SIGN_MODEL_URL),
    ]);
    classifier = clf;
    landmarker = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "GPU" },
      runningMode: "VIDEO",
      numHands: 1,
    });
  } catch (err) {
    console.error(err);
    setStatus("modelError", true);
    return;
  }
  $("cameraBtn").disabled = false;
  setStatus(null);
}

// ---------- Sự kiện ----------
$("cameraBtn").addEventListener("click", () => (stream ? stopCamera() : startCamera()));
$("flipBtn").addEventListener("click", () => {
  facingMode = facingMode === "user" ? "environment" : "user";
  startCamera();
});
$("fileInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file && landmarker) detectImage(file);
  e.target.value = "";
});
$("spaceBtn").addEventListener("click", () => setText(text + " "));
$("backBtn").addEventListener("click", () => setText(text.slice(0, -1)));
$("clearBtn").addEventListener("click", () => setText(""));
$("speakBtn").addEventListener("click", speak);
$("copyBtn").addEventListener("click", copy);
$("srcLang").addEventListener("click", () => {
  srcLang = SOURCE_LANGUAGES[(SOURCE_LANGUAGES.indexOf(srcLang) + 1) % SOURCE_LANGUAGES.length];
  prefs.set("src", srcLang);
  $("srcLang").textContent = srcLang.toUpperCase();
  scheduleTranslation();
});
$("dstLang").addEventListener("change", (e) => {
  dstLang = e.target.value;
  prefs.set("dst", dstLang);
  scheduleTranslation();
});
$("uiLang").addEventListener("change", (e) => {
  uiLang = setLanguage(e.target.value);
  prefs.set("ui", uiLang);
  renderLanguage();
});
document.addEventListener("keydown", (e) => {
  if (e.target.closest("input, select, textarea") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === " ") setText(text + " ");
  else if (e.key === "Backspace") setText(text.slice(0, -1));
  else return;
  e.preventDefault();
});

init();
