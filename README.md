# ✋ HandSpeak — ứng dụng điện thoại dịch ngôn ngữ ký hiệu tay

App Android/iOS (Expo, chạy bằng **Expo Go**) nhận diện ký hiệu tay bằng camera, có **Studio** để người dùng tự dạy ký hiệu riêng và **trợ thủ AI** (DeepSeek) viết lại câu cho mượt, dựa trên các ghi chú AI tự tóm tắt từ những gì người dùng đã nói.

Phần nhận diện và huấn luyện chạy **ngay trên điện thoại** (không có server riêng, hình ảnh không rời máy). Chỉ bước viết câu/tóm tắt ghi chú gọi DeepSeek API, và chỉ gửi chữ.

## Cách hoạt động

```
Camera → MediaPipe Hand Landmarker (WASM trong WebView) → 21 điểm (x, y, z)
       → chuẩn hoá 63 số (features.ts) → MLP (classifier.ts) → ký hiệu + độ tin cậy
       → giữ yên 0,45 giây → chốt chữ (hạ tay để cách từ) → "Hoàn thiện câu": AI viết thành câu → đọc to
```

Hai chế độ ở màn Camera:

- **Chữ cái**: hình một bàn tay đứng yên (sơ đồ trên).
- **Động tác**: cho ký hiệu cần cả thân người. Lấy khung xương vai–khuỷu–cổ tay + hai bàn tay, tự cắt từ lúc giơ tay đến lúc hạ tay, rồi nhận ra một trong **995 từ VSL có sẵn** (bản thử nghiệm) hoặc động tác bạn tự dạy trong Studio (3 lần làm mẫu là dùng được, không cần huấn luyện). Khi chưa chắc, app đưa 3 gợi ý để chạm chọn. Số liệu và hạn chế: `training/REPORT_VSL.md`; cách làm: `training/REPORT_BODY.md`.

```
Camera → Pose + Hand Landmarker → giơ tay … hạ tay = 1 đoạn → 1.440 số (bodyFeatures.ts)
       → model (motion.ts) → từ có sẵn + ký hiệu đã dạy → tự điền nếu rất chắc, không thì 3 gợi ý
```

- `mobile/src/vision/` — WebView chạy MediaPipe (Expo Go không cho thêm module native), gửi landmark về React Native.
- `mobile/src/lib/` — chuẩn hoá đặc trưng, MLP, theo dõi "giữ yên để chốt", dịch (MyMemory), **trainer** (huấn luyện MLP thuần TypeScript trên máy).
- `mobile/src/ai/` — DeepSeek: viết câu hoàn chỉnh, tóm tắt ghi chú; `useAssistant` gom cả luồng.
- `mobile/src/memory/retrieve.ts` — tìm ghi chú liên quan **trên máy** (bỏ dấu, so khớp từ khoá, ưu tiên ghi chú mới).
- `mobile/src/db.ts` — SQLite trên máy: mẫu huấn luyện, model cá nhân, lịch sử câu, ghi chú.

## Các màn hình

| Tab | Chức năng |
| --- | --- |
| **Camera** | Chỉ cần đánh vần vài từ khoá (hạ tay để cách từ, bấm nút xoá để xoá một ký tự, giữ nút xoá để xoá hết) rồi bấm **Hoàn thiện câu** hoặc vỗ tay 2 lần: AI tự dùng hội thoại gần đây và ghi chú cũ liên quan (vd "2 ngày trước bị tai nạn") để viết thành câu mượt, bằng ngôn ngữ chọn trong Cài đặt. Câu trả lời ghi rõ dựa trên ghi chú nào; chạm vào ghi chú để bỏ nó ra và viết lại. Ghi chú bị chặn không bao giờ được gửi; muốn được hỏi trước mỗi lần thì bật "Hỏi trước khi AI dùng ghi chú cũ" trong Cài đặt. Bấm "Đọc to" để đọc; AI tự tóm tắt điều đáng nhớ vào Ghi chú. |
| **Ghi chú** | Các thông tin AI đã tóm tắt, chia theo nhóm (sức khoẻ, sự kiện, người…). Chỉ để xem; nhấn giữ để chặn hoặc xoá. |
| **Studio** | 1) Tạo ký hiệu riêng (chữ, từ hoặc cả câu) và ghi mẫu bằng camera; thêm mẫu tay của bạn cho chữ A–Z. 2) Huấn luyện ngay trên máy, xem biểu đồ loss/độ chính xác. 3) Thử trực tiếp, chọn model đang dùng, xuất/nhập model. Mục **Động tác** (ở tab Dữ liệu): dựng điện thoại, bấm Bắt đầu, mỗi lần giơ tay → hạ tay là một mẫu. |
| **Cài đặt** | Ngôn ngữ giao diện, ngôn ngữ AI trả lời, bật/tắt tự ghi nhớ, xoá dữ liệu. |

## Chạy app

**Cách nhanh nhất (Windows):** bấm đúp `start-handspeak.cmd` ở thư mục gốc. Script tự cài Node.js (qua winget) nếu thiếu, hỏi DeepSeek API key (bỏ trống thì tắt AI), cài thư viện, rồi chạy Expo và in mã QR. Chọn `1` nếu điện thoại cùng Wi‑Fi, `2` (tunnel) nếu khác mạng. Mở **Expo Go** và quét mã là xong.

Chạy tay:

```bash
cd mobile
npm install
cp .env.example .env.local   # điền EXPO_PUBLIC_DEEPSEEK_API_KEY
npx expo start --lan
```

Mở **Expo Go** trên điện thoại (cùng mạng Wi‑Fi) và quét mã QR. Lần đầu cần mạng để tải MediaPipe (~10 MB), sau đó được cache.

> ⚠️ Key trong `.env.local` được nhúng vào app khi build: ai có file app đều có thể lấy ra. Hãy đặt giới hạn chi tiêu cho key; khi phát hành rộng nên đặt một proxy nhỏ giữ key.

## Model

- `mobile/src/assets/model.json` — model gốc A–Z (MLP, định dạng do `training/train.py` xuất).
- `mobile/src/assets/base_samples.json` — 60 mẫu landmark/chữ, dùng khi người dùng train model cá nhân trong Studio (`python training/make_base_samples.py --data <file.csv>...`).
- `mobile/src/assets/vsl_model.json` — model động tác (995 từ VSL + bộ mã hoá cho ký hiệu tự dạy), train bằng `training/train_vsl.py`. Dữ liệu: [Multi-VSL](https://github.com/Etdihatthoc/Multi-VSL_WACV_2025) (Dinh và cộng sự, WACV 2025), khung xương do [Tri1](https://huggingface.co/datasets/Tri1/Multi-VSL-front-skeleton) trích, tên từ từ [fossbk/AAGCN-VSL-Detection](https://github.com/fossbk/AAGCN-VSL-Detection).
  ⚠️ Các nguồn này **không có giấy phép rõ ràng**: cần xin phép tác giả trước khi phát hành rộng hoặc thu phí.
- Train lại model gốc bằng Python: xem `training/` (`extract_landmarks.py`, `train.py`, `make_base_samples.py`, `train_colab.ipynb`). Nguồn dữ liệu, giấy phép và độ chính xác của model hiện tại: `training/REPORT.md`.

## Kiểm tra

```bash
pytest -q training/tests        # đặc trưng Python
cd mobile && npm run typecheck && npm test   # TypeScript khớp Python, trainer, trí nhớ, DeepSeek, i18n
```
