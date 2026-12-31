import { expect, test } from "vitest";
import { OPENAI_URL, buildSmoothMessages, extractMemories, parseJSON, smoothSentence } from "../src/ai/openai";
import type { Memory } from "../src/memory/retrieve";

function fakeFetch(content: string, status = 200) {
  const calls: { url: string; init: any }[] = [];
  const fn = async (url: string, init: any) => {
    calls.push({ url, init });
    return {
      ok: status === 200,
      status,
      json: async () => ({ output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: content }] }] }),
      text: async () => "error",
    };
  };
  return { fn, calls };
}

const accident: Memory = {
  id: 7,
  text: "Bị tai nạn xe máy",
  category: "health",
  eventDate: "2026-10-05",
  tags: ["tai nạn"],
  consent: "ask",
  createdAt: 0,
};

test("prompt chỉ chứa trí nhớ được phép, có ngày hôm nay và câu nháp", () => {
  const msgs = buildSmoothMessages({
    draft: "DAU XUONG",
    recent: [{ role: "me", text: "Hôm qua tôi bị ngã", createdAt: 0 }],
    memories: [accident],
    language: "Tiếng Việt",
    now: new Date(2026, 9, 7),
  });
  const user = msgs[1].content;
  expect(user).toContain("2026-10-07");
  expect(user).toContain('"DAU XUONG"');
  expect(user).toContain("[id 7] (xảy ra 2026-10-05) Bị tai nạn xe máy");
  expect(user).toContain("Người dùng: Hôm qua tôi bị ngã");
  const empty = buildSmoothMessages({ draft: "x", recent: [], memories: [], language: "Tiếng Việt" });
  expect(empty[1].content).not.toContain("Ghi chú về người dùng");
});

test("smoothSentence gửi đúng request và lọc id lạ", async () => {
  const { fn, calls } = fakeFetch('{"sentence":"Tôi bị đau xương, 2 ngày trước tôi bị tai nạn xe.","used_memory_ids":[7, 99]}');
  const out = await smoothSentence(
    { apiKey: "sk-test", fetchFn: fn },
    { draft: "dau xuong", recent: [], memories: [accident], language: "Tiếng Việt" },
  );
  expect(out).toEqual({ sentence: "Tôi bị đau xương, 2 ngày trước tôi bị tai nạn xe.", usedMemoryIds: [7] });
  expect(calls[0].url).toBe(OPENAI_URL);
  expect(calls[0].init.headers.Authorization).toBe("Bearer sk-test");
  const body = JSON.parse(calls[0].init.body);
  expect(body).toMatchObject({ model: "gpt-6.2-sol", service_tier: "ultrafast", store: false, text: { format: { type: "json_object" } } });
});

test("AI kết luận không cần ghi chú thì không gắn ghi chú đã dùng", async () => {
  const { fn } = fakeFetch('{"needs_memory":false,"used_memory_ids":[7],"sentence":"Xin chào."}');
  const out = await smoothSentence(
    { apiKey: "k", fetchFn: fn },
    { draft: "xin chao", recent: [], memories: [accident], language: "Tiếng Việt" },
  );
  expect(out).toEqual({ sentence: "Xin chào.", usedMemoryIds: [] });
});

test("thiếu key / key sai báo lỗi rõ ràng", async () => {
  const input = { draft: "a", recent: [], memories: [], language: "vi" };
  await expect(smoothSentence({ apiKey: "" }, input)).rejects.toThrow("missingKey");
  const { fn } = fakeFetch("", 401);
  await expect(smoothSentence({ apiKey: "x", fetchFn: fn }, input)).rejects.toThrow("badKey");
});

test("trích xuất trí nhớ chuẩn hoá dữ liệu model trả về", async () => {
  const { fn } = fakeFetch(
    '```json\n{"memories":[{"text":"Bị tai nạn xe máy","category":"health","event_date":"2026-10-05","tags":["tai nạn",""," xương "]},{"text":"","category":"x"},{"text":"Có con mèo","category":"pet","event_date":"hôm qua"}]}\n```',
  );
  const out = await extractMemories({ apiKey: "k", fetchFn: fn }, "2 ngày trước tôi bị tai nạn", "me");
  expect(out).toEqual([
    { text: "Bị tai nạn xe máy", category: "health", eventDate: "2026-10-05", tags: ["tai nạn", "xương"] },
    { text: "Có con mèo", category: "other", eventDate: null, tags: [] },
  ]);
});

// fetch giả: mỗi lần gọi trả lời sau delays[i] ms (lần thứ i), tôn trọng AbortSignal.
function slowFetch(delays: number[], status: number[] = []) {
  const calls: { aborted: boolean }[] = [];
  const fn = (_url: string, init: any) => {
    const i = calls.length;
    const call = { aborted: false };
    calls.push(call);
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => {
        const s = status[i] ?? 200;
        resolve({
          ok: s === 200,
          status: s,
          json: async () => ({ output: [{ type: "message", content: [{ type: "output_text", text: `{"sentence":"lần ${i}"}` }] }] }),
          text: async () => "error",
        });
      }, delays[i] ?? 0);
      init.signal?.addEventListener("abort", () => {
        call.aborted = true;
        clearTimeout(timer);
        reject(new Error("Fetch request has been canceled"));
      });
    });
  };
  return { fn, calls };
}

const input = { draft: "a", recent: [], memories: [], language: "vi" };

test("request đầu kẹt hàng đợi → bản dự phòng về trước, các bản khác bị huỷ", async () => {
  const { fn, calls } = slowFetch([500, 10, 10]);
  const out = await smoothSentence({ apiKey: "k", fetchFn: fn, hedgeDelaysMs: [20, 300] }, input);
  expect(out.sentence).toBe("lần 1");
  expect(calls.length).toBe(2);
  expect(calls[0].aborted).toBe(true);
});

test("request nhanh thì không gửi dự phòng", async () => {
  const { fn, calls } = slowFetch([5]);
  const out = await smoothSentence({ apiKey: "k", fetchFn: fn, hedgeDelaysMs: [50] }, input);
  expect(out.sentence).toBe("lần 0");
  await new Promise((r) => setTimeout(r, 80));
  expect(calls.length).toBe(1);
});

test("lỗi 5xx thì gửi ngay bản kế tiếp; key sai thì dừng luôn", async () => {
  const flaky = slowFetch([5, 5], [503, 200]);
  const out = await smoothSentence({ apiKey: "k", fetchFn: flaky.fn, hedgeDelaysMs: [5_000] }, input);
  expect(out.sentence).toBe("lần 1");
  const bad = slowFetch([5, 5], [401, 200]);
  await expect(smoothSentence({ apiKey: "k", fetchFn: bad.fn, hedgeDelaysMs: [5_000] }, input)).rejects.toThrow("badKey");
  expect(bad.calls.length).toBe(1);
});

test("không được dùng ultrafast thì tự chuyển sang fast; việc chạy nền dùng giá thường", async () => {
  const tiers: string[] = [];
  const fn = async (_url: string, init: any) => {
    const tier = JSON.parse(init.body).service_tier;
    tiers.push(tier);
    const ok = tier !== "ultrafast";
    return {
      ok,
      status: ok ? 200 : 400,
      json: async () => ({ output: [{ type: "message", content: [{ type: "output_text", text: '{"sentence":"được","memories":[]}' }] }] }),
      text: async () => "Invalid service_tier argument",
    };
  };
  expect((await smoothSentence({ apiKey: "k", fetchFn: fn }, input)).sentence).toBe("được");
  await extractMemories({ apiKey: "k", fetchFn: fn, background: true }, "a", "me");
  expect(tiers).toEqual(["ultrafast", "fast", "default"]);
});

test("quá thời gian báo timeout (kể cả khi fetch báo huỷ bằng lỗi lạ)", async () => {
  const { fn, calls } = slowFetch([1_000, 1_000]);
  await expect(smoothSentence({ apiKey: "k", fetchFn: fn, hedgeDelaysMs: [10], timeoutMs: 50 }, input)).rejects.toThrow("timeout");
  expect(calls.every((c) => c.aborted)).toBe(true);
});

test("từ nhận chưa chắc thì gửi đủ các khả năng cho AI chọn", () => {
  const input = { draft: "ma sát đau bụng", recent: [], memories: [], language: "Tiếng Việt" };
  const [system, user] = buildSmoothMessages({ ...input, guesses: [["ma sát", "xin lỗi"], ["đau bụng"]] });
  expect(user.content).toContain('"[ma sát | xin lỗi] đau bụng"');
  expect(system.content).toContain("chưa chắc");
  expect(buildSmoothMessages(input)[0].content).not.toContain("chưa chắc");
});

test("parseJSON bóc khối code", () => {
  expect(parseJSON<{ a: number }>('Kết quả:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
});

test("chế độ phiên dịch nói ở ngôi thứ ba, chế độ thường thì không", () => {
  const input = { draft: "CA PHE", recent: [], memories: [], language: "Tiếng Việt" };
  expect(buildSmoothMessages({ ...input, interpreter: true })[0].content).toContain("bạn này");
  expect(buildSmoothMessages(input)[0].content).not.toContain("bạn này");
});
