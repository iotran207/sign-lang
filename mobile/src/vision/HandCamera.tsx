// Camera nhận diện bàn tay: WebView chạy MediaPipe, React Native nhận 21 điểm rồi chuẩn hoá thành 63 đặc trưng.
import { useCameraPermissions } from "expo-camera";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { normalizeLandmarks } from "../lib/features";
import { t } from "../lib/i18n";
import { colors, radius } from "../theme";
import { TRACKER_HTML } from "./trackerHtml";

export type Facing = "user" | "environment";

type Props = {
  active: boolean;
  facing: Facing;
  // Gọi mỗi khung hình: đặc trưng 63 số, hoặc null nếu không thấy tay
  onFeatures: (features: Float64Array | null, info: { detectMs: number }) => void;
  style?: StyleProp<ViewStyle>;
};

type TrackerMessage =
  | { type: "ready" }
  | { type: "camera"; facing: Facing }
  | { type: "error"; message: string }
  | { type: "frame"; ms: number; aspect: number; left: boolean; lm: number[][] | null };

export function HandCamera({ active, facing, onFeatures, style }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const webview = useRef<WebView>(null);
  const onFeaturesRef = useRef(onFeatures);
  onFeaturesRef.current = onFeatures;

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [permission, requestPermission]);

  // Gửi trạng thái bật/tắt và camera trước/sau xuống WebView
  useEffect(() => {
    if (!ready) return;
    webview.current?.injectJavaScript(
      `window.signa && (window.signa.setFacing(${JSON.stringify(facing)}), window.signa.setActive(${active})); true;`,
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
        <WebView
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
