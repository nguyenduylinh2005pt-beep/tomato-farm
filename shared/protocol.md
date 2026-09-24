# Giao thuc phan loai

Khi laptop chay inference, moi thong diep ket qua co the dung JSON ngan gon:

```json
{"id": 42, "class": "semi_ripe", "confidence": 0.93}
```

ESP32 phan hoi:

```json
{"id": 42, "status": "accepted"}
```

Can dung `id` de tranh servo xu ly lap mot qua khi mang Wi-Fi gui lai goi tin.

