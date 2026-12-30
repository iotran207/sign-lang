// Hỏi người dùng có cho AI dùng ghi chú cũ không, hiện TRƯỚC khi gửi bất cứ thông tin nào.
import type { AssistantPhase } from "../ai/useAssistant";
import { t } from "../lib/i18n";
import { Dialog } from "../ui/Dialog";

type Props = { phase: AssistantPhase; onToggle: (id: number) => void; onNever: (id: number) => void; onConfirm: (use: boolean) => void; onClose: () => void };

export function Consent({ phase, onToggle, onNever, onConfirm, onClose }: Props) {
  if (phase.kind !== "consent") return null;
  return (
    <Dialog title={t("consentTitle")} onClose={onClose}>
      <p className="muted">{t("consentBody")}</p>
      <ul className="list">
        {phase.candidates.map((m) => (
          <li key={m.id}>
            <label className="item">
              <input type="checkbox" checked={phase.selected.has(m.id)} onChange={() => onToggle(m.id)} />
              <span className="grow">
                {m.text}
                <small>
                  {t(`cat_${m.category}`)}
                  {m.eventDate && `, ${m.eventDate}`}
                </small>
              </span>
            </label>
            <button className="link danger" onClick={() => onNever(m.id)}>
              {t("neverUse")}
            </button>
          </li>
        ))}
      </ul>
      <div className="actions">
        <button className="button" onClick={() => onConfirm(false)}>
          {t("dontUse")}
        </button>
        <button className="button primary" disabled={!phase.selected.size} onClick={() => onConfirm(true)}>
          {t("useSelected")}
        </button>
      </div>
    </Dialog>
  );
}
