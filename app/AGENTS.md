# HandSpeak app

App web React + Vite + TypeScript, dùng chung cho web, Android (Capacitor) và Windows (Electron, chưa làm). Đọc `../HANDOFF.md` trước khi bắt đầu.

## Lệnh

```bash
npm run dev         # chạy thử
npm run typecheck   # bắt buộc trước khi báo xong
npm test            # bắt buộc trước khi báo xong
npm run build       # bản web, không nhúng key
```

## Quy ước

- Không có router: chuyển màn bằng state. Màn ở `src/screens/`, mảnh dùng chung ở `src/ui/`.
- Màu là biến CSS trong `src/style.css`, có bản tối. San hô chỉ cho nút chính và tiến độ, đỏ chỉ cho xoá và lỗi.
- Mặt kính: gắn `data-glass="soft|card|main"` và một `id` cho phần tử, `ui/Scene.tsx` tự đo và vẽ. Đổi màu kính phải qua `tests/contrast.test.ts`.
- Chuỗi giao diện nằm trong `src/lib/appStrings.ts`, đủ cả `vi` và `en`.
- `Settings` được gửi cho AI khi nhắn với linh vật: không để key hay dữ liệu nhạy cảm vào đó (key ở `src/state/keys.ts`).
- `src/lib/features.ts` phải khớp `training/features.py` (test parity). Không đổi phiên bản MediaPipe 1.1.0 nếu chưa đo lại độ chính xác.
- Không tự vẽ hình minh hoạ: dùng ảnh thật và ghi nguồn trong README.
- Không commit `.env.local`.
