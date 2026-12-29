// Camera nhận diện: WebView chạy MediaPipe, React Native nhận các điểm khung xương.
// Mặc định là một bàn tay (21 điểm → 63 đặc trưng). Có onBodyFrame thì chuyển sang khung xương thân trên + hai tay.
import { useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { assignHands, type BodyFrame, type Point } from "../lib/bodyFeatures";
import { ClapDetector } from "../lib/clap";
import { normalizeLandmarks } from "../lib/features";
import { t } from "../lib/i18n";
import { colors, radius } from "../theme";
import { TRACKER_HTML } from "./trackerHtml";

export type Facing = "user" | "environment";

export type FrameInfo = { detectMs: number };

type Props = {
  active: boolean;
  facing: Facing;
  // Gọi mỗi khung hình: đặc trưng 63 số, hoặc null nếu không thấy tay
  onFeatures?: (features: Float64Array | null, info: FrameInfo) => void;
  // Chế độ động tác: gọi mỗi khung hình với thân + hai tay, hoặc null nếu không thấy người. t: thời điểm (ms).
  onBodyFrame?: (frame: BodyFrame | null, t: number, aspect: number) => void;
  // Có truyền thì bật micro để nghe "vỗ tay 2 lần" (âm thanh không được ghi lại hay gửi đi)
  onClap?: () => void;
  style?: StyleProp<ViewStyle>;
};

type TrackerMessage =
  | { type: "ready" }
  | { type: "camera"; facing: Facing }
  | { type: "error"; message: string }
  | { type: "frame"; ms: number; aspect: number; left: boolean; lm: number[][] | null }
  | { type: "bodyReady" }
  | { type: "body"; t: number; aspect: number; body: Point[] | null; hands: Point[][] }
  | { type: "audio"; blockMs: number; blocks: [number, number][] }
  | { type: "micError"; message: string };

export function HandCamera({ active, facing, onFeatures, onBodyFrame, onClap, style }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // shortcut: react-native-webview 14.0.1 mặc định P = undefined làm props thành never; bỏ <object> khi thư viện sửa kiểu.
  const webview = useRef<WebView<object>>(null);
  const onFeaturesRef = useRef(onFeatures);
  onFeaturesRef.current = onFeatures;
  const onBodyFrameRef = useRef(onBodyFrame);
  onBodyFrameRef.current = onBodyFrame;
  const wantsBody = !!onBodyFrame;
  const [bodyReady, setBodyReady] = useState(false);
  const onClapRef = useRef(onClap);
  onClapRef.current = onClap;
  const clap = useRef({ detector: new ClapDetector(), t: 0 });
  const wantsClap = !!onClap;
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const micGranted = !!micPermission?.granted;

  useEffect(() => {
    if (wantsClap && micPermission && !micPermission.granted && micPermission.canAskAgain) requestMicPermission();
  }, [wantsClap, micPermission, requestMicPermission]);

  useEffect(() => {
    if (!ready) return;
    webview.current?.injectJavaScript(`window.handspeak && window.handspeak.setClap(${wantsClap && micGranted}); true;`);
  }, [ready, wantsClap, micGranted]);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [permission, requestPermission]);

  useEffect(() => {
    if (!ready) return;
    webview.current?.injectJavaScript(`window.handspeak && window.handspeak.setBody(${wantsBody}); true;`);
  }, [ready, wantsBody]);

  // Gửi trạng thái bật/tắt và camera trước/sau xuống WebView
  useEffect(() => {
    if (!ready) return;
    webview.current?.injectJavaScript(
      `window.handspeak && (window.handspeak.setFacing(${JSON.stringify(facing)}), window.handspeak.setActive(${active})); true;`,
    );
    if (!active) onFeaturesRef.current?.(null, { detectMs: 0 });
  }, [ready, active, facing]);

  function onMessage(e: WebViewMessageEvent) {
    let msg: TrackerMessage;
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === "ready") {
      setReady(true);
      setError(null);
    } else if (msg.type === "bodyReady") {
      setBodyReady(true);
    } else if (msg.type === "body") {
      const { t: at, aspect, body, hands } = msg;
      onBodyFrameRef.current?.(body && { t: at, body, hands: assignHands(body, hands, aspect) }, at, aspect);
    } else if (msg.type === "camera") {
      setError(null);
    } else if (msg.type === "error") {
      console.warn("HandCamera:", msg.message);
      setError(msg.message);
    } else if (msg.type === "micError") {
      console.warn("HandCamera micro:", msg.message);
    } else if (msg.type === "audio") {
      const c = clap.current;
      for (const [peak, rms] of msg.blocks) {
        c.t += msg.blockMs;
        if (c.detector.update({ peak, rms }, c.t)) onClapRef.current?.();
      }
    } else if (msg.type === "frame") {
      let features: Float64Array | null = null;
      if (msg.lm) {
        try {
          features = normalizeLandmarks(
            msg.lm.map(([x, y, z]) => ({ x, y, z })),
            msg.aspect,
            msg.left,
          );
        } catch {
          features = null;
        }
      }
      onFeaturesRef.current?.(features, { detectMs: msg.ms });
    }
  }

  if (permission && !permission.granted) {
    return (
      <View style={[styles.box, style]}>
        <Text style={styles.note}>{t("cameraPermission")}</Text>
        <Pressable style={styles.button} onPress={requestPermission}>
          <Text style={styles.buttonText}>{t("grantPermission")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.box, style]}>
      {permission?.granted && (
        <WebView<object>
          ref={webview}
          source={{ html: TRACKER_HTML, baseUrl: "https://localhost/" }}
          originWhitelist={["*"]}
          onMessage={onMessage}
          javaScriptEnabled
          mediaPlaybackRequiresUserAction={false}
          allowsInlineMediaPlayback
          mediaCapturePermissionGrantType="grant"
          cacheEnabled
          style={styles.webview}
          containerStyle={styles.webview}
          scrollEnabled={false}
          overScrollMode="never"
          androidLayerType="hardware"
        />
      )}
      {(!ready || error || (wantsBody && !bodyReady)) && (
        <View style={styles.overlay} pointerEvents="none">
          {error ? (
            <Text style={[styles.note, { color: colors.danger }]}>
              {t(error.startsWith("camera") ? "cameraError" : "modelError")}
            </Text>
          ) : (
            <>
              <ActivityIndicator color={colors.accent} />
              <Text style={styles.note}>{t("loading")}</Text>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#000", overflow: "hidden", justifyContent: "center", alignItems: "center" },
  webview: { ...StyleSheet.absoluteFill, backgroundColor: "#000" },
  overlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 10, padding: 24 },
  note: { color: colors.muted, textAlign: "center", fontSize: 15 },
  button: { marginTop: 14, backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: 20, paddingVertical: 10 },
  buttonText: { color: colors.accentText, fontWeight: "700" },
});
