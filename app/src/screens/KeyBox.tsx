// Ô nhập khoá: dán gì vào cũng được (một khoá, hai khoá, cả tin nhắn), app tự nhận ra khoá nào của dịch vụ nào.
import { useState } from "react";
import { t } from "../lib/i18n";
import { VOICES, findKeys, keys, saveKey, savedKey } from "../state/keys";
import { useSettings } from "../state/settings";
import { Icon } from "../ui/Icon";

const SERVICES = [
  ["openai", "keyOpenai"],
  ["elevenLabs", "keyElevenLabs"],
] as const;

export function KeyBox() {
  const { refreshKeys } = useSettings();
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [current, setCurrent] = useState(keys);
  const [custom, setCustom] = useState(() => !VOICES.some((v) => v.id === keys().voice));
  const reload = () => {
    refreshKeys();
    setCurrent(keys());
  };

  function read(text: string) {
    const found = findKeys(text);
    if (found.openai) saveKey("openai", found.openai);
    if (found.elevenLabs) saveKey("elevenLabs", found.elevenLabs);
    const ok = !!(found.openai || found.elevenLabs);
    setValue(ok ? "" : text);
    setNote(ok ? t("keysSaved") : text.trim().length > 15 ? t("keysUnknown") : "");
    reload();
  }

  return (
    <>
      <p className="muted">{t("keysHint")}</p>
      <input type="password" value={value} autoComplete="off" spellCheck={false} placeholder={t("keysPaste")} aria-label={t("keysPaste")} onChange={(e) => read(e.target.value)} />
      {note && (
        <p className="small" role="status">
          {note}
        </p>
      )}
      <div className="list">
        {SERVICES.map(([name, label]) => (
          <div key={name} className="item">
            <span className="grow">
              {t(label)}
              <small>{t(current[name] ? "keyReady" : "keyMissing")}</small>
            </span>
            {savedKey(name) && (
              <button
                className="round"
                aria-label={`${t("keyRemove")}: ${t(label)}`}
                onClick={() => {
                  saveKey(name, "");
                  setNote("");
                  reload();
                }}
              >
                <Icon name="trash" size={20} />
              </button>
            )}
          </div>
        ))}
        <label className="item">
          <span className="grow">{t("keyVoice")}</span>
          <select
            value={custom ? "" : current.voice}
            onChange={(e) => {
              setCustom(!e.target.value);
              if (e.target.value) saveKey("voice", e.target.value);
              reload();
            }}
          >
            {VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                {t(v.label)}
              </option>
            ))}
            <option value="">{t("voiceOther")}</option>
          </select>
        </label>
      </div>
      {custom && (
        <input
          defaultValue={savedKey("voice")}
          autoComplete="off"
          spellCheck={false}
          placeholder={t("voiceId")}
          aria-label={t("voiceId")}
          onChange={(e) => {
            saveKey("voice", e.target.value);
            reload();
          }}
        />
      )}
    </>
  );
}
