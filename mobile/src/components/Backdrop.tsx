// Nền ánh sáng nhiều màu trôi chậm phía sau nội dung, để mặt kính có gì mà khúc xạ. Đặt làm phần tử đầu tiên của màn hình.
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { useScheme, useTheme } from "../theme";
import { useReducedMotion } from "./Mascot";

// [màu nền sáng, màu nền tối, tâm x, tâm y (tỉ lệ màn hình), bán kính (tỉ lệ chiều rộng), trôi x, trôi y, giây]
const GLOWS = [
  ["#6db4ff", "#0b57d8", 0.05, 0.08, 0.95, 60, 50, 13],
  ["#ff9fba", "#b52a63", 1.0, 0.34, 0.85, -70, 60, 17],
  ["#b9a4ff", "#5636cf", 0.15, 0.78, 0.95, 70, -60, 15],
  ["#8fe3d6", "#0c7d86", 0.95, 1.0, 0.75, -50, -50, 19],
] as const;

export function Backdrop() {
  const c = useTheme();
  const darkMode = useScheme() === "dark";
  const { width, height } = useWindowDimensions();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, overflow: "hidden" }]} pointerEvents="none">
      {GLOWS.map(([light, dark, x, y, r, dx, dy, seconds], i) => (
        <Glow key={i} id={`glow${i}`} color={darkMode ? dark : light} opacity={darkMode ? 0.5 : 0.6} size={r * width * 2} left={(x - r) * width} top={y * height - r * width} dx={dx} dy={dy} ms={seconds * 1000} />
      ))}
    </View>
  );
}

function Glow({ id, color, opacity, size, left, top, dx, dy, ms }: { id: string; color: string; opacity: number; size: number; left: number; top: number; dx: number; dy: number; ms: number }) {
  const reduced = useReducedMotion();
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return;
    const go = (toValue: number) => Animated.timing(drift, { toValue, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([go(1), go(0)]));
    loop.start();
    return () => loop.stop();
  }, [drift, ms, reduced]);
  const move = (d: number) => drift.interpolate({ inputRange: [0, 1], outputRange: [0, d] });
  return (
    <Animated.View style={{ position: "absolute", left, top, transform: [{ translateX: move(dx) }, { translateY: move(dy) }] }}>
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={opacity} />
            <Stop offset="0.5" stopColor={color} stopOpacity={opacity * 0.42} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={size} height={size} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}
