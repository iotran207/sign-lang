// Đánh vần một câu bằng hình bàn tay ASL, chạy lần lượt từng chữ. Chữ gốc luôn hiện kèm bên dưới.
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Line, Polygon } from "react-native-svg";
import { letterPose, toLetters } from "../lib/fingerspell";
import { t } from "../lib/i18n";
import { colors, radius } from "../theme";
import { Button } from "./ui";

const LETTER_MS = 900;
const SPACE_MS = 450;
const SIZE = 200;
const PALM = [0, 1, 5, 9, 13, 17];
const FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];

function Hand({ pose }: { pose: number[] }) {
  const { points, order } = useMemo(() => {
    const xs = pose.filter((_, i) => i % 3 === 0);
    const ys = pose.filter((_, i) => i % 3 === 1);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = (SIZE - 44) / Math.max(maxX - minX, maxY - minY);
    const place = (v: number, lo: number, hi: number) => SIZE / 2 + (v - (lo + hi) / 2) * scale;
    // z nhỏ hơn = gần camera hơn → vẽ sau để đè lên trên
    const depth = (f: number[]) => f.reduce((s, i) => s + pose[i * 3 + 2], 0);
    return {
      points: xs.map((x, i) => [place(x, minX, maxX), place(ys[i], minY, maxY)] as const),
      order: [...FINGERS].sort((a, b) => depth(b) - depth(a)),
    };
  }, [pose]);

  return (
    <Svg width={SIZE} height={SIZE}>
      <Polygon points={PALM.map((i) => points[i].join(",")).join(" ")} fill={colors.accent} stroke={colors.accent} strokeWidth={18} strokeLinejoin="round" />
      {order.map((f) => (
        <G key={f[0]}>
          {[{ w: 21, c: colors.surface }, { w: 16, c: colors.accent }].map(({ w, c }) =>
            f.slice(1).map((p, i) => (
              <Line key={`${w}-${p}`} x1={points[f[i]][0]} y1={points[f[i]][1]} x2={points[p][0]} y2={points[p][1]} stroke={c} strokeWidth={w} strokeLinecap="round" />
            )),
          )}
          <Circle cx={points[f[3]][0]} cy={points[f[3]][1]} r={4} fill="#fff3b0" />
        </G>
      ))}
    </Svg>
  );
}

export function FingerSpell({ text }: { text: string }) {
  const letters = useMemo(() => toLetters(text), [text]);
  const [index, setIndex] = useState(0);

  useEffect(() => setIndex(0), [letters]);
  useEffect(() => {
    if (index >= letters.length - 1) return;
    const timer = setTimeout(() => setIndex((i) => i + 1), letters[index] === " " ? SPACE_MS : LETTER_MS);
    return () => clearTimeout(timer);
  }, [index, letters]);

  // Chữ không phải Latin (Nhật, Thái…) thì không đánh vần được, chỉ hiện chữ.
  if (!letters.length) return null;
  const letter = letters[Math.min(index, letters.length - 1)];
  const pose = letterPose(letter);
  return (
    <View style={styles.box}>
      <View style={styles.stage}>{pose ? <Hand pose={pose} /> : <Text style={styles.big}>{letter}</Text>}</View>
      <Text style={styles.letters}>
        {letters.map((l, i) => (
          <Text key={i} style={i === index && styles.current}>
            {l}
          </Text>
        ))}
      </Text>
      <Button compact kind="secondary" icon="retry" label={t("replaySigns")} onPress={() => setIndex(0)} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: 10 },
  stage: { width: SIZE, height: SIZE, borderRadius: radius.lg, backgroundColor: colors.surface2, alignItems: "center", justifyContent: "center" },
  big: { color: colors.accent, fontSize: 96, fontWeight: "700" },
  letters: { color: colors.muted, fontSize: 18, letterSpacing: 2, textAlign: "center" },
  current: { color: colors.accent, fontWeight: "800" },
});
