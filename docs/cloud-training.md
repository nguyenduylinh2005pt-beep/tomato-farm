# Train trên Google Colab

Train trên cloud giúp không chiếm CPU/GPU của laptop và dễ tái lập môi trường. Nó không bắt buộc để bảo vệ laptop: tải train bình thường không làm hỏng máy nếu tản nhiệt hoạt động tốt, nhưng có thể gây nóng, ồn và giảm hiệu năng trong nhiều giờ.

## Chuẩn bị

1. Hoàn thiện dataset đủ ba lớp và chạy `audit_dataset.py` ở máy local.
2. Nén source project và thư mục `Dataset`, hoặc lưu chúng trong Google Drive.
3. Trên Colab chọn **Runtime > Change runtime type > GPU**.

## Các cell chính

Nếu project nằm trong Drive:

```python
from google.colab import drive
drive.mount('/content/drive')
```

```bash
%cd /content/drive/MyDrive/Doan2/ai
!pip install -r requirements-train.txt
!python audit_dataset.py --data ../Dataset
!python train.py --data ../Dataset --epochs 25 --batch-size 32 --workers 2
!python export_onnx.py
```

Tải về bốn artifact để lưu kết quả thí nghiệm:

- `artifacts/tomato_mobilenetv3_small.pt`
- `artifacts/tomato_mobilenetv3_small.onnx`
- `artifacts/tomato_mobilenetv3_small.json`
- `artifacts/metrics.json`

Colab miễn phí không đảm bảo GPU hoặc thời lượng phiên, nên artifact phải được ghi vào Drive sau mỗi lần train quan trọng.
