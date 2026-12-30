# Báo cáo: nhận sẵn 995 từ ngôn ngữ ký hiệu Việt Nam (12/2026)

## Tóm tắt

- App nhận sẵn **995 từ VSL** ở chế độ Động tác. Với người ký chưa từng thấy: đúng ngay **68,8%**, từ đúng nằm trong 3 gợi ý **84,7%**. Đứng nghiêng: 57,3% và 75,4%.
- Trên 74 video từ điển QIPEDC đi qua đúng MediaPipe (bản thử 2 lượt, mỗi lượt giữ lại 1/4 người ký): đúng ngay **74–77%**, trong 3 gợi ý **85–91%**.
- App chỉ **tự điền khi rất chắc** (24% số lần, đúng 97,6%), còn lại đưa 3 gợi ý để người dùng chạm chọn.
- Ký hiệu người dùng tự dạy cũng nhận tốt hơn trước.
- **Bản thử nghiệm.** Dữ liệu chưa có giấy phép rõ ràng, và chưa thử trên điện thoại thật.

## Dữ liệu và quyền sử dụng

| Nguồn | Dùng để | Giấy phép |
|---|---|---|
| [Multi-VSL](https://github.com/Etdihatthoc/Multi-VSL_WACV_2025) (Dinh và cộng sự, WACV 2025): 1.000 từ, 30 người ký | Nguồn gốc của dữ liệu | **Không ghi** |
| [Tri1/Multi-VSL-front-skeleton](https://huggingface.co/datasets/Tri1/Multi-VSL-front-skeleton): khung xương DWPose, 28.406 clip chính diện; thêm 58.773 clip góc trái và phải cùng tác giả | Train | **"unknown"** |
| [fossbk/AAGCN-VSL-Detection](https://github.com/fossbk/AAGCN-VSL-Detection): bảng số → tên từ | Tên từ | **Không ghi** |

Ghi nguồn không thay cho xin phép. **Trước khi phát hành rộng hoặc thu phí, cần nhóm tác giả Multi-VSL đồng ý**, và hỏi về sự đồng ý của người ký (một số người mặc áo giống đồng phục học sinh). Repo chỉ chứa model và danh sách từ, không chứa khung xương hay video.

**Tên từ**: tác giả đánh số lệch nhau giữa các đợt quay (đoạn 401–700 dùng thẳng id, các đoạn khác là id − 1). Quy tắc lấy từ code của họ và đã kiểm chứng bằng 72 video từ điển: 69 video trỏ đúng. Bỏ 3 từ quá ít mẫu (lắc đầu, gật gù, hắt hơi) và số 400 (không có tên), gộp "bãi cỏ" bị lặp → 995 từ. Tên trong ngoặc hoặc sau dấu "/" được rút gọn.

## Model

Đặc trưng như `REPORT_BODY.md` (7 điểm thân + 2 bàn tay, 16 thời điểm, 1.440 số) → 256 → 128 → 995. `vsl_model.json` nén int8, 916 KB; phân loại mất vài mili giây trên máy tính. Lớp ẩn 128 số thay bộ mã hoá cũ train trên ký hiệu Ấn Độ; mẫu người dùng đã dạy được tự mã hoá lại.

Đã thử nhưng không dùng: gộp thêm dữ liệu Ấn Độ và mạng lớn gấp đôi, đều không tốt hơn.

## Kết quả (`python training/train_vsl.py --eval`)

Mỗi người ký chỉ nằm ở train hoặc test, 4 lượt:

| | Đúng ngay | Trong 3 | Trong 5 | Tự điền | Tự điền đúng |
|---|---|---|---|---|---|
| Nhìn thẳng | 68,8% | 84,7% | 89,0% | 24% | 97,6% |
| Máy chậm (1/3 số hình) | 67,7% | 84,1% | 88,4% | 23% | 97,5% |
| Đứng nghiêng (trái, phải) | 57,3% | 75,4% | 81,4% | 13% | 96,3% |

Bản trước chỉ train góc chính diện: nhìn thẳng 65,6% / 82,4%. So riêng trên 2 lượt, đứng nghiêng tăng từ 14–24% lên 53–63% đúng ngay.

So với cách cũ (1 tay, 1 khung hình), đo trên 382 từ bằng bản chỉ có góc chính diện: đúng ngay 21,0% → 73,5%.

**Động tác model chưa học.** Đây là rủi ro lớn nhất: mạng vẫn hay cho xác suất rất cao. Với quy tắc "xác suất ≥ 90%", 43% từ chưa học bị tự điền sai. Quy tắc đang dùng là từ đứng đầu phải bỏ xa từ thứ hai (ln p1/p2 ≥ 8): còn **7,0%** (bản chỉ có góc chính diện: 5,0%, nên cần để ý). Hai số 43% và ví dụ dưới đây đo trên bản chính diện. Ví dụ còn sai: "thực phẩm" (không có trong danh sách) bị điền thành "đèn đỏ".

**Dạy từ mới** (chọn trong 100 từ, mẫu của người khác):

| Mẫu từ | Bộ mã hoá cũ (Ấn Độ) | Model này |
|---|---|---|
| 1 người | 49,1% | 63,6% |
| 3 người | 65,2% | 78,3% |
| 10 người | 75,6% | 89,8% |

Cột cũ đo trên một bộ 100 từ mới khác, nên chênh lệch chỉ là ước lượng.

## Hạn chế

- **Thiếu nhiều từ thông dụng**: cảm ơn, tôi, bác sĩ, bệnh viện, thuốc, sốt, đau đầu, uống, bao nhiêu, ở đâu… Cần làm xong màn dạy động tác.
- Khoảng 80 từ đúng dưới 40% (đo trên bản chính diện) (vd chú ý, công cụ, bắp ngô, con chim).
- Khung xương train là DWPose, app dùng MediaPipe. Video từ điển cho thấy chuyển được, nhưng là video quay chuẩn; ngoài đời có thể thấp hơn.
- Chỉ nhận từng từ, hạ tay giữa hai từ; chưa dùng nét mặt.
- Mỗi vùng miền có thể ký khác nhau; bộ dữ liệu không ghi rõ vùng.
