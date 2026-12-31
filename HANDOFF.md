# Bàn giao HandSpeak

Viết ngày 30/12/2026 cho người hoặc AI làm tiếp. Đọc file này, rồi [app/AGENTS.md](app/AGENTS.md) (quy ước code) và [training/REPORT.md](training/REPORT.md) (dữ liệu, độ chính xác).

## Dự án là gì

App giúp người khiếm thính giao tiếp: camera nhận chữ cái ký hiệu tay (ASL), AI viết thành câu tiếng Việt, app đọc to. Đây là đề tài khoa học kỹ thuật học sinh, nên **số liệu chứng minh quan trọng ngang tính năng**.

Nhánh `app-da-nen-tang` đang viết lại app cũ (Expo) thành một app web dùng chung cho web, Android và Windows. App cũ đầy đủ tính năng nằm ở commit `122d0e9`, thư mục `mobile/`; xem file cũ bằng `git show 122d0e9:mobile/src/...`.

## Chạy và kiểm tra

```bash
cd app && npm install && npm run dev      # http://localhost:5173, cần webcam
npm run typecheck && npm test             # 65 test
cd .. && pytest -q training/tests         # 13 test, cần numpy, pytest, scikit-learn
```

Không có webcam thì mở Chrome với `--use-fake-device-for-media-stream --use-file-for-fake-video-capture=<file.mjpeg>`.

## Đã xong (30/12/2026)

- Màn chính "Phụ đề", cột trò chuyện, Họ trả lời, nhắn cho linh vật, Cài đặt, hỏi trước khi dùng ghi chú. Đã xem ở nền sáng và tối, điện thoại nhỏ và máy tính, câu dài, lỗi mạng, chưa cho phép camera; dùng camera giả và AI giả.
- Nhận tay ở Web Worker, bộ nhận diện nằm sẵn trong app. Trên 21 ảnh tay: đúng 20, sai U thành R; app cũ cũng sai U.
- Chế độ **Động tác** (995 từ ký hiệu Việt Nam) ở màn chính: khung xương thân và hai tay, tự cắt đoạn giơ tay–hạ tay, 3 gợi ý. Đã thử bằng camera giả với video từ điển, chưa thử webcam thật. Số liệu: [training/REPORT_VSL.md](training/REPORT_VSL.md).
- Cảnh kính vẽ theo nhịp màn hình: đo được 143 hình/giây trên laptop RTX 3050, màn 144 Hz.

**Chưa ai thử:** webcam thật trong thời gian dài, AI và giọng đọc với key thật, điện thoại thật, Safari.

## Việc cần làm

### 1. Đổi AI viết câu sang GPT-6.2 Sol
Chủ dự án thấy DeepSeek viết kém và đã chọn hướng này, nhưng chưa làm.
- Sửa `app/src/ai/deepseek.ts` (đang gọi `api.deepseek.com`, model `deepseek-flash`): dùng `https://api.openai.com/v1/chat/completions`, model `gpt-6.2-sol`, `reasoning_effort: "low"` (model này không nhận `none`), thử `service_tier: "fast"`.
- Bỏ tham số `thinking` của DeepSeek. Token suy nghĩ tính vào giới hạn đầu ra, nên giới hạn 300–500 hiện tại có thể làm câu trả lời bị rỗng. Kiểm tra lại `temperature` có được chấp nhận không.
- `HEDGE_DELAYS_MS` gửi thêm bản dự phòng sau 2,5 và 6 giây: hợp với DeepSeek, nhưng với Sol thì tốn tiền gấp đôi, gấp ba.
- Đổi theo: `state/keys.ts`, `.env.example`, `vite.config.ts` (danh sách `KEYS` không được nhúng vào bản web), `start-handspeak.cmd`, các chuỗi có chữ DeepSeek trong `appStrings.ts` (gồm cả thông báo quyền riêng tư), `tests/deepseek.test.ts`, README.
- Nên thử 20–30 bộ từ khoá không dấu, có cả chữ nhận nhầm (U/R, H/K), so với DeepSeek.

### 2. Chuyển nốt hai màn từ app cũ
- **Dạy ký hiệu:** `mobile/src/screens/StudioScreen.tsx` ở commit cũ (dạy, ghi mẫu, huấn luyện, thử, quản lý model). Phần lõi đã có sẵn: `lib/trainer.ts`, `db.ts`, `state/models.tsx`, `ui/ask.tsx`, chuỗi giao diện. Nên chạy huấn luyện trong Web Worker để không khựng màn hình.
- **Ghi chú AI nhớ:** `mobile/src/screens/NotesScreen.tsx`.
- **Dạy động tác:** `mobile/src/screens/MotionStudio.tsx`, `mobile/src/state/motions.ts` và bảng `motions`, `motion_samples` trong `mobile/src/db.ts` ở commit `b44e81a`. Phần nhận (`MotionMatcher` trong `lib/motion.ts`) đã sẵn; còn thiếu chỗ lưu mẫu trong IndexedDB và màn hình, rồi truyền `taught` vào `suggest`.
- Thêm nút **nhập** file `handspeak-samples` mà app cũ xuất ra, để người dùng không mất ký hiệu đã dạy.
- `screens/Menu.tsx` hiện mở thẳng Cài đặt; cần thêm lối vào hai màn này.

### 3. Sửa ký hiệu nhận nhầm
Người dùng chọn lại chữ đúng khi app nhận A thành B; app lưu mẫu vừa rồi cho chữ đúng để lần huấn luyện sau phân biệt tốt hơn. Chưa có gì.

### 4. Số liệu nghiên cứu (người hướng dẫn yêu cầu)
- **Chia 3 tập** huấn luyện, kiểm định, kiểm thử (ví dụ 7:2:1). Hiện là 80/20 và tập 20% còn được dùng để chọn kiến trúc, nên 98,7% chưa phải số độc lập.
- **So thuật toán:** MLP với KNN, SVM, Random Forest; đo độ chính xác, F1, thời gian, dung lượng, trên cả chia ngẫu nhiên và người lạ. Kho tham khảo bên dưới có SVM nhỉnh hơn MLP một chút (89,62% và 89,56%), nên phải có lý do chọn MLP.
- **Tốc độ, độ trễ, bộ nhớ** trên máy thật. Chưa có số nào để chứng minh "nhẹ" và "nhanh".
- **Bảng so với đề tài khác.** Gần nhất là [kho này](https://github.com/lmohammedaariff/Real-Time-ASL-Alphabet-Recognition-Using-Normalized-Hand-Landmarks): cũng MediaPipe, 21 điểm, 63 đặc trưng, và là nguồn của bộ dữ liệu demo. Phải trích dẫn và nói rõ điểm khác.
- **Khảo sát người dùng** và **dữ liệu tự thu**: phải do người thật làm. Không được bịa số liệu.
- Luôn báo cả hai số: 98,7% (chia ngẫu nhiên) và **68,4% (người lạ)**. Chữ yếu nhất với người lạ: X, E, G, C, P, R.

### 5. Android
- `app/android` đã tạo bằng Capacitor 9, đã khai báo camera, micro và xin tần số quét cao nhất (`MainActivity.java`). **Chưa build lần nào.**
- Cần JDK 21, Android SDK 37. Chủ dự án phải tự chấp nhận điều khoản SDK. Chủ dự án từng bảo hoãn build APK để thử bản web trước; hỏi lại trước khi làm.
- Build: `npx vite build --mode app && npx cap sync android && cd android && ./gradlew assembleDebug`.
- Cần kiểm tra trên máy thật: độ mượt, bàn phím che ô nhập, nút Back, giọng đọc tiếng Việt, lưu file (WebView không tải blob được, dùng `@capacitor/filesystem` và `@capacitor/share`).

### 6. Windows
Chưa bắt đầu. Dự định Electron và electron-builder, trang phục vụ qua giao thức riêng có `secure` để dùng được camera, chỉ cấp quyền camera cho chính app. Máy Windows thường không có giọng tiếng Việt, nên cần ElevenLabs hoặc cài thêm gói giọng.

### 7. Ghép máy bằng QR
Chưa bắt đầu; đã cài `peerjs` và `qrcode`, chưa dùng. Đã chốt: không tài khoản; mã dùng một lần; máy nhận phải đồng ý; gộp chứ không ghi đè; ghi chú mặc định không gửi. Hai việc: chuyển ký hiệu và model sang máy khác, và hiện câu nói lên màn hình lớn.

### 8. Linh vật ký lại câu ở "Họ trả lời"
Thư mục `mascot/` dựng video nhân vật vải ký một từ, lấy chuyển động từ video từ điển QIPEDC (xem [mascot/README.md](mascot/README.md)). Linh vật đứng trên tấm phụ đề đã là nhân vật này nhưng mới biết chào, nghe, nghĩ, nói, vui; các ngón chưa cử động riêng nên chưa ký được. Dự định dựng sẵn video cho từng từ rồi phát nối nhau, từ nào thiếu thì đánh vần như hiện nay. Chưa người khiếm thính nào xem, và quyền dùng chuyển động lấy từ video chưa rõ.

### 9. Nhỏ
- Biểu tượng app (`app/assets/icon.png`) vẫn màu vàng cũ, Android còn biểu tượng mặc định của Capacitor.
- Dữ liệu trên máy (ghi chú, lịch sử) chưa mã hoá. Đừng viết trong báo cáo là đã mã hoá.
- `lib/translate.ts`: phần gọi MyMemory không còn dùng, chỉ còn dùng danh sách ngôn ngữ.
- iOS và macOS: cùng bộ mã, nhưng phải build trên máy Mac. Chưa làm.

## Đã quyết, đừng làm lại
- Không chạy LLM trên điện thoại cho lúc mất mạng: đã xem xét và bỏ. Mất mạng thì app vẫn nhận chữ, chỉ báo không kết nối được AI.
- Linh vật là **nhân vật vải** (đầu vàng, mũ len, áo thun; chủ dự án không thích áo len) dựng trong `mascot/`; chủ dự án đã chọn thay cho Axolotl ngày 30/12/2026, đừng đổi lại.
- Ngoài linh vật ra không tự vẽ hình; không dùng nền vàng, nền loang màu. Giữ phông Plus Jakarta Sans, kính khúc xạ kiểu Liquid Glass, giao diện chạy theo nhịp màn hình cao nhất.
- Trả lời chủ dự án bằng tiếng Việt, dễ hiểu, không nặng thuật ngữ.

## Cẩn thận
- Kho này công khai: không commit key, `.env.local`, file có thông tin cá nhân hay tài khoản ngân hàng.
- Bộ dữ liệu UTEC cấm phân phối lại và cấm dùng thương mại. `base_samples.json` có toạ độ tay trích từ bộ này; nên hỏi người hướng dẫn, và phải thay dữ liệu trước khi kinh doanh.
- Phải giữ giấy phép MIT trong `shaders.ts`. Commit cũ còn mô hình Axolotl (CC BY 4.0): dùng lại thì phải ghi công Felix Yadomi.
- `Settings` được gửi cho AI khi nhắn với linh vật; đừng để key vào đó.
