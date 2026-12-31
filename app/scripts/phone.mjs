// Mở app trên điện thoại chung Wi-Fi: build, chạy qua https (điện thoại chỉ cho dùng camera khi có https) rồi in mã QR.
// Chứng chỉ tự tạo nên điện thoại sẽ cảnh báo một lần. Bản build này không kèm key: dán key trong Cài đặt của app.
import { networkInterfaces } from "node:os";
import basicSsl from "@vitejs/plugin-basic-ssl";
import QRCode from "qrcode";
import { build, preview } from "vite";

const PORT = 5174;
const outDir = "dist-phone";

// Bỏ card mạng ảo (WSL, VirtualBox, VPN…), ưu tiên địa chỉ kiểu mạng gia đình
const VIRTUAL = /vEthernet|WSL|VirtualBox|VMware|Hyper-V|docker|vboxnet|br-|tailscale|zerotier/i;
const score = (ip) => (ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : 2);
const addresses = Object.entries(networkInterfaces())
  .flatMap(([name, list]) => (VIRTUAL.test(name) ? [] : list.filter((a) => a.family === "IPv4" && !a.internal).map((a) => a.address)))
  .sort((a, b) => score(a) - score(b));

if (!addresses.length) {
  console.error("Máy tính chưa vào mạng nào. Hãy nối Wi-Fi (cùng Wi-Fi với điện thoại) rồi chạy lại.");
  process.exit(1);
}

console.log("Đang chuẩn bị app…");
await build({ logLevel: "warn", build: { outDir, emptyOutDir: true } });
const server = await preview({ logLevel: "warn", plugins: [basicSsl()], build: { outDir }, preview: { host: true, port: PORT } });

const { port } = server.httpServer.address(); // cổng 5174 đang bận thì Vite tự chọn cổng kế tiếp
const url = `https://${addresses[0]}:${port}/`;
console.log(await QRCode.toString(url, { type: "terminal", small: true }));
console.log(`Quét mã trên bằng camera điện thoại, hoặc gõ vào trình duyệt:\n\n  ${url}\n`);
if (addresses.length > 1) console.log(`Không vào được thì thử: ${addresses.slice(1).map((a) => `https://${a}:${port}/`).join("  ")}\n`);
console.log("Điện thoại phải chung Wi-Fi với máy tính này. Trang báo “không an toàn” thì bấm Nâng cao (iPhone: Hiện chi tiết) → vẫn truy cập.");
console.log("Dừng: bấm Ctrl+C.");
