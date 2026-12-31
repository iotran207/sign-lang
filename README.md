# ✋ HandSpeak: dịch ngôn ngữ ký hiệu tay thành lời nói

App nhận diện chữ cái ký hiệu tay (ASL) và **995 từ ký hiệu Việt Nam** (bản thử nghiệm) bằng camera, **trợ thủ AI** viết lại thành câu tiếng Việt cho mượt rồi đọc to. Một bộ mã web (React + Vite) dùng chung cho mọi nền tảng: bản web đã chạy trên máy tính; bản Android (Capacitor) và Windows (Electron) đang làm.

> **Đang viết lại giao diện.** Màn chính đã xong; màn Dạy ký hiệu và Ghi chú chưa chuyển sang. Trạng thái và việc còn thiếu: [HANDOFF.md](HANDOFF.md).

Phần nhận diện chạy **ngay trên máy người dùng** (không có server riêng, hình ảnh không rời máy). Chỉ bước viết câu/tóm tắt ghi chú gọi OpenAI API và chỉ gửi chữ; giọng đọc ElevenLabs nhận câu cần đọc.

## Cách hoạt động

```
Camera → MediaPipe Hand Landmarker (WASM trong Web Worker) → 21 điểm (x, y, z)
       → chuẩn hoá 63 số (features.ts) → MLP (classifier.ts) → ký hiệu + độ tin cậy
       → giữ yên 0,45 giây → chốt chữ (hạ tay để cách từ) → "Nói giúp mình": AI viết thành câu → đọc to
```

Nút ở trên cùng màn chính chọn cách ký:

- **Chữ cái**: hình một bàn tay đứng yên (sơ đồ trên).
- **Động tác**: ký cả từ bằng tay, cánh tay và thân người. Giơ tay ký một từ rồi hạ tay; chắc thì app tự điền, chưa chắc thì đưa 3 gợi ý để chạm chọn. Số liệu và hạn chế: `training/REPORT_VSL.md`; cách làm: `training/REPORT_BODY.md`.

```
Camera → Pose + Hand Landmarker → giơ tay … hạ tay = 1 đoạn → 1.440 số (bodyFeatures.ts) → MLP (motion.ts) → từ
```

- `app/src/vision/`: camera, và MediaPipe ở luồng riêng để không làm giật giao diện.
- `app/src/scene/`: cảnh WebGL2 gồm hình camera, linh vật 3D và mặt kính khúc xạ.
- `app/src/lib/`: chuẩn hoá đặc trưng, MLP, theo dõi "giữ yên để chốt", vỗ tay, giọng đọc, **trainer** (huấn luyện MLP thuần TypeScript trên máy).
- `app/src/ai/`: viết câu, tóm tắt ghi chú, đổi cài đặt bằng lời; `useAssistant` gom cả luồng.
- `app/src/memory/retrieve.ts`: tìm ghi chú liên quan **trên máy** (bỏ dấu, so khớp từ khoá, ưu tiên ghi chú mới).
- `app/src/db.ts`: IndexedDB trên máy (mẫu huấn luyện, model cá nhân, lịch sử câu, ghi chú, âm thanh đã tải). Chưa mã hoá.
- `app/src/screens/`, `app/src/ui/`: màn hình và mảnh giao diện dùng chung.

## Các màn hình

| Màn | Trạng thái | Chức năng |
| --- | --- | --- |
| **Màn chính "Phụ đề"** | Có | Camera phủ kín, câu nói hiện to trên tấm kính. Đánh vần vài từ khoá rồi bấm **Nói giúp mình** hoặc vỗ tay 2 lần, AI viết thành câu, bấm **Đọc to**. Phím tắt: Enter, Backspace, Esc. |
| **Cuộc nói chuyện** | Có | Máy tính: cột bên phải. Điện thoại: nút "Họ trả lời". Người đối diện gõ, app hiện chữ lớn và **linh vật ký lại** từng từ (63 từ, bản thử nghiệm). Từ chưa có thì đánh vần bằng ảnh tay (E, J, K, M, Z chưa có ảnh nên chỉ hiện chữ). |
| **Facecam** | Có, chưa thử điện thoại thật | Mở hai camera cùng lúc, dịch ký hiệu của cả hai bên. Máy không mở được hai camera thì hai bên đổi lượt. |
| **Workspace** | Có, chưa thử nhiều máy thật | Các máy chung Wi-Fi tự tìm thấy nhau để trò chuyện; khác mạng thì gõ mã phòng. Máy lạ phải được chủ phòng đồng ý. |
| **Nhắn cho linh vật** | Có | Chạm linh vật để đổi cài đặt bằng lời. |
| **Cài đặt** | Có | Tự nói hộ, vỗ tay, ghi nhớ, ngữ cảnh, ngôn ngữ, key dịch vụ, xoá dữ liệu. |
| **Dạy ký hiệu** | Chưa chuyển sang | Tạo ký hiệu riêng (chữ cái hoặc động tác), ghi mẫu, huấn luyện ngay trên máy, thử. |
| **Ghi chú AI nhớ** | Chưa chuyển sang | Xem, chặn, xoá từng ghi chú. |

**Tự nói hộ:** ra ký hiệu rồi hạ tay khoảng 2,5 giây, app tự nói ở ngôi thứ ba ("Dạ, bạn này muốn order…"). Câu hiện trước khoảng 1 giây để kịp huỷ. Chế độ này không bao giờ gửi ghi chú riêng tư cho AI.

**Giọng đọc:** ElevenLabs nếu có key và mã giọng; thiếu key, lỗi hoặc mạng chậm thì dùng giọng của máy. Máy không có giọng cho ngôn ngữ đó thì app báo, không đọc bằng giọng nước khác.

## Chạy app

**Windows:** bấm đúp `start-handspeak.cmd`. Script cài Node.js nếu thiếu, hỏi key (bỏ trống được), cài thư viện rồi mở app trong trình duyệt.

Chạy tay:

```bash
cd app
npm install
cp .env.example .env.local   # không bắt buộc; key cũng điền được trong Cài đặt của app
npm run dev                  # http://localhost:5173
```

**Bản web:** https://iotran207.github.io/sign-lang/ (tự đăng bằng `.github/workflows/pages.yml` mỗi khi sửa `app/`, không kèm khoá: tự dán trong Menu → Cài đặt).

**Trên điện thoại:** bấm đúp `start-dien-thoai.cmd` (hoặc `cd app && npm run phone`), rồi quét mã QR bằng camera điện thoại chung Wi-Fi. Trình duyệt cảnh báo một lần vì chứng chỉ tự tạo. Bản này không kèm key. App không còn dùng Expo nên không mở được bằng Expo Go.

Lần chạy đầu cần mạng để tải bộ nhận diện bàn tay (7,8 MB) và khung xương (5,8 MB) vào `app/public/vision/`; sau đó phần nhận tay không cần mạng.

> ⚠️ `npm run build` không nhúng key. `npx vite build --mode app` (dành cho Android, Windows) có nhúng: ai có file cài đều lấy ra được, nên hãy đặt giới hạn chi tiêu cho key.

## Model

- `app/src/assets/model.json`: model gốc A–Z (MLP, do `training/train.py` xuất).
- `app/src/assets/vsl_model.json`: model động tác, 995 từ (do `training/train_vsl.py` xuất), chỉ tải khi bật chế độ Động tác.
- `app/src/assets/base_samples.json`: 60 mẫu landmark/chữ, dùng khi người dùng huấn luyện model cá nhân.
- Huấn luyện lại, nguồn dữ liệu, giấy phép và độ chính xác: `training/REPORT.md`.

## Kiểm tra

```bash
pytest -q training/tests
cd app && npm run typecheck && npm test
```

## Nguồn và giấy phép

- Chuyển động linh vật ký (`app/src/assets/signs.json`): trích từ video từ điển QIPEDC (Bộ GD&ĐT) lấy qua [ThankTran/SignMate](https://github.com/ThankTran/SignMate). ⚠️ **Chưa rõ quyền sử dụng**, cần xin phép trước khi phát hành rộng.
- Linh vật vải: do dự án tự làm, nặn bằng `mascot/export_app.py` (xem [mascot/README.md](mascot/README.md)).
- Mặt kính: công thức từ [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) (MIT, ghi trong `app/src/scene/shaders.ts`).
- Ảnh: biển [Pexels 18557256](https://www.pexels.com/photo/18557256/), bàn tay cùng bộ với [Pexels 9017429](https://www.pexels.com/photo/9017429/) (giấy phép Pexels).
- Phông [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans) (SIL OFL 1.1), biểu tượng Material Symbols (Apache 2.0).
- Dữ liệu huấn luyện: xem `training/REPORT.md`; có bộ chỉ cho phép nghiên cứu, giáo dục.
- Model động tác: dữ liệu [Multi-VSL](https://github.com/Etdihatthoc/Multi-VSL_WACV_2025) (Dinh và cộng sự, WACV 2025), khung xương do Tri1 trích ([chính diện](https://huggingface.co/datasets/Tri1/Multi-VSL-front-skeleton) và hai góc nghiêng), tên từ của [fossbk/AAGCN-VSL-Detection](https://github.com/fossbk/AAGCN-VSL-Detection). ⚠️ Các nguồn này **không có giấy phép rõ ràng**: cần xin phép tác giả trước khi phát hành rộng hoặc thu phí.
