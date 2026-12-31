// Biểu tượng Material Symbols (Apache 2.0), chỉ đóng gói đúng những hình đang dùng.
import add from "@material-symbols/svg-400/rounded/add.svg?raw";
import arrowBack from "@material-symbols/svg-400/rounded/arrow_back.svg?raw";
import arrowUp from "@material-symbols/svg-400/rounded/arrow_upward.svg?raw";
import backspace from "@material-symbols/svg-400/rounded/backspace-fill.svg?raw";
import camera from "@material-symbols/svg-400/rounded/cameraswitch-fill.svg?raw";
import duo from "@material-symbols/svg-400/rounded/picture_in_picture_alt-fill.svg?raw";
import nearby from "@material-symbols/svg-400/rounded/sensors-fill.svg?raw";
import settings from "@material-symbols/svg-400/rounded/settings-fill.svg?raw";
import auto from "@material-symbols/svg-400/rounded/record_voice_over-fill.svg?raw";
import check from "@material-symbols/svg-400/rounded/check.svg?raw";
import chevron from "@material-symbols/svg-400/rounded/chevron_right.svg?raw";
import close from "@material-symbols/svg-400/rounded/close.svg?raw";
import trash from "@material-symbols/svg-400/rounded/delete-fill.svg?raw";
import chat from "@material-symbols/svg-400/rounded/forum-fill.svg?raw";
import share from "@material-symbols/svg-400/rounded/ios_share.svg?raw";
import menu from "@material-symbols/svg-400/rounded/menu.svg?raw";
import retry from "@material-symbols/svg-400/rounded/refresh.svg?raw";
import sign from "@material-symbols/svg-400/rounded/sign_language-fill.svg?raw";
import note from "@material-symbols/svg-400/rounded/sticky_note_2-fill.svg?raw";
import tune from "@material-symbols/svg-400/rounded/tune.svg?raw";
import speak from "@material-symbols/svg-400/rounded/volume_up-fill.svg?raw";

const ICONS = { add, arrowBack, arrowUp, backspace, camera, check, chevron, close, trash, chat, share, menu, retry, sign, note, tune, speak, duo, nearby, settings, auto };
export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return <span className="icon" aria-hidden style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: ICONS[name] }} />;
}
