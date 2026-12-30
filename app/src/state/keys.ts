// Key của DeepSeek và ElevenLabs: người dùng điền trong Cài đặt (chỉ lưu trên máy), nếu trống thì dùng key nhúng lúc build
// (file app/.env.local, không commit). Để riêng khỏi Settings vì Settings được gửi cho AI.
import { kvGet, kvSet } from "../db";

export type Keys = { deepseek: string; elevenLabs: string; voice: string };

export const keys = (): Keys => ({
  deepseek: kvGet("key.deepseek") || (import.meta.env.VITE_DEEPSEEK_API_KEY ?? ""),
  elevenLabs: kvGet("key.elevenLabs") || (import.meta.env.VITE_ELEVENLABS_API_KEY ?? ""),
  voice: kvGet("key.voice") || (import.meta.env.VITE_ELEVENLABS_VOICE_ID ?? ""),
});

export const savedKey = (name: keyof Keys) => kvGet(`key.${name}`) ?? "";
export const saveKey = (name: keyof Keys, value: string) => kvSet(`key.${name}`, value.trim() || null);
