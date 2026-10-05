# ✋ Signa — dịch ngôn ngữ ký hiệu tay bằng camera

Web app nhận diện 26 chữ cái ngôn ngữ ký hiệu Mỹ (ASL, A–Z) bằng camera rồi **dịch sang 11 ngôn ngữ**. Phần nhận diện chạy **hoàn toàn trong trình duyệt**: không cần server, hình ảnh không rời khỏi máy người dùng. Đây là phiên bản viết lại của dự án [Atlantis](https://github.com/iotran207/Atlantis) bằng công nghệ hiện tại.

## Cách hoạt động

```
Webcam → MediaPipe Hand Landmarker → 21 điểm (x, y, z) của bàn tay
       → chuẩn hoá (63 số) → mạng nơ-ron MLP nhỏ → chữ cái + độ tin cậy
       → giữ yên 0,6 giây → chữ được thêm vào văn bản → dịch sang ngôn ngữ đã chọn
```

- **MediaPipe Tasks Hand Landmarker** tìm 21 điểm khớp của bàn tay. Cùng một file model được dùng khi train (Python) và khi chạy (JavaScript).
- **Chuẩn hoá** (`training/features.py` và bản JS `web/js/features.js`): lấy cổ tay làm gốc, sửa tỉ lệ khung hình, lật tay trái thành tay phải, chia theo kích thước bàn tay → không phụ thuộc vị trí, khoảng cách hay tay nào.
- **MLP** (2 lớp ẩn 128–64) train bằng scikit-learn, xuất trọng số ra `web/model/model.json` (~170 KB). Trình duyệt tự tính bằng vài chục dòng JS, không cần TensorFlow.js.

## Chạy web app

Cần một web server tĩnh bất kỳ (mở thẳng file `index.html` sẽ không chạy vì trình duyệt chặn module/camera):

```bash
cd web
python -m http.server 8000
# mở http://localhost:8000
```

Giao diện kiểu ứng dụng camera:
- Camera toàn màn hình, khung xương bàn tay, vòng tròn "giữ yên để chốt chữ".
- Văn bản đánh vần + bản dịch, nút đọc to (đúng giọng ngôn ngữ đích) và sao chép.
- Nút tròn giữa bật/tắt camera, nút chọn ảnh, nút đổi camera trước/sau trên điện thoại.
- Phím tắt: Space = dấu cách, Backspace = xoá.

### Đa ngôn ngữ
- **Giao diện**: Tiếng Việt, English, 中文, 日本語, 한국어, Français, Español — tự chọn theo ngôn ngữ trình duyệt, đổi bằng nút 🌐. Chuỗi nằm trong `web/js/i18n.js`, thêm ngôn ngữ mới bằng cách thêm một khối chuỗi.
- **Dịch kết quả**: nguồn là tiếng Anh (bấm `EN` để đổi sang `VI` nếu đánh vần tiếng Việt không dấu); đích chọn trong 11 ngôn ngữ (danh sách `TARGET_LANGUAGES` trong `web/js/translate.js`).
- Dịch dùng [MyMemory API](https://mymemory.translated.net/doc/spec.php): miễn phí, không cần key, giới hạn khoảng **5.000 ký tự/ngày cho mỗi địa chỉ IP**. Đây là phần duy nhất gửi dữ liệu ra ngoài (chỉ gửi chữ, không gửi hình). Muốn dùng dịch vụ khác (Google, DeepL…) chỉ cần sửa hàm `requestTranslation` trong `web/js/translate.js`; dịch vụ cần key thì nên đặt sau một server nhỏ để không lộ key.

### Deploy lên GitHub Pages
Workflow `.github/workflows/pages.yml` tự chạy test và deploy thư mục `web/` mỗi khi push lên `main`. Lần đầu cần vào **Settings → Pages → Source: GitHub Actions**. Trang web sẽ có địa chỉ `https://<tên-tài-khoản>.github.io/<tên-repo>/`.

## Train model

### Model có sẵn (demo)
`web/model/model.json` đi kèm repo được train từ ~8.300 mẫu landmark công khai, **độ chính xác 94,7%** trên tập test (20%). Hay nhầm nhất: U↔R/V, Z↔X, N↔M — các chữ có hình dạng gần giống nhau.

Nguồn dữ liệu demo: [Real-Time-ASL-Alphabet-Recognition-Using-Normalized-Hand-Landmarks](https://github.com/lmohammedaariff/Real-Time-ASL-Alphabet-Recognition-Using-Normalized-Hand-Landmarks) (giấy phép MIT), vốn được trích từ một dataset ảnh trên Hugging Face **không ghi rõ giấy phép**. Vì vậy model này chỉ nên dùng để demo — trước khi dùng thương mại hãy train lại bằng dữ liệu có giấy phép phù hợp hoặc dữ liệu tự thu.

```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python training/download_demo_data.py
python training/train.py --data data/demo_landmarks.csv
```

### Train bằng dataset Kaggle ASL Alphabet (khuyên dùng)
Mở `training/train_colab.ipynb` trên [Google Colab](https://colab.research.google.com/) và chạy tất cả các ô. Notebook tải [ASL Alphabet](https://www.kaggle.com/datasets/grassknoted/asl-alphabet) (~87.000 ảnh), trích landmark, train và cho tải `model.json` về. Hãy kiểm tra giấy phép của dataset trước khi dùng thương mại.

### Train bằng ảnh của bạn
Chuẩn bị thư mục ảnh theo nhãn, mỗi nhãn một thư mục con (có thể là chữ cái hay ký hiệu tiếng Việt — web tự hiển thị đúng tên nhãn):

```
my_data/
  A/ 001.jpg 002.jpg ...
  B/ ...
  XIN_CHAO/ ...
```

```bash
python training/extract_landmarks.py --input my_data --output data/landmarks.csv
python training/train.py --data data/landmarks.csv            # có thể ghép nhiều CSV: --data a.csv b.csv
python training/tests/make_parity_fixture.py                   # cập nhật dữ liệu kiểm tra cho model mới
```

Mẹo để model tốt: nhiều người khác nhau, nhiều phông nền và ánh sáng, ít nhất vài trăm ảnh mỗi nhãn. Ảnh không thấy bàn tay sẽ tự bị bỏ qua.

## Kiểm tra

```bash
pytest -q training/tests   # đặc trưng bất biến khi dịch, co giãn, lật tay
npm test                   # JS khớp Python, module dịch, đủ chuỗi giao diện
```

## Giới hạn
- Chỉ nhận ký hiệu **tĩnh** của **một** bàn tay. J và Z vốn có chuyển động nên model chỉ nhận tư thế cuối.
- Model demo được train trên một dataset duy nhất; với người, camera và ánh sáng khác, độ chính xác thực tế sẽ thấp hơn con số trên tập test.
- Muốn nhận diện từ/câu có chuyển động (ngôn ngữ ký hiệu Việt Nam đầy đủ) cần dữ liệu video và model chuỗi (LSTM/Transformer) — có thể phát triển tiếp trên nền pipeline landmark này.

## Cấu trúc

```
training/
  features.py             chuẩn hoá landmark (nguồn chuẩn)
  extract_landmarks.py    ảnh → CSV đặc trưng
  train.py                train MLP, in báo cáo, xuất web/model/model.json
  download_demo_data.py   tải dữ liệu demo
  train_colab.ipynb       train trên Colab với dataset Kaggle
  tests/                  unit test + sinh fixture kiểm tra JS
web/
  index.html, style.css
  js/app.js               camera, MediaPipe, ghép chữ, giao diện
  js/i18n.js              chuỗi giao diện đa ngôn ngữ
  js/translate.js         dịch qua MyMemory API
  js/features.js          bản JS của features.py
  js/classifier.js        chạy MLP từ model.json
  model/model.json        model đã train
  tests/                  test JS (parity, dịch, i18n)
```
