// Linh vật HandSpeak 3D (xem mascotHtml.ts). Trong lúc tải, hoặc khi máy không vẽ được 3D, hiện ảnh tĩnh của chính nó.
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Image, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { MASCOT_HTML } from "./mascotHtml";

export type Mood = "idle" | "listening" | "thinking" | "speaking" | "happy";

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}

// fps: để 30 ở màn Camera, nhường GPU cho phần nhận diện tay.
export function Mascot({ mood, size, fps = 60 }: { mood: Mood; size: number; fps?: number }) {
  const reduced = useReducedMotion();
  const webview = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready) webview.current?.injectJavaScript(`window.mascot.set(${JSON.stringify(mood)}, ${reduced}, ${fps}); true;`);
  }, [ready, mood, reduced, fps]);

  return (
    <View style={{ width: size, height: size }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<object>
        ref={webview}
        source={{ html: MASCOT_HTML, baseUrl: "https://localhost/" }}
        originWhitelist={["*"]}
        onMessage={(e) => setReady(JSON.parse(e.nativeEvent.data).type === "ready")}
        onContentProcessDidTerminate={() => setReady(false)}
        onRenderProcessGone={() => setReady(false)}
        cacheEnabled
        style={[styles.webview, !ready && styles.loading]}
        containerStyle={styles.webview}
        scrollEnabled={false}
        overScrollMode="never"
        androidLayerType="hardware"
      />
      {!ready && <Image source={require("../../assets/mascot.png")} style={[StyleSheet.absoluteFill, { width: size, height: size }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  webview: { flex: 1, backgroundColor: "transparent" },
  loading: { opacity: 0 },
});
