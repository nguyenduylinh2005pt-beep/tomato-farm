# AI service trên PC

## Vì sao chọn MobileNetV3-Small

- Nhẹ và đủ nhanh cho webcam trên CPU laptop.
- Có pretrained weights để fine-tune với dataset nhỏ.
- Export sang ONNX dễ, tách môi trường train khỏi môi trường chạy thật.
- Phù hợp hơn một model detection lớn khi mỗi khung hình chỉ có một quả và vị trí camera cố định.

Không dùng YOLO ở giai đoạn này vì bài toán hiện tại là classification một quả mỗi lần. Nếu khung hình có nhiều quả hoặc cần tìm vị trí quả, khi đó mới chuyển sang detection.

## Chuẩn bị dataset

Pipeline hiểu cả tên folder cũ và tên chuẩn:

| Folder | Class chuẩn |
|---|---|
| `Unripe` hoặc `unripe` | `unripe` |
| `SemiRipe`, `semi-ripe` hoặc `semi_ripe` | `semi_ripe` |
| `Ripe`, `fully-ripe` hoặc `fully_ripe` | `fully_ripe` |

Cấu trúc bắt buộc:

```text
Dataset/
  train/{unripe,semi_ripe,fully_ripe}/
  valid/{unripe,semi_ripe,fully_ripe}/
  test/{unripe,semi_ripe,fully_ripe}/
```

`Unlabeled` bị bỏ qua. Script sẽ dừng nếu bất kỳ split nào thiếu một trong ba lớp.

```powershell
python audit_dataset.py --data ..\Dataset
```

## Train và export

```powershell
pip install -r requirements-train.txt
python train.py --data ..\Dataset --epochs 25 --batch-size 32
python export_onnx.py
```

Checkpoint, báo cáo macro-F1, confusion matrix và model ONNX được ghi vào `artifacts/`. Macro-F1 được dùng để tránh accuracy đẹp giả do lệch lớp.

## Chạy thử webcam

```powershell
pip install -r requirements-runtime.txt
python camera_demo.py --model artifacts\tomato_mobilenetv3_small.onnx
```

Nhấn `Space` để phân loại đúng một lần, `Q` để thoát. Chỉ thêm `--serial-port COM3` sau khi nối ESP32.

## HTTP API

```powershell
python service.py --model artifacts\tomato_mobilenetv3_small.onnx --threshold 0.70
```

- `GET /health`: tình trạng model và Serial.
- `POST /predict`: upload ảnh; thêm `?dispatch=true` để gửi kết quả đạt ngưỡng.
- `POST /camera/capture`: chụp một frame webcam; thêm `?dispatch=true` nếu cần.

Kết quả dưới ngưỡng được gắn `decision: uncertain` và không gửi sang ESP32.
