# Doan2 — Hệ thống Phân loại Cà chua & Web Bán hàng / Quản lý Kho

Hệ thống tích hợp hoàn chỉnh từ **Camera + AI + Băng chuyền ESP32** đến **Web Storefront & Manager Dashboard + Gemini AI**.

## Kiến trúc tổng thể

```text
Webcam + E18 + ESP32 (Phan_ben_hardware/doan2/doan2/dashboard_chinh_thuc.py)
   │  (Phân loại: ripe->Grade_1, unripe->Grade_2, old->Grade_3; quy ước 0.15 kg/quả)
   ▼  POST /api/sorting-events (X-Conveyor-Token)
FastAPI Backend + SQLite + Gemini AI (Web_apple/main.py)
   │  /api/*
   ▼
React + TypeScript Web (Web_apple/frontend)
   ├── Storefront: http://localhost:5173
   └── Manager:    http://localhost:5173/manager
```

*(Khi demo không có mạch ESP32/Webcam, dùng `Web_apple/mock_conveyor.py` để giả lập băng chuyền.)*

## Cách chạy nhanh

### 1. Chạy với Hardware thật (Webcam + ESP32)
```cmd
cd /d E:\HocTap\Doan2\Web_apple
set GEMINI_API_KEY=KEY_CUA_BAN
set TOMATO_SERIAL_PORT=COM6
run_with_hardware.bat
```

### 2. Chạy demo giả lập (không cần cắm mạch)
```cmd
cd /d E:\HocTap\Doan2\Web_apple
set GEMINI_API_KEY=KEY_CUA_BAN
run_all.bat
```

### 3. Chạy Production 1 cổng (`http://127.0.0.1:8000`)
```cmd
cd /d E:\HocTap\Doan2\Web_apple
set GEMINI_API_KEY=KEY_CUA_BAN
run_prod.bat
```

## Cấu trúc thư mục chính
- `Web_apple/`: FastAPI Backend, SQLite (`apple_farm.db`), React Frontend (`frontend/`), tests (`tests/test_stage0.py`), tài liệu chi tiết tại [Web_apple/README.md](Web_apple/README.md) và [Web_apple/API.md](Web_apple/API.md).
- `Phan_ben_hardware/doan2/doan2/`: Phần cứng + model Keras (`tomato_model.keras`, `tomato_labels.json`, `dashboard_chinh_thuc.py`).
- `ai/`, `firmware/`, `shared/`, `docs/`: Pipeline huấn luyện ONNX Runtime & giao thức JSON tham khảo.
