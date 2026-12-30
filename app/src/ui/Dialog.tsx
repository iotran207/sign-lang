// Hộp thoại dùng <dialog> của trình duyệt: tự giữ focus bên trong, Esc để đóng, trình đọc màn hình hiểu sẵn.
import { useEffect, useRef, type ReactNode } from "react";
import { t } from "../lib/i18n";
import { Icon } from "./Icon";

export function Dialog({ title, onClose, children, side }: { title: string; onClose: () => void; children: ReactNode; side?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={side ? "dialog side" : "dialog"}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault(); // để React gỡ hộp thoại, tránh hai nơi cùng đóng
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="dialog-body">
        <header>
          <h2>{title}</h2>
          <button className="round" aria-label={t("done")} onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
