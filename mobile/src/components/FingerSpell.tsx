// Đánh vần một câu bằng ảnh chụp bàn tay ASL, chạy lần lượt từng chữ. Chữ gốc luôn hiện kèm bên dưới.
import { useEffect, useMemo, useState } from "react";
import { Image, Text, View } from "react-native";
import { toLetters } from "../lib/fingerspell";
import { t } from "../lib/i18n";
import { SIGN_PHOTOS } from "../lib/signPhotos";
import { radius, themed } from "../theme";
import { Button } from "./ui";

const LETTER_MS = 900;
const SPACE_MS = 450;

export function FingerSpell({ text }: { text: string }) {
  const styles = useStyles();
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
  const photo = SIGN_PHOTOS[letter];
  return (
    <View style={styles.box}>
      <View style={styles.stage}>
        {photo && <Image source={photo} style={styles.photo} accessibilityLabel={letter} />}
        <Text style={photo ? styles.badge : styles.big}>{letter}</Text>
      </View>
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

const useStyles = themed((c) => ({
  box: { alignItems: "center", gap: 12 },
  stage: { width: 220, height: 220, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.fill, alignItems: "center", justifyContent: "center" },
  photo: { position: "absolute", width: 220, height: 220 },
  badge: { position: "absolute", left: 16, bottom: 10, color: "#0b2a30", fontSize: 34, fontWeight: "700" },
  big: { color: c.text, fontSize: 110, fontWeight: "700" },
  letters: { color: c.muted, fontSize: 18, letterSpacing: 2, textAlign: "center" },
  current: { color: c.text, fontWeight: "700", fontSize: 18 },
}));
