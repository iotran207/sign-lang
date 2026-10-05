import {
  DrawingUtils,
  FilesetResolver,
  HandLandmarker,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/vision_bundle.mjs";
import { normalizeLandmarks } from "./features.js";
import { SignClassifier } from "./classifier.js";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm";
const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const SIGN_MODEL_URL = "model/model.json";

const MIN_CONFIDENCE = 0.8; // dưới ngưỡng này không chốt chữ
const HOLD_MS = 600; // giữ cùng một chữ bao lâu thì chốt

const $ = (id) => document.getElementById(id);
const video = $("video");
const uploaded = $("uploaded");
const canvas = $("overlay");
const ctx = canvas.getContext("2d");
const drawing = new DrawingUtils(ctx);

let landmarker;
let classifier;
let stream = null;
let lastVideoTime = -1;
let text = "";
const hold = { label: null, since: 0, committed: false };

function setStatus(message, isError = false) {
  $("status").textContent = message;
  $("status").classList.toggle("error", isError);
}

function setText(value) {
  text = value;
  $("text").textContent = text;
}

// Nhận diện chữ từ kết quả MediaPipe; trả về null nếu không thấy tay.
function classify(result, aspectRatio) {
  if (!result.landmarks.length) return null;
  const isLeft = result.handedness[0][0].categoryName === "Left";
  try {
    return classifier.predict(normalizeLandmarks(result.landmarks[0], aspectRatio, isLeft));
  } catch {
    return null;
  }
}

function drawHand(result, width, height) {
  canvas.width = width;
  canvas.height = height;
  ctx.clearRect(0, 0, width, height);
  for (const lms of result.landmarks) {
    drawing.drawConnectors(lms, HandLandmarker.HAND_CONNECTIONS, { color: "#4f8cff", lineWidth: 4 });
    drawing.drawLandmarks(lms, { color: "#ffffff", fillColor: "#16a34a", lineWidth: 1, radius: 4 });
  }
}

function showPrediction(pred) {
  $("letter").textContent = pred ? pred.label : "–";
  $("confText").textContent = pred ? `${Math.round(pred.confidence * 100)}%` : "–";
  $("confBar").style.width = pred ? `${pred.confidence * 100}%` : "0";
  $("top3").innerHTML = "";
  if (!pred) return;
  pred.probs
    .map((p, i) => [classifier.labels[i], p])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .forEach(([label, p]) => {
      const li = document.createElement("li");
      li.textContent = `${label} — ${(p * 100).toFixed(1)}%`;
      $("top3").append(li);
    });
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
    $("letter").classList.add("committed");
    setTimeout(() => $("letter").classList.remove("committed"), 300);
  }
  $("holdBar").style.width = `${progress * 100}%`;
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
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: "user" },
      audio: false,
    });
  } catch (err) {
    stream = null;
    setStatus(`Không mở được camera: ${err.message}`, true);
    return;
  }
  await landmarker.setOptions({ runningMode: "VIDEO" });
  uploaded.hidden = true;
  video.hidden = false;
  video.srcObject = stream;
  await video.play();
  $("videoWrap").classList.add("mirror");
  $("placeholder").hidden = true;
  $("cameraBtn").textContent = "Tắt camera";
  setStatus("Đang nhận diện…");
  lastVideoTime = -1;
  requestAnimationFrame(loop);
}

function stopCamera() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  showPrediction(null);
  updateHold(null, performance.now());
  $("placeholder").hidden = false;
  $("cameraBtn").textContent = "Bật camera";
  setStatus("Đã tắt camera");
}

async function detectImage(file) {
  stopCamera();
  uploaded.src = URL.createObjectURL(file);
  await uploaded.decode();
  uploaded.hidden = false;
  video.hidden = true;
  $("placeholder").hidden = true;
  $("videoWrap").classList.remove("mirror");
  await landmarker.setOptions({ runningMode: "IMAGE" });
  const result = landmarker.detect(uploaded);
  drawHand(result, uploaded.naturalWidth, uploaded.naturalHeight);
  const pred = classify(result, uploaded.naturalWidth / uploaded.naturalHeight);
  showPrediction(pred);
  setStatus(pred ? `Ảnh: ${pred.label}` : "Không thấy bàn tay trong ảnh");
}

function speak() {
  if (!text.trim() || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

async function init() {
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
    setStatus(`Lỗi tải model: ${err.message}`, true);
    console.error(err);
    return;
  }
  $("cameraBtn").disabled = false;
  setStatus(`Sẵn sàng — ${classifier.labels.length} ký hiệu`);
}

$("cameraBtn").addEventListener("click", () => (stream ? stopCamera() : startCamera()));
$("fileInput").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (file && landmarker) detectImage(file);
  e.target.value = "";
});
$("spaceBtn").addEventListener("click", () => setText(text + " "));
$("backBtn").addEventListener("click", () => setText(text.slice(0, -1)));
$("clearBtn").addEventListener("click", () => setText(""));
$("speakBtn").addEventListener("click", speak);
document.addEventListener("keydown", (e) => {
  if (e.target.closest("input, textarea") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === " ") setText(text + " ");
  else if (e.key === "Backspace") setText(text.slice(0, -1));
  else return;
  e.preventDefault();
});

init();
