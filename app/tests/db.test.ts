import { expect, test } from "vitest";
import { addMemories, addMessage, addSamples, addSign, allSamples, deleteSign, listMemories, listMessages, listSigns, sampleCounts, updateMemory } from "../src/db";

test("xoá ký hiệu thì xoá luôn mẫu của nó, giữ mẫu ký hiệu khác", async () => {
  await addSign("CA_PHE", "cà phê");
  await addSamples("CA_PHE", [[1], [2]]);
  await addSamples("A", [[3]]);
  expect(await sampleCounts()).toEqual({ CA_PHE: 2, A: 1 });
  await deleteSign("CA_PHE");
  expect(await listSigns()).toEqual([]);
  expect(await allSamples()).toEqual([{ label: "A", features: [3] }]);
});

test("lấy đúng những tin mới nhất, theo thứ tự cũ → mới", async () => {
  for (const text of ["một", "hai", "ba"]) await addMessage("me", text, null);
  expect((await listMessages(2)).map((m) => m.text)).toEqual(["hai", "ba"]);
});

test("ghi chú mới mặc định là hỏi trước, chặn được từng cái", async () => {
  const [a, b] = await addMemories(["dị ứng sữa", "thích trà"].map((text) => ({ text, category: "health", eventDate: null, tags: [] })));
  await updateMemory(a.id, { consent: "never" });
  const saved = Object.fromEntries((await listMemories()).map((m) => [m.id, m.consent]));
  expect(saved).toEqual({ [a.id]: "never", [b.id]: "ask" });
});
