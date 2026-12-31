// Menu của màn chính: mọi thứ không phải việc chính (ký → viết câu → đọc) đều nằm ở đây, để camera không bị nút che.
import { t } from "../lib/i18n";
import { Dialog } from "../ui/Dialog";
import { Icon, type IconName } from "../ui/Icon";

export type Tool = { icon: IconName; label: string; state?: string; on?: boolean; onPress: () => void };

export function Tools({ tools, onClose }: { tools: Tool[]; onClose: () => void }) {
  return (
    <Dialog title={t("menu")} onClose={onClose}>
      <div className="tools">
        {tools.map((tool) => (
          <button key={tool.label} className="tool" aria-pressed={tool.on} onClick={tool.onPress}>
            <Icon name={tool.icon} />
            <b>{tool.label}</b>
            {tool.state && <small>{tool.state}</small>}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
