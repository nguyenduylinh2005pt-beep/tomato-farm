# Kiến trúc hệ thống

## Quyết định

AI chạy trên laptop/PC. ESP32 chỉ nhận quyết định phân loại và điều khiển băng tải/cơ cấu chấp hành.

```text
                         +----------------------+
Webcam USB --frame------>| PC AI service        |
                         | MobileNetV3-Small    |
                         | ONNX Runtime         |
                         +----------+-----------+
                                    |
                          JSON line qua USB
                                    |
                         +----------v-----------+
                         | ESP32                |
                         | chống lặp theo id    |
                         | servo/băng tải       |
                         +----------------------+
```

## Hai môi trường tách biệt

1. **Train:** PyTorch trên Google Colab hoặc máy có GPU; tạo checkpoint, metrics và ONNX.
2. **Runtime:** OpenCV + ONNX Runtime trên laptop nối webcam; không cần cài PyTorch.

## Luồng quyết định

1. Nhận một ảnh tại thời điểm trigger.
2. Resize/crop/normalize giống lúc validation.
3. Model trả xác suất ba lớp.
4. Nếu confidence dưới ngưỡng, trả `uncertain` và không điều khiển.
5. Nếu đạt ngưỡng, gửi `{id, class, confidence}`.
6. ESP32 chỉ xử lý `id` mới và phản hồi `{id, status}`.

Trong demo chưa có cảm biến presence, người vận hành nhấn `Space` hoặc gọi API để chụp đúng một lần. Khi lắp băng tải, nên thêm cảm biến quang/IR làm trigger; không nên inference liên tục rồi điều khiển chỉ bằng cooldown vì có thể xử lý một quả nhiều lần.

## Tiêu chí trước khi chạy băng tải

- Test macro-F1 và recall từng lớp đạt mục tiêu đã đặt.
- Đo confusion matrix trên dữ liệu webcam thực tế.
- Kiểm tra latency từ trigger đến ACK ESP32.
- Kiểm tra `uncertain`, mất Serial, mất camera và restart service.
- Chốt ánh sáng, ROI, khoảng cách camera trước khi thu bộ test cuối.
