# Báo cáo: nhận diện cả khung xương thân + chuyển động (12/2026)

## Tóm tắt

- **Có làm được, và có lợi rõ rệt.** Trên 262 từ, với người ký chưa từng thấy: cách của app cũ (một bàn tay, một khung hình) đúng 26,5%; hai tay + khung xương thân + chuyển động đúng **64,1%**.
- Dữ liệu từ vựng có khung xương tải được là ngôn ngữ ký hiệu **Ấn Độ**, nên app **không** dùng 262 từ đó. Phần dùng lại là *bộ mã hoá động tác*: người dùng tự dạy ký hiệu của mình (VSL…) bằng vài lần làm mẫu, không cần huấn luyện trên máy.
- Dạy 20 ký hiệu mới cho người mới, 2 mẫu của chính người đó: chọn đúng 94,5% (cách cũ 76,4%).
- Chưa thử trên điện thoại thật và chưa đo với mẫu quay khác buổi.

## Dữ liệu

[SRTH-INCLUDE](https://github.com/nimratbahia/SRTH-INCLUDE) (commit ghim trong `train_body.py`): keypoints của 4.284 video, 262 từ, 11 người ký, trích bằng MediaPipe Pose (bản full) + Hand Landmarker. Keypoints chia sẻ theo **CC BY 4.0**, trích từ bộ INCLUDE (Sridhar và cộng sự, *INCLUDE: A Large Scale Dataset for Indian Sign Language Recognition*, ACM Multimedia 2020). `data/` không được commit.

Bộ dữ liệu ngôn ngữ ký hiệu Việt Nam tìm được: VSL-GH (cần xin quyền, chỉ dùng phi thương mại), VOYA_VSL (khoảng 161 mẫu). Cả hai nằm trên Hugging Face, môi trường train này không truy cập được.

## Cách làm

1. MediaPipe Pose (7 điểm: mũi, vai, khuỷu, cổ tay) + 2 bàn tay × 21 điểm (x, y).
2. Tự cắt đoạn: bắt đầu khi giơ tay, kết thúc khi hạ tay. Trong INCLUDE, mọi clip đều có pha buông tay ở đầu/cuối nên quy tắc này khớp dữ liệu.
3. `body_features.py`: chuẩn hoá theo hai vai, nội suy chỗ mất dấu tay, lấy 16 thời điểm → 1.440 số.
4. MLP 1440 → 256 → 128 → 262, bỏ lớp cuối; 128 số còn lại là "dấu vân tay". `body_encoder.json` nén int8, khoảng 600 KB.
5. App lấy trung bình dấu vân tay các mẫu đã dạy, chọn ký hiệu gần nhất. Nếu động tác giống một trong 262 từ nền hơn mọi ký hiệu đã dạy thì từ chối.

## Kết quả (`python training/train_body.py --eval`)

### 262 từ, người ký lạ (mỗi người chỉ nằm ở train hoặc test)

| Đặc trưng | Đúng ngay | Trong 5 | ~8 hình/giây |
|---|---|---|---|
| 1 tay, 1 khung hình (app cũ) | 26,5% | 56,1% | 28,2% |
| 2 tay, 1 khung hình | 37,5% | 67,9% | 37,5% |
| 2 tay + thân, 1 khung hình | 43,8% | 74,3% | 44,6% |
| Chỉ thân, có chuyển động | 45,1% | 72,6% | 43,0% |
| 2 tay, có chuyển động | 59,6% | 78,9% | 57,7% |
| **2 tay + thân, có chuyển động** | **64,1%** | **84,5%** | **63,5%** |

### Dạy từ mới cho người mới, 20 ký hiệu

Cả từ lẫn người ký đều không có trong dữ liệu train bộ mã hoá. "Được nhận" = đúng và không bị từ chối. "Nhận bừa" = động tác chưa dạy mà vẫn nhận.

| Mẫu của | Số mẫu | App cũ: đúng | Bộ mã hoá: đúng | Được nhận | Nhận bừa | Lượt thử |
|---|---|---|---|---|---|---|
| chính mình | 1 | 74,7% | 90,2% | 81,1% | 10,5% | 673 |
| chính mình | 2 | 76,4% | **94,5%** | 86,7% | 10,1% | 415 |
| chính mình | 3 | 68,7% | 93,3% | 89,6% | 12,7% | 134 |
| người khác | 1 | 39,4% | 67,7% | 34,3% | 7,9% | 923 |
| người khác | 3 | 39,3% | 71,1% | 42,5% | 7,9% | 923 |

Không có bộ mã hoá (so trực tiếp 1.440 số) thì cũng đã đạt 92,8% với 2 mẫu của chính mình; bộ mã hoá giúp nhiều hơn khi mẫu là của người khác.

### Thử toàn tuyến với ký hiệu Việt Nam

Chạy đúng trang WebView của app trong Chromium (Pose bản lite, khoảng 18 hình/giây tính theo tốc độ video) với 8 video từ điển VSL ghép liền: cắt đúng 8/8 động tác; dạy 1 lần bằng video gốc, thử bằng cùng video đã cắt dọc, thu nhỏ, nghiêng, tối hơn, nhanh hơn: đúng 8/8; bỏ ký hiệu đó khỏi danh sách đã dạy: từ chối 8/8. Phép thử này kiểm tra đường ống, không đo độ chính xác giữa các lần ký khác nhau. Các video không nằm trong repo.

## Hạn chế

- **Mẫu của chính mình trong INCLUDE là các lần quay liền nhau**, nên số 94,5% là lạc quan. Dữ liệu không đủ để đo trường hợp cùng người, khác buổi.
- **Mỗi người nên tự dạy.** Dùng mẫu của người khác thì hơn nửa số lần bị từ chối.
- Khoảng 1/10 động tác chưa dạy vẫn bị nhận bừa.
- Chỉ nhận từng ký hiệu rời (hạ tay giữa hai ký hiệu), chưa nhận câu ký liền mạch. Chưa dùng nét mặt.
- Hai ký hiệu chỉ khác nhau ở độ sâu (tay gần/xa người) khó phân biệt vì không dùng z.
- Tốc độ trên điện thoại thật chưa đo; giảm còn ~8 hình/giây thì độ chính xác gần như không đổi.

## Chạy lại

```bash
python training/train_body.py --eval              # tự tải dữ liệu (~39 MB) rồi đánh giá
python training/train_body.py                     # xuất mobile/src/assets/body_encoder.json
python training/tests/make_body_fixture.py        # sinh lại fixture cho bodyParity.test.ts
```
