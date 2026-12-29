// Trang HTML chạy trong WebView: mở camera, chạy MediaPipe Hand Landmarker (WASM, ngay trên máy),
// vẽ khung xương và gửi các điểm về React Native. Không gửi hình ảnh đi đâu cả.
// Hai chế độ: "chữ cái" (một bàn tay) và "động tác" (khung xương thân trên + hai bàn tay, tải thêm Pose Landmarker).
// Expo Go không cho thêm module native nên đây là cách chạy MediaPipe trong Expo Go.
// Thư viện và model tải từ CDN lần đầu, sau đó WebView cache lại.

import { BODY_POINTS } from "../lib/bodyFeatures";

export const MEDIAPIPE_VERSION = "1.1.0";
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}`;
const HAND_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

export const TRACKER_HTML = `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
  html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
  video, canvas { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .mirror { transform: scaleX(-1); }
</style>
</head><body>
<video id="v" playsinline muted autoplay></video>
<canvas id="c"></canvas>
<script type="module">
  const post = (msg) => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  window.onerror = (m) => post({ type: "error", message: String(m) });
  const video = document.getElementById("v");
  const canvas = document.getElementById("c");
  const ctx = canvas.getContext("2d");
  const BODY_POINTS = ${JSON.stringify(BODY_POINTS)};
  const BODY_LINES = [[1, 2], [1, 3], [3, 5], [2, 4], [4, 6]]; // vai–vai, vai–khuỷu–cổ tay hai bên
  let vision, fileset, pose = null, bodyMode = false;
  let landmarker, drawing, HandLandmarker, stream = null, facing = "user", active = false, lastTime = -1;

  async function loadModel() {
    vision = await import("${CDN}/vision_bundle.mjs");
    HandLandmarker = vision.HandLandmarker;
    fileset = await vision.FilesetResolver.forVisionTasks("${CDN}/wasm");
    const make = (delegate) => HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: "${HAND_MODEL_URL}", delegate },
      runningMode: "VIDEO",
      numHands: bodyMode ? 2 : 1,
    });
    try { landmarker = await make("GPU"); } catch (e) { landmarker = await make("CPU"); }
    drawing = new vision.DrawingUtils(ctx);
  }

  async function setBody(on) {
    bodyMode = on;
    if (!landmarker) return; // loadModel xong sẽ gọi lại
    await landmarker.setOptions({ numHands: on ? 2 : 1 });
    if (!on || pose) return;
    const make = (delegate) => vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: "${POSE_MODEL_URL}", delegate },
      runningMode: "VIDEO",
      numPoses: 1,
    });
    try { pose = await make("GPU"); } catch (e) { pose = await make("CPU"); }
    post({ type: "bodyReady" });
  }

  const xy = (p) => [+p.x.toFixed(5), +p.y.toFixed(5)];

  function drawBody(pts, w, h, scale) {
    ctx.strokeStyle = "rgba(100,210,255,0.9)";
    ctx.fillStyle = "#64d2ff";
    ctx.lineWidth = 4 * scale;
    for (const [a, b] of BODY_LINES) {
      ctx.beginPath();
      ctx.moveTo(pts[a].x * w, pts[a].y * h);
      ctx.lineTo(pts[b].x * w, pts[b].y * h);
      ctx.stroke();
    }
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, 5 * scale, 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  async function startCamera() {
    stopCamera();
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: facing },
        audio: false,
      });
    } catch (e) {
      post({ type: "error", message: "camera: " + (e && e.message || e) });
      return;
    }
    video.srcObject = stream;
    await video.play().catch(() => {});
    const mirror = facing === "user";
    video.classList.toggle("mirror", mirror);
    canvas.classList.toggle("mirror", mirror);
    lastTime = -1;
    post({ type: "camera", facing });
    requestAnimationFrame(loop);
  }

  function stopCamera() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function loop() {
    if (!stream || !active) return;
    if (video.currentTime !== lastTime && video.videoWidth) {
      lastTime = video.currentTime;
      const t0 = performance.now();
      const result = landmarker.detectForVideo(video, t0);
      const found = bodyMode && pose ? pose.detectForVideo(video, t0).landmarks[0] : null;
      const ms = performance.now() - t0;
      const w = video.videoWidth, h = video.videoHeight;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      const scale = Math.max(w, h) / 640;
      const body = found && BODY_POINTS.map((i) => found[i]);
      if (body) drawBody(body, w, h, scale);
      for (const lms of result.landmarks) {
        drawing.drawConnectors(lms, HandLandmarker.HAND_CONNECTIONS, { color: "rgba(255,255,255,0.85)", lineWidth: 2.5 * scale });
        drawing.drawLandmarks(lms, { color: "#ffd60a", fillColor: "#ffd60a", lineWidth: 0, radius: 3.5 * scale });
      }
      if (bodyMode) {
        if (pose) post({ type: "body", t: Math.round(t0), aspect: w / h, body: body && body.map(xy), hands: result.landmarks.map((l) => l.map(xy)) });
        requestAnimationFrame(loop);
        return;
      }
      const lms = result.landmarks[0];
      post({
        type: "frame",
        ms: Math.round(ms),
        aspect: w / h,
        left: !!(lms && result.handedness[0][0].categoryName === "Left"),
        lm: lms ? lms.map((p) => [+p.x.toFixed(5), +p.y.toFixed(5), +p.z.toFixed(5)]) : null,
      });
    }
    requestAnimationFrame(loop);
  }

  // Micro cho cử chỉ "vỗ tay 2 lần": chỉ tính độ lớn (đỉnh, RMS) từng khối ~20 ms rồi gửi về,
  // không ghi âm, không gửi âm thanh đi đâu. Việc nhận tiếng vỗ tay nằm ở src/lib/clap.ts.
  let audioCtx = null, audioStream = null, clapOn = false;
  async function startAudio() {
    stopAudio();
    try {
      audioStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      });
    } catch (e) {
      post({ type: "micError", message: String(e && e.message || e) });
      return;
    }
    audioCtx = new AudioContext();
    audioCtx.resume().catch(() => {});
    const source = audioCtx.createMediaStreamSource(audioStream);
    const node = audioCtx.createScriptProcessor(1024, 1, 1);
    const blockMs = (1024 / audioCtx.sampleRate) * 1000;
    let blocks = [];
    node.onaudioprocess = (ev) => {
      const d = ev.inputBuffer.getChannelData(0);
      let peak = 0, sum = 0;
      for (let i = 0; i < d.length; i++) {
        const v = d[i] < 0 ? -d[i] : d[i];
        if (v > peak) peak = v;
        sum += d[i] * d[i];
      }
      blocks.push([+peak.toFixed(4), +Math.sqrt(sum / d.length).toFixed(5)]);
      if (blocks.length >= 4) {
        post({ type: "audio", blockMs, blocks });
        blocks = [];
      }
    };
    source.connect(node);
    node.connect(audioCtx.destination); // Chrome chỉ chạy onaudioprocess khi nút được nối ra (đầu ra là im lặng)
  }

  function stopAudio() {
    if (audioStream) audioStream.getTracks().forEach((t) => t.stop());
    if (audioCtx) audioCtx.close().catch(() => {});
    audioStream = null;
    audioCtx = null;
  }

  // React Native điều khiển qua injectJavaScript
  window.handspeak = {
    setActive(on) {
      active = !!on;
      if (active && landmarker) startCamera(); else stopCamera();
      if (active && clapOn) { if (!audioCtx) startAudio(); } else stopAudio();
    },
    setBody(on) {
      setBody(!!on).catch((e) => post({ type: "error", message: "model: " + (e && e.message || e) }));
    },
    setClap(on) {
      clapOn = !!on;
      if (active && clapOn) { if (!audioCtx) startAudio(); } else stopAudio();
    },
    setFacing(f) {
      facing = f;
      if (active && landmarker) startCamera();
    },
  };

  loadModel()
    .then(() => (bodyMode ? setBody(true) : undefined))
    .then(() => post({ type: "ready" }))
    .catch((e) => post({ type: "error", message: "model: " + (e && e.message || e) }));
</script>
</body></html>`;
