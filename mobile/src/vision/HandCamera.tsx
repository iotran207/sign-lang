// Camera nhận diện bàn tay: WebView chạy MediaPipe, React Native nhận 21 điểm rồi chuẩn hoá thành 63 đặc trưng.
import { useCameraPermissions, useMicrophonePermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { ClapDetector } from "../lib/clap";
import { normalizeLandmarks } from "../lib/features";
import { t } from "../lib/i18n";
import { FONT, dark as colors, radius } from "../theme";
import { TRACKER_HTML } from "./trackerHtml";

export type Facing = "user" | "environment";

export type FrameInfo = { detectMs: number };

type Props = {
  active: boolean;
  facing: Facing;
  // Gọi mỗi khung hình: đặc trưng 63 số, hoặc null nếu không thấy tay
  onFeatures: (features: Float64Array | null, info: FrameInfo) => void;
  // Có truyền thì bật micro để nghe "vỗ tay 2 lần" (âm thanh không được ghi lại hay gửi đi)
  onClap?: () => void;
  compact?: boolean; // khung nhỏ: chỉ hiện biểu tượng chờ, chữ nhỏ
  style?: StyleProp<ViewStyle>;
};

type TrackerMessage =
  | { type: "ready" }
  | { type: "camera"; facing: Facing }
  | { type: "error"; message: string }
  | { type: "frame"; ms: number; aspect: number; left: boolean; lm: number[][] | null }
  | { type: "audio"; blockMs: number; blocks: [number, number][] }
  | { type: "micError"; message: string };

export function HandCamera({ active, facing, onFeatures, onClap, compact, style }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // shortcut: react-native-webview 14.0.1 mặc định P = undefined làm props thành never; bỏ <object> khi thư viện sửa kiểu.
  const webview = useRef<WebView<object>>(null);
  const onFeaturesRef = useRef(onFeatures);
  onFeaturesRef.current = onFeatures;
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

  // Gửi trạng thái bật/tắt và camera trước/sau xuống WebView
  useEffect(() => {
    if (!ready) return;
    webview.current?.injectJavaScript(
      `window.handspeak && (window.handspeak.setFacing(${JSON.stringify(facing)}), window.handspeak.setActive(${active})); true;`,
    );
    if (!active) onFeaturesRef.current(null, { detectMs: 0 });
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
      onFeaturesRef.current(features, { detectMs: msg.ms });
    }
  }

  if (permission && !permission.granted) {
    return (
      <View style={[styles.box, style]}>
        {!compact && <Text style={styles.note}>{t("cameraPermission")}</Text>}
        <Pressable style={compact ? styles.compactButton : styles.button} onPress={requestPermission} accessibilityRole="button">
          <Text style={[styles.buttonText, compact && styles.compactText]}>{t("grantPermission")}</Text>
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
      {(!ready || error) && (
        <View style={styles.overlay} pointerEvents="none">
          {error ? (
            <Text style={[styles.note, { color: colors.danger }, compact && styles.compactText]}>
              {t(error.startsWith("camera") ? "cameraError" : "modelError")}
            </Text>
          ) : (
            <>
              <ActivityIndicator color={colors.accent} />
              {!compact && <Text style={styles.note}>{t("loading")}</Text>}
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#0b2a30", overflow: "hidden", justifyContent: "center", alignItems: "center" },
  webview: { ...StyleSheet.absoluteFill, backgroundColor: "#000" },
  overlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 10, padding: 10, backgroundColor: "#0b2a30" },
  note: { color: colors.text, textAlign: "center", fontSize: 16, fontFamily: FONT.semibold, paddingHorizontal: 20 },
  button: { marginTop: 14, backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: 20, paddingVertical: 10 },
  buttonText: { color: colors.accentText, fontSize: 16, fontFamily: FONT.bold },
  compactButton: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", padding: 8, backgroundColor: colors.accent },
  compactText: { fontSize: 13, textAlign: "center", paddingHorizontal: 0 },
});
