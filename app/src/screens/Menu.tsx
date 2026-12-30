// Menu góc trái: cài đặt, ngữ cảnh, key, dữ liệu.
import { useState } from "react";
import { TOGGLES, confirmClear } from "../ai/useChat";
import { MAX_CONTEXT } from "../ai/settingsChat";
import { STRINGS, UI_LANGUAGES, t } from "../lib/i18n";
import { TARGET_LANGUAGES } from "../lib/translate";
import { saveKey, savedKey, type Keys } from "../state/keys";
import { useSettings } from "../state/settings";
import { Dialog } from "../ui/Dialog";

const KEYS: [keyof Keys, string][] = [
  ["deepseek", "keyDeepseek"],
  ["elevenLabs", "keyElevenLabs"],
  ["voice", "keyVoice"],
];

export function Menu({ onClose }: { onClose: () => void }) {
  const { settings, update, refreshKeys } = useSettings();
  const [context, setContext] = useState(settings.context);
  const saveContext = (value: string) => {
    setContext(value);
    update({ context: value.trim().replace(/\s+/g, " ").slice(0, MAX_CONTEXT) });
  };
  return (
    <Dialog title={t("settingsTitle")} onClose={onClose} side>
      <div className="list">
        {TOGGLES.map(([key, label]) => (
          <label key={key} className="item">
            <span className="grow">{t(label)}</span>
            <input type="checkbox" role="switch" className="switch" checked={settings[key]} onChange={(e) => update({ [key]: e.target.checked })} />
          </label>
        ))}
      </div>

      <h3>{t("context")}</h3>
      <p className="muted">{t("contextHint")}</p>
      <input value={context} maxLength={MAX_CONTEXT} placeholder={t("contextPlaceholder")} aria-label={t("context")} onChange={(e) => setContext(e.target.value)} onBlur={() => saveContext(context)} />
      <div className="chips">
        {t("contextPresets")
          .split("|")
          .map((p) => (
            <button key={p} className="chip" aria-pressed={context === p} onClick={() => saveContext(context === p ? "" : p)}>
              {p}
            </button>
          ))}
      </div>

      <div className="list">
        <label className="item">
          <span className="grow">{t("aiLanguage")}</span>
          <select value={settings.aiLang} onChange={(e) => update({ aiLang: e.target.value })}>
            {TARGET_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <label className="item">
          <span className="grow">{t("uiLanguage")}</span>
          <select value={settings.uiLang} onChange={(e) => update({ uiLang: e.target.value })}>
            {UI_LANGUAGES.map((code) => (
              <option key={code} value={code}>
                {STRINGS[code].name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <h3>{t("keysTitle")}</h3>
      <p className="muted">{t("keysHint")}</p>
      {KEYS.map(([name, label]) => (
        <label key={name} className="field">
          {t(label)}
          <input
            type={name === "voice" ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            defaultValue={savedKey(name)}
            onChange={(e) => {
              saveKey(name, e.target.value);
              refreshKeys();
            }}
          />
        </label>
      ))}

      <div className="list">
        <button className="item danger" onClick={() => confirmClear("clearHistory")}>
          {t("clearHistory")}
        </button>
        <button className="item danger" onClick={() => confirmClear("clearMemories")}>
          {t("clearMemories")}
        </button>
      </div>
      <p className="muted small">{t("privacyNote")}</p>
      <p className="muted small">{t("mascotCredit")}</p>
    </Dialog>
  );
}
