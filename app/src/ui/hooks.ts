import { liveQuery } from "dexie";
import { useEffect, useState, useSyncExternalStore } from "react";

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (l) => {
      const m = matchMedia(query);
      m.addEventListener("change", l);
      return () => m.removeEventListener("change", l);
    },
    () => matchMedia(query).matches,
  );
}

export const useWide = () => useMedia("(min-width: 900px)");
export const useDark = () => useMedia("(prefers-color-scheme: dark)");

// Đọc dữ liệu trên máy và tự cập nhật khi dữ liệu đổi. query phải là hàm cố định (khai báo ngoài component).
export function useLive<T>(query: () => Promise<T>, initial: T): T {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: (err) => console.warn("Không đọc được dữ liệu:", err) });
    return () => sub.unsubscribe();
  }, [query]);
  return value;
}
