# Giao thức phân loại

Mỗi message là một JSON object UTF-8 trên một dòng (`\n`), baud rate mặc định 115200.

PC gửi:

```json
{"id": 42, "class": "semi_ripe", "confidence": 0.93}
```

ESP32 phản hồi:

```json
{"id": 42, "status": "accepted"}
```

Ba giá trị `class` hợp lệ: `unripe`, `semi_ripe`, `fully_ripe`. `confidence` nằm trong `[0, 1]`.

PC chỉ gửi khi confidence đạt ngưỡng. ESP32 ghi nhớ `id` gần nhất để không kích hoạt cơ cấu lần thứ hai nếu cùng message được gửi lại. Nếu message sai định dạng, phản hồi `status: invalid`.
