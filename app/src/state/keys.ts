// Key của OpenAI và ElevenLabs: người dùng điền trong Cài đặt (chỉ lưu trên máy), nếu trống thì dùng key nhúng lúc build
// (file app/.env.local, không commit). Để riêng khỏi Settings vì Settings được gửi cho AI.
import { kvGet, kvSet } from "../db";

export type Keys = { openai: string; elevenLabs: string; voice: string };

export const keys = (): Keys => ({
  openai: kvGet("key.openai") || (import.meta.env.VITE_OPENAI_API_KEY ?? ""),
  elevenLabs: kvGet("key.elevenLabs") || (import.meta.env.VITE_ELEVENLABS_API_KEY ?? ""),
  voice: kvGet("key.voice") || (import.meta.env.VITE_ELEVENLABS_VOICE_ID ?? ""),
});

export const savedKey = (name: keyof Keys) => kvGet(`key.${name}`) ?? "";
export const saveKey = (name: keyof Keys, value: string) => kvSet(`key.${name}`, value.trim() || null);
