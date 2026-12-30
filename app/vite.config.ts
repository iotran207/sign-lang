import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const KEYS = ["VITE_DEEPSEEK_API_KEY", "VITE_ELEVENLABS_API_KEY", "VITE_ELEVENLABS_VOICE_ID"];

export default defineConfig(({ command, mode }) => ({
  base: "./", // chạy được cả trong Electron, Capacitor và khi đặt web ở thư mục con
  plugins: [react()],
  worker: { format: "es" },
  build: { target: "es2022", chunkSizeWarningLimit: 2000 },
  // Bản web ai cũng tải được nên không bao giờ nhúng key; chỉ `--mode app` (Android, Windows) mới nhúng.
  define: command === "build" && mode !== "app" ? Object.fromEntries(KEYS.map((k) => [`import.meta.env.${k}`, '""'])) : {},
  test: { setupFiles: "tests/setup.ts", env: { VITE_ELEVENLABS_API_KEY: "k", VITE_ELEVENLABS_VOICE_ID: "v" } },
}));
