// Model đang dùng để nhận diện: model gốc A–Z đi kèm app, hoặc model cá nhân người dùng tự train trong Studio.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import baseModelJson from "../assets/model.json";
import { getModel, kvGet, kvSet } from "../db";
import { SignClassifier, type ModelJson } from "../lib/classifier";

export const BASE_MODEL = baseModelJson as ModelJson;
const baseClassifier = new SignClassifier(BASE_MODEL);

type Ctx = {
  classifier: SignClassifier;
  activeId: number | null; // null = model gốc
  setActive: (id: number | null) => Promise<void>;
};

const ModelContext = createContext<Ctx | null>(null);

export function ModelProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ classifier: SignClassifier; activeId: number | null }>({
    classifier: baseClassifier,
    activeId: null,
  });

  const setActive = useCallback(async (id: number | null) => {
    const model = id === null ? null : await getModel(id);
    try {
      setState({ classifier: model ? new SignClassifier(model) : baseClassifier, activeId: model ? id : null });
      kvSet("activeModel", model ? String(id) : null);
    } catch (err) {
      console.warn("Model cá nhân lỗi, quay về model gốc", err);
      setState({ classifier: baseClassifier, activeId: null });
      kvSet("activeModel", null);
    }
  }, []);

  useEffect(() => {
    const saved = kvGet("activeModel");
    if (saved) setActive(Number(saved));
  }, [setActive]);

  const value = useMemo(() => ({ ...state, setActive }), [state, setActive]);
  return <ModelContext.Provider value={value}>{children}</ModelContext.Provider>;
}

export function useModel() {
  const ctx = useContext(ModelContext);
  if (!ctx) throw new Error("useModel phải nằm trong ModelProvider");
  return ctx;
}
