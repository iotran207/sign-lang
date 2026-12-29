# ✋ HandSpeak — ứng dụng điện thoại dịch ngôn ngữ ký hiệu tay

App Android/iOS (Expo, chạy bằng **Expo Go**) nhận diện ký hiệu tay bằng camera, có **Studio** để người dùng tự dạy ký hiệu riêng và **trợ thủ AI** (DeepSeek) viết lại câu cho mượt, dựa trên các ghi chú AI tự tóm tắt từ những gì người dùng đã nói.

Phần nhận diện và huấn luyện chạy **ngay trên điện thoại** (không có server riêng, hình ảnh không rời máy). Chỉ bước viết câu/tóm tắt ghi chú gọi DeepSeek API, và chỉ gửi chữ.

## Cách hoạt động

```
Camera → MediaPipe Hand Landmarker (WASM trong WebView) → 21 điểm (x, y, z)
       → chuẩn hoá 63 số (features.ts) → MLP (classifier.ts) → ký hiệu + độ tin cậy
       → giữ yên 0,45 giây → chốt chữ (hạ tay để cách từ) → "Nói giúp mình": AI viết thành câu → đọc to
```

- `mobile/src/vision/` — WebView chạy MediaPipe (Expo Go không cho thêm module native), gửi landmark về React Native.
- `mobile/src/lib/` — chuẩn hoá đặc trưng, MLP, theo dõi "giữ yên để chốt", dịch (MyMemory), **trainer** (huấn luyện MLP thuần TypeScript trên máy).
- `mobile/src/ai/` — DeepSeek: viết câu hoàn chỉnh, tóm tắt ghi chú; `useAssistant` gom cả luồng.
- `mobile/src/memory/retrieve.ts` — tìm ghi chú liên quan **trên máy** (bỏ dấu, so khớp từ khoá, ưu tiên ghi chú mới).
- `mobile/src/db.ts` — SQLite trên máy: mẫu huấn luyện, model cá nhân, lịch sử câu, ghi chú.

## Các màn hình

| Màn | Chức năng |
| --- | --- |
| **Màn chính** | Camera lớn ở trên, câu nói trong thẻ kính, linh vật bên dưới. Đánh vần vài từ khoá (hạ tay để cách từ, bấm nút xoá để xoá một ký tự, giữ để xoá hết) rồi bấm **Nói giúp mình** hoặc vỗ tay 2 lần: AI dùng hội thoại gần đây và ghi chú cũ liên quan (vd "2 ngày trước bị tai nạn") để viết thành câu mượt. Câu trả lời ghi rõ dựa trên ghi chú nào; chạm vào ghi chú để bỏ nó ra và viết lại. Bấm **Đọc to** để đọc; AI tự tóm tắt điều đáng nhớ vào Ghi chú. |
| **Dạy ký hiệu** (nút bàn tay trên camera) | **Dạy:** tạo ký hiệu riêng (chữ, từ hoặc cả câu), ghi mẫu bằng camera, thêm mẫu tay của bạn cho chữ A–Z. **Học:** huấn luyện ngay trên máy, xem biểu đồ loss/độ chính xác. **Thử:** thử trực tiếp, chọn model đang dùng, xuất/nhập model. |
| **Nhắn cho trợ lý** (nút bàn phím) | Nhắn cho linh vật để đổi cài đặt (vd "phiên dịch giúp mình", "trả lời bằng tiếng Anh"). |
| **Cài đặt** (mở từ màn nhắn) | Mọi cài đặt trong một danh sách, dùng được khi mất mạng. "Ghi chú AI nhớ" là danh sách điều AI đã tóm tắt; chạm một ghi chú để chặn (không bao giờ gửi) hoặc xoá. Muốn được hỏi trước mỗi lần thì bật "Hỏi trước khi dùng ghi chú". Xoá dữ liệu luôn hỏi lại. |

**Phiên dịch tự động** (nút "Bật tự nói hộ" ở màn chính, vd khi mua cà phê): camera theo dõi liên tục; ra ký hiệu rồi hạ tay khoảng 2,5 giây, linh vật tự nói hộ ở ngôi thứ ba ("Dạ, bạn này muốn order…"). Câu hiện trước khoảng 1 giây để kịp bấm huỷ. Chế độ này không bao giờ gửi ghi chú riêng tư cho AI.

**Linh vật** là mô hình 3D ["Cute Axolotl"](https://sketchfab.com/3d-models/cute-axolotl-e4625a288edf41afab1054a0fa529b3a) của [Felix Yadomi](https://sketchfab.com/felixyadomi), giấy phép [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/), đã giảm lưới và thêm cử động. Phải giữ dòng ghi công này khi dùng lại. App vẽ nó bằng WebGL trong WebView (`mobile/src/scene/sceneHtml.ts`, `mascotModel.ts`), không cần mạng; máy không vẽ được 3D thì hiện ảnh tĩnh `mobile/assets/mascot.png`.

**Họ trả lời** (màn chính): người đối diện gõ hoặc nói qua micro của bàn phím; app hiện chữ lớn kèm ảnh chụp bàn tay đánh vần ASL. Chữ E, J, K, M, Z chưa có ảnh chắc chắn đúng nên chỉ hiện chữ.

**Giọng đọc:** ElevenLabs nếu có `EXPO_PUBLIC_ELEVENLABS_API_KEY` và `EXPO_PUBLIC_ELEVENLABS_VOICE_ID` trong `.env.local`; thiếu key, lỗi hoặc mạng chậm thì tự dùng giọng của máy.

**Giao diện:** màn chính vẽ ảnh nền, linh vật và mặt kính khúc xạ trong cùng một cảnh WebGL2 (`mobile/src/scene/`); công thức kính dựa trên [Liquid Glass UI](https://liquidglass.onemorethink.dev/docs) (giấy phép MIT, ghi trong `sceneHtml.ts`). Các màn khác dùng cùng ảnh nền làm nhoè (`components/Sea.tsx`). Sáng/tối theo cài đặt máy.

**Nguồn ảnh và phông:** ảnh biển [Pexels 18557256](https://www.pexels.com/photo/18557256/), ảnh bàn tay cùng bộ với [Pexels 9017429](https://www.pexels.com/photo/9017429/) (giấy phép Pexels); phông [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans) (SIL OFL); biểu tượng SF Symbols trên iOS và Material Symbols trên Android.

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

> ⚠️ Các key trong `.env.local` được nhúng vào app khi build: ai có file app đều có thể lấy ra. Hãy đặt giới hạn chi tiêu cho key; khi phát hành rộng nên đặt một proxy nhỏ giữ key.

## Model

- `mobile/src/assets/model.json` — model gốc A–Z (MLP, định dạng do `training/train.py` xuất).
- `mobile/src/assets/base_samples.json` — 60 mẫu landmark/chữ, dùng khi người dùng train model cá nhân trong Studio (`python training/make_base_samples.py --data <file.csv>...`).
- Train lại model gốc bằng Python: xem `training/` (`extract_landmarks.py`, `train.py`, `make_base_samples.py`, `train_colab.ipynb`). Nguồn dữ liệu, giấy phép và độ chính xác của model hiện tại: `training/REPORT.md`.

## Kiểm tra

```bash
pytest -q training/tests        # đặc trưng Python
cd mobile && npm run typecheck && npm test   # TypeScript khớp Python, trainer, trí nhớ, DeepSeek, i18n
```
