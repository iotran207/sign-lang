// Key của OpenAI và ElevenLabs: người dùng điền trong Cài đặt (chỉ lưu trên máy), nếu trống thì dùng key nhúng lúc build
// (file app/.env.local, không commit). Để riêng khỏi Settings vì Settings được gửi cho AI.
import { kvGet, kvSet } from "../db";

export type Keys = { openai: string; elevenLabs: string; voice: string };

// Giọng ElevenLabs có sẵn để chọn. Mã giọng không phải bí mật.
export const VOICES = [
  { id: "HHDwc0HT9ofFuD9X5svc", label: "voiceMale" }, // Nguyen Sang - Front Porch Talk
  { id: "s6W2NupNY6TykGJoDtWy", label: "voiceFemale" }, // Giang
];

// Tìm khoá trong một đoạn chữ bất kỳ
export const findKeys = (text: string) => ({
  openai: text.match(/\bsk-[A-Za-z0-9_-]{20,}/)?.[0],
  elevenLabs: text.match(/\bsk_[A-Za-z0-9]{20,}/)?.[0],
});

export const keys = (): Keys => ({
  openai: kvGet("key.openai") || (import.meta.env.VITE_OPENAI_API_KEY ?? ""),
  elevenLabs: kvGet("key.elevenLabs") || (import.meta.env.VITE_ELEVENLABS_API_KEY ?? ""),
  voice: kvGet("key.voice") || import.meta.env.VITE_ELEVENLABS_VOICE_ID || VOICES[0].id,
});

export const savedKey = (name: keyof Keys) => kvGet(`key.${name}`) ?? "";
export const saveKey = (name: keyof Keys, value: string) => kvSet(`key.${name}`, value.trim() || null);
