# Báo cáo train lại model A–Z (10/2026)

## Tóm tắt

- Người dùng giơ chữ **H** nhưng app ra **K**. Nguyên nhân chính nằm ở **dữ liệu demo cũ**: khoảng một nửa số mẫu đã bị xoay hoặc lật ngẫu nhiên từ trước (B chĩa xuống, K nằm ngang…). H và K có cùng hình bàn tay, khác nhau gần như chỉ ở **hướng** (H chĩa ngang, K dựng đứng), nên khi dữ liệu xoay đủ hướng thì model không còn tách được hai chữ này.
- Bộ dữ liệu demo cũng **không lật tay trái** như `features.py` làm, nên trong dữ liệu lẫn cả mẫu tay trái lẫn tay phải.
- Cách sửa:
  1. Lọc mẫu theo hướng tay hợp lý của từng chữ (`ORIENTATION_RANGES` trong `train.py`).
  2. Thêm augment **lật gương** để model không phụ thuộc tay trái/phải, camera trước/sau hay nhãn handedness sai.
  3. Thêm một nguồn ảnh thật của nhiều người (UTEC).
  4. Dùng MLP lớn hơn: `[256, 128]`.
- Kết quả trên **người lạ** (train trên demo, test trên UTEC): độ chính xác tăng từ 57% lên 68%, nhầm **H↔K giảm từ 32/183 xuống 3/183**. Model xuất ra được train trên cả hai nguồn nên còn tốt hơn mức này. Tuy vậy, cặp U/R/V và X/Z vẫn là điểm yếu (xem bên dưới).

## Dữ liệu

| Nguồn | Nội dung | Giấy phép | Mẫu trích được | Sau lọc hướng tay |
|---|---|---|---|---|
| `demo`: [lmohammedaariff/Real-Time-ASL-Alphabet-Recognition-Using-Normalized-Hand-Landmarks](https://github.com/lmohammedaariff/Real-Time-ASL-Alphabet-Recognition-Using-Normalized-Hand-Landmarks) (`landmarks.csv`, commit `4ca1f4f`, tải bằng `download_demo_data.py`) | Landmark A–Z đã chuẩn hoá, trích từ dataset Hugging Face `Marxulia/asl_sign_languages_alphabets_v03` | Mã nguồn MIT; dataset ảnh gốc **không ghi giấy phép** | 8.333 (26 chữ) | 4.203 |
| `utec`: [cristian20a/ASL_Dataset](https://github.com/cristian20a/ASL_Dataset) | ~2.256 ảnh chụp thật của sinh viên UTEC (Peru), 24 chữ (không có J, Z), nền và ánh sáng khác nhau | **Chỉ dùng cho nghiên cứu/giáo dục**, không phân phối lại, không thương mại. Phải trích dẫn: C. Amaya, V. Murray, “Real-Time Sign Language Recognition”, INTERCON 2020, doi:10.1109/INTERCON50315.2020.9220241 | 2.254 (bỏ 2 ảnh) | 2.254 |

- Không commit ảnh hay CSV (`data/` nằm trong `.gitignore`). Repo chỉ chứa model và 60 mẫu landmark mỗi chữ.
- **Trước khi phát hành thương mại**, cần thay dữ liệu bằng nguồn có giấy phép rõ ràng hoặc dữ liệu tự thu có sự đồng ý.
- Nguồn đã thử nhưng không dùng:
  - [AI-Datasets/ASL-Alphabet-Dataset](https://github.com/AI-Datasets/ASL-Alphabet-Dataset): ảnh cắt sát tay và có vẽ đè landmark, MediaPipe hầu như không tìm thấy tay ở H/K/Z (0–18% số ảnh). Repo cũng không có giấy phép.
  - Các repo chỉ có `data.pickle`: chỉ chứa x, y (thiếu z), không khớp với đặc trưng 63 số.
  - Hugging Face, Kaggle, Mendeley: môi trường cloud chặn truy cập.

Tái tạo dữ liệu:

```bash
python training/download_demo_data.py && mkdir -p data/sources && mv data/demo_landmarks.csv data/sources/demo.csv
GIT_LFS_SKIP_SMUDGE=1 git clone --depth 1 https://github.com/cristian20a/ASL_Dataset ../ASL_Dataset
python training/extract_landmarks.py --input ../ASL_Dataset --output data/sources/utec.csv --workers 4
```

## Pipeline (giữ nguyên với app)

MediaPipe Tasks Hand Landmarker (`float16/1`, `num_hands=1`, ảnh không lật gương) → `features.normalize_landmarks` (FEATURE_VERSION=1, 63 số, không đổi) → MLP ReLU/softmax xuất JSON.

Thay đổi trong `training/`:

- `extract_landmarks.py`:
  - ảnh lớn được thu nhỏ còn cạnh dài 1280 px (tỉ lệ khung hình giữ nguyên nên đặc trưng không đổi) và xoay theo EXIF;
  - thêm `--workers` (chạy song song), `--seed` (lấy ngẫu nhiên khi dùng `--max-per-class`) và `--recursive`;
  - bỏ qua thư mục ẩn như `.git`.
- `train.py` (các lệnh cũ vẫn chạy được):
  - lọc hướng tay;
  - augment lật gương, xoay ±15°, co giãn riêng theo x/y (±15%) và theo z (0,6–1,4), nhiễu;
  - `--try-hidden` thử nhiều kiến trúc; `--compare` so với model cũ;
  - đánh giá bằng split ngẫu nhiên và split theo nguồn; báo riêng các nhóm H↔K, U↔R↔V, M↔N, X↔Z và độ chính xác khi lật gương.
- `make_base_samples.py`: tạo `base_samples.json` gồm 60 mẫu thật mỗi chữ, chia đều hai nguồn (riêng J, Z chỉ có từ demo).

Lệnh đã chạy:

```bash
python training/train.py --data data/sources/demo.csv data/sources/utec.csv \
    --try-hidden 256,128 128,64 --compare <model cũ> --output mobile/src/assets/model.json
python training/make_base_samples.py --data data/sources/demo.csv data/sources/utec.csv
python training/tests/make_parity_fixture.py
```

## Kiến trúc

63 → 256 → 128 → 26, ReLU, softmax, chuẩn hoá bằng StandardScaler. sklearn `MLPClassifier` (adam, alpha=1e-4, early stopping), augment 2 bản sao. File `model.json` nặng 480 KB (model cũ `[128, 64]` nặng 168 KB).

## Độ chính xác

Model cũ được đánh giá trên cùng tập test. Model cũ đã được train trên dữ liệu demo, nên các số của nó trên demo bị phóng đại. “Lật gương” là độ chính xác khi đưa vào bàn tay đối xứng, tức trường hợp handedness bị nhận sai.

### Split ngẫu nhiên 80/20 (sau lọc hướng tay, 1.292 mẫu test)

| Model | Độ chính xác | Lật gương | H↔K | U↔R↔V | M↔N | X↔Z |
|---|---|---|---|---|---|---|
| Cũ `[128, 64]` | 83,8% | 81,0% | 3/95 | 30/133 | 2/117 | 15/73 |
| Mới `[128, 64]` | 98,5% | 97,9% | 0/95 | 2/133 | 5/117 | 0/73 |
| **Mới `[256, 128]`** (được chọn) | **98,7%** | **99,2%** | 1/95 | 1/133 | 2/117 | 2/73 |

### Split theo nguồn (giữ lại một nguồn làm test, ước lượng với người lạ)

| Test trên | Model | Độ chính xác | Lật gương | H↔K | U↔R↔V | M↔N | X↔Z |
|---|---|---|---|---|---|---|---|
| UTEC (người lạ, 2.254 mẫu) | Cũ | 57,0% | 55,7% | 32/183 | 119/281 | 5/189 | 83/90 |
| | Mới `[256, 128]`, chỉ train trên demo | **68,4%** | 65,4% | **3/183** | 105/281 | 24/189 | 84/90 |
| | Mới `[128, 64]`, chỉ train trên demo | 68,1% | 64,3% | 0/183 | 92/281 | 16/189 | 66/90 |
| Demo (3.811 mẫu) | Mới `[256, 128]`, chỉ train trên UTEC | 54,5% | 54,9% | 4/294 | 120/390 | 62/391 | 0/143 |

Không có lần chạy “train trên UTEC, test trên UTEC” vì đó chính là split ngẫu nhiên ở bảng trên.

Trước khi lọc hướng tay, split ngẫu nhiên đạt 97,5% nhưng train trên demo rồi test trên UTEC chỉ đạt 61,8%, và train trên UTEC rồi test trên demo chỉ đạt 30,4%.

### Các cặp còn nhầm và nhận xét

- **H↔K**: đã khắc phục. Nhờ lọc hướng tay, model học được H chĩa ngang và K dựng đứng. Muốn app nhận đúng, người dùng cần ra dấu H với các ngón chĩa ngang.
- **U↔R↔V**: vẫn là điểm yếu nhất với người lạ, nhất là R (hai ngón bắt chéo) hay bị đoán thành U. Khác biệt giữa ba chữ rất nhỏ trên landmark và thay đổi nhiều giữa người với người.
- **X↔Z**: chữ X trong ảnh UTEC chỉ móc ngón trỏ nhẹ, trông gần như khung hình tĩnh của Z trong demo. Model cuối train trên cả hai nguồn nên tách được (trên split ngẫu nhiên chỉ 2/26 mẫu Z bị đoán sai thành X). Dù vậy, khi ra dấu X nên móc ngón trỏ rõ ràng.
- **M↔N↔T↔S↔E**: các chữ nắm tay dễ lẫn khi đổi người.
- **Cách cải thiện tiếp hiệu quả nhất**:
  - thêm dữ liệu từ nhiều người hơn, nhất là cho R, U, V, X, M, N, T, E;
  - dùng Studio của app để thu mẫu của chính người dùng (model cá nhân).

## Kiểm tra

- `pytest -q training/tests`: 7 test đều qua, gồm test mới cho lật gương và augment.
- `cd mobile && npm run typecheck && npm test`: typecheck sạch, 27/27 test qua. Fixture parity đã được tạo lại cho model mới.
