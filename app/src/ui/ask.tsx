// Hỏi người dùng từ bất cứ đâu và chờ câu trả lời: const chọn = await ask({...}). <AskHost /> đặt một lần ở App.
import { useSyncExternalStore } from "react";
import { t } from "../lib/i18n";
import { Dialog } from "./Dialog";

type Choice = { value: string; label: string; danger?: boolean };
type Question = { title: string; body?: string; choices: Choice[]; answer: (value: string | null) => void };

let current: Question | null = null;
const listeners = new Set<() => void>();
const show = (q: Question | null) => {
  current = q;
  listeners.forEach((l) => l());
};

// null = đóng mà không chọn
export function ask(q: Omit<Question, "answer">): Promise<string | null> {
  current?.answer(null);
  return new Promise((resolve) => show({ ...q, answer: (v) => (show(null), resolve(v)) }));
}

export const confirm = async (title: string, body?: string) => (await ask({ title, body, choices: [{ value: "ok", label: t("ok"), danger: true }] })) === "ok";
export const tell = (title: string, body?: string) => ask({ title, body, choices: [] });

export function AskHost() {
  const q = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
  );
  if (!q) return null;
  return (
    <Dialog title={q.title} onClose={() => q.answer(null)}>
      {q.body && <p className="muted">{q.body}</p>}
      <div className="actions">
        <button className="button" autoFocus onClick={() => q.answer(null)}>
          {t(q.choices.length ? "cancel" : "ok")}
        </button>
        {q.choices.map((c) => (
          <button key={c.value} className={c.danger ? "button danger" : "button primary"} onClick={() => q.answer(c.value)}>
            {c.label}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
