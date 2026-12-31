import { expect, test } from "vitest";
import { askSettings, cleanChanges } from "../src/ai/settingsChat";
import type { Settings } from "../src/state/settings";

const settings: Settings = { uiLang: "vi", aiLang: "vi", autoMemory: true, askMemory: false, clapToComplete: true, interpreter: false, context: "" };

const reply = (body: unknown) => async () => ({
  ok: true,
  status: 200,
  json: async () => ({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(body) }] }] }),
  text: async () => "",
});

test("chỉ nhận khoá và giá trị hợp lệ, bỏ mục không đổi", () => {
  expect(
    cleanChanges({ aiLang: "en", uiLang: "xx", clapToComplete: false, autoMemory: true, askMemory: "true", apiKey: "x", context: "  quán   cà phê " }, settings),
  ).toEqual({ aiLang: "en", clapToComplete: false, context: "quán cà phê" });
  expect(cleanChanges(null, settings)).toEqual({});
  expect(cleanChanges({ context: "a".repeat(500) }, settings).context).toHaveLength(120);
});

test("bật phiên dịch bằng chat", async () => {
  const out = await askSettings({ apiKey: "k", fetchFn: reply({ changes: { interpreter: true }, action: null, reply: "Dạ được!" }) }, settings, [], "phiên dịch giúp mình");
  expect(out).toEqual({ reply: "Dạ được!", changes: { interpreter: true }, action: null });
});

test("xoá dữ liệu chỉ là đề nghị, hành động lạ bị bỏ", async () => {
  const ask = (action: unknown) => askSettings({ apiKey: "k", fetchFn: reply({ changes: {}, action, reply: "" }) }, settings, [], "xoá");
  expect((await ask("clearMemories")).action).toBe("clearMemories");
  expect((await ask("dropDatabase")).action).toBeNull();
});
