# Linh vật ký ngôn ngữ ký hiệu (thử nghiệm)

Nhân vật 3D ký lại chuyển động của người thật. Câu mẫu: "Chào cô giáo, xin lỗi, (em) ốm đau" → [`demo.mp4`](demo.mp4). Phần ký này chưa nối vào app.

```
video người ký → extract_motion.py → retarget.html (gắn vào dáng linh vật) → contact.py (hai tay chạm nhau)
              → sculpt.py (nặn lưới 3D) → scene.html (vải, ánh sáng, chuyển động thân) → video
```

## Chạy

Cần Python, Node.js và `ffmpeg`. Từ thư mục gốc của repo:

```bash
pip install -r requirements.txt scikit-image scipy opencv-python
cd mascot && npm install && npx playwright install chromium && cd ..
python mascot/build.py --preview     # vài khung hình
python mascot/build.py               # cả video, vài phút
```

Câu khác: `python -X utf8 mascot/extract_motion.py "từ 1=video1.mp4" "từ 2=video2.mp4"` rồi chạy lại `build.py`.

## Cho linh vật vừa nói vừa ký

Sau khi `build.py` chạy xong: `python mascot/talk.py nam=giong.mp3:cau.json`, rồi `PAGE=scene.html node mascot/render.mjs 0/1 nam` → `build/f_nam/*.jpg` và `build/nam.wav`, ghép bằng ffmpeg ở 30 hình/giây. Cách ghi `cau.json` nằm ở đầu `talk.py`.

## Linh vật trong app

Linh vật đứng trên tấm phụ đề là cùng nhân vật này, nặn một lần rồi gắn khớp để vẽ trực tiếp. Sửa hình dáng xong thì xuất lại:

```bash
pip install fast-simplification
python mascot/export_app.py          # ghi app/src/scene/mascotModel.ts
```

Cử động theo trạng thái (chào, nghe, nghĩ, nói, vui) nằm ở `POSES` trong `app/src/scene/engine.js`; vải và hoạ tiết ở `app/src/scene/shaders.ts`.

## Từ linh vật ký được trong app

`python mascot/export_signs.py "chào=chao.mp4" "xin lỗi=xin-loi.mp4" …` ghi `app/src/assets/signs.json`. Mỗi lần chạy ghi lại cả tệp, nên phải đưa đủ các từ. Khớp ngón tay nằm trong mô hình do `export_app.py` xuất.

## Sửa ở đâu

- Màu, quần áo, mũ, dáng người: `sculpt.py`
- Mặt, cảm xúc từng từ (`FACE`, `EMO`), ánh sáng, hoạ tiết vải: `scene.html`
- Từ có hai tay chạm nhau: thêm một dòng vào `RULE` trong `contact.py` (tay nào nằm trên)

## Lưu ý

- **Chưa có người khiếm thính duyệt.** Cách ghép câu, nét mặt và dáng người là tự đặt. Từ "xin lỗi" được dựng lại bằng mắt.
- `sample_motion.json` và `demo.mp4` lấy chuyển động từ video từ điển QIPEDC (Bộ GD&ĐT), **chưa rõ quyền sử dụng**: cần xin phép trước khi phát hành.
- Mỗi khung hình được nặn riêng nên chưa chạy trực tiếp trên điện thoại được; cách gần nhất là dựng sẵn video cho từng từ.
