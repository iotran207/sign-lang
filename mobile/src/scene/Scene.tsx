// Cảnh nền màn chính (xem sceneHtml.ts): ảnh biển, linh vật và mặt kính của các nút, tất cả trong một WebView.
// Trong lúc tải, hoặc khi máy không vẽ được 3D, hiện ảnh tĩnh; khi đó các nút tự tô nền đặc (xem onReady).
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { AccessibilityInfo, Image, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";
import { SCENE_HTML } from "./sceneHtml";
import { PHOTO } from "./photo";

export type Mood = "idle" | "listening" | "thinking" | "speaking" | "happy";
export type Rect = { x: number; y: number; w: number; h: number };
// Một mặt kính: r = bán kính bo, tint = [đỏ, lục, lam, độ đậm] từ 0 tới 1
export type Pane = Rect & { id: string; r: number; tint: number[] };
export type SceneView = {
  mood: Mood;
  photo: Rect;
  lift: number; // cả cảnh trượt lên khi bàn phím mở
  night: number; // 1 = nền tối
  pet: { x: number; y: number; size: number; shown: boolean; turn: number }; // turn: quay mặt sang bên (radian)
  glass: Pane[];
};
export type SceneHandle = { press: (id: string, on: boolean, x?: number, y?: number) => void };

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}

export function Scene({ view, onReady, ref }: { view: SceneView; onReady: (ready: boolean) => void; ref?: Ref<SceneHandle> }) {
  const reduced = useReducedMotion();
  const webview = useRef<WebView<object>>(null);
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const state = JSON.stringify({ ...view, reduced });

  const change = useCallback(
    (value: boolean) => {
      setReady(value);
      onReady(value);
    },
    [onReady],
  );
  useEffect(() => {
    if (loaded) webview.current?.injectJavaScript(`window.scene.set(${state}); true;`);
  }, [loaded, state]);
  useImperativeHandle(ref, () => ({
    press: (id, on, x = 0, y = 0) => {
      if (loaded) webview.current?.injectJavaScript(`window.scene.press(${JSON.stringify(id)}, ${on}, ${x}, ${y}); true;`);
    },
  }), [loaded]);

  const { photo, pet, lift } = view;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<object>
        ref={webview}
        source={{ html: SCENE_HTML, baseUrl: "https://localhost/" }}
        originWhitelist={["*"]}
        onMessage={(e) => {
          const { type, message } = JSON.parse(e.nativeEvent.data);
          if (type === "loaded") setLoaded(true);
          else {
            if (type === "error") console.warn("Cảnh 3D lỗi, dùng ảnh tĩnh:", message);
            change(type === "ready");
          }
        }}
        onContentProcessDidTerminate={() => change(false)}
        onRenderProcessGone={() => change(false)}
        style={StyleSheet.absoluteFill}
        containerStyle={StyleSheet.absoluteFill}
        scrollEnabled={false}
        overScrollMode="never"
        androidLayerType="hardware"
      />
      {!ready && (
        <View style={StyleSheet.absoluteFill}>
          <Image source={{ uri: PHOTO }} style={{ position: "absolute", left: photo.x, top: photo.y - lift, width: photo.w, height: photo.h }} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(4,18,26,${0.7 * view.night})` }]} />
          {pet.shown && <Image source={require("../../assets/mascot.png")} style={{ position: "absolute", left: pet.x, top: pet.y, width: pet.size, height: pet.size }} />}
        </View>
      )}
    </View>
  );
}
