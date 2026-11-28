# Doan2 — Hệ thống Phân loại Cà chua AI + ESP32 & Web Bán hàng / Quản lý Kho

Dự án tích hợp hoàn chỉnh hai phần:
1. **Phần cứng & AI (`Phan_ben_hardware/doan2/doan2/`):** Webcam + cảm biến E18 + ESP32 + mô hình `tomato_model.keras` phân loại từng quả cà chua, điều khiển servo gạt vào khay và đẩy dữ liệu tồn kho theo thời gian thực lên Web.
2. **Hệ thống Web (`Web_apple/`):** FastAPI + SQLite + Gemini AI Agents + React/TypeScript (Storefront bán hàng cho khách, Manager Dashboard quản lý kho/đơn/băng chuyền/inbox/AI).

---

## 1. Kiến trúc & Quy ước đồng bộ Hardware ↔ Web

```text
Cảm biến E18 + ESP32  ──(USB Serial 115200: "DETECT")──►  dashboard_chinh_thuc.py (PC)
                                                               │  Soi camera 2s (~12 mẫu)
                                                               │  Chốt nhãn & gửi lại '1'..'4' về ESP32
                                                               ▼
                                                    POST /api/sorting-events
                                                    Header: X-Conveyor-Token
                                                               │
                                                               ▼
FastAPI + SQLite (cổng 8000)  ◄──(/api/* Vite Proxy)──  React Web (cổng 5173)
                                                         ├── Storefront: http://localhost:5173
                                                         └── Manager:    http://localhost:5173/manager
```

### Bảng ánh xạ nhãn từ Hardware sang Web
| Nhãn model Keras | Ký tự gửi ESP32 | Hành động phần cứng | Mã trên Web | Tên hiển thị trên Web | Khối lượng mặc định |
|---|---|---|---|---|---|
| `ripe` | `'1'` | Servo 1 (đẩy sau 3s) | `Grade_1` | Cà chua chín (Loại 1) | `0.15 kg/quả` |
| `unripe` | `'2'` | Servo 2 (đẩy sau 4s) | `Grade_2` | Cà chua xanh (Loại 2) | `0.15 kg/quả` |
| `old` | `'3'` | Servo 3 (đẩy sau 5s) | `Grade_3` | Cà chua già / Chế biến (Loại 3) | `0.15 kg/quả` |
| `damaged` | `'4'` | Đi thẳng (không đẩy) | *(Không nhập kho)* | Chỉ đếm trên màn hình OpenCV | — |

*(Khối lượng mỗi quả có thể đổi bằng tham số `--unit-kg` hoặc biến môi trường `TOMATO_UNIT_WEIGHT_KG`.)*

---

## 2. Yêu cầu cài đặt trên máy test Hardware

1. **Phần mềm cần có:**
   - **Python 3.10 – 3.12** (hoặc Miniconda/Anaconda)
   - **Node.js >= 20** và **npm**
   - **ESP32 đã nạp sẵn firmware** giao tiếp Serial `115200` baud:
     - Gửi `"DETECT\n"` lên PC khi cảm biến E18 phát hiện quả.
     - Nhận lệnh ký tự đơn từ PC: `'1'`, `'2'`, `'3'`, `'4'` (chốt phân loại), `'M'` (dừng soi thủ công), `'X'`/`'Y'`/`'Z'` (test servo 1/2/3), `'+'`/`'-'` (tăng/giảm tốc độ), `'P'` (dừng/chạy), `'C'` (check E18).

2. **Cài thư viện cho Web (`Web_apple/`):**
   ```powershell
   cd E:\HocTap\Doan2\Web_apple
   pip install -r requirements.txt

   cd frontend
   npm install
   ```

3. **Cài thư viện cho Hardware (`Phan_ben_hardware/doan2/doan2/`):**
   > **Lưu ý:** Có thể dùng chung hoặc tách riêng môi trường Python với Web. Tuyệt đối **không dùng** folder `.venv` cũ nếu clone từ máy khác về vì đường dẫn Python bị gắn cứng theo máy cũ.
   ```powershell
   pip install tensorflow opencv-python pyserial requests numpy
   ```

---

## 3. Kiểm tra cổng COM và Camera trước khi chạy

1. Cắm ESP32 và Webcam USB vào máy.
2. **Đóng Serial Monitor** trên Arduino IDE / VS Code / PlatformIO (nếu đang mở sẽ chiếm mất cổng COM).
3. Mở **Device Manager** → mục **Ports (COM & LPT)** để xem cổng của ESP32 (ví dụ `COM6` hoặc `COM3`).
4. Nếu dùng laptop có camera tích hợp + webcam rời, webcam rời thường là `--camera 1` (camera mặc định là `0`).

---

## 4. Hướng dẫn chạy & Test tích hợp Hardware + Web

### Cách A: Chạy bằng 1 lệnh (`run_with_hardware.bat`)
Mở PowerShell / CMD (đã kích hoạt môi trường Python), sửa các biến phù hợp với máy bạn rồi chạy:

```powershell
cd E:\HocTap\Doan2\Web_apple

# Bắt buộc nếu muốn test luôn tính năng AI Chat trên Web
$env:GEMINI_API_KEY = "PASTE_GEMINI_KEY_CUA_BAN"

# Cấu hình phần cứng theo máy bạn
$env:TOMATO_SERIAL_PORT = "COM6"
$env:TOMATO_CAM_INDEX = "0"
$env:TOMATO_UNIT_WEIGHT_KG = "0.15"

# Đường dẫn python.exe có cài tensorflow, cv2, pyserial, requests
$env:TOMATO_HW_PYTHON = "python"

# (Tùy chọn) Đặt sẵn mật khẩu đăng nhập /manager/login cho dễ nhớ
$env:APPLE_MANAGER_PASSWORD = "mat-khau-demo"

.\run_with_hardware.bat
```

Script sẽ mở 3 cửa sổ:
- **Backend API:** `http://127.0.0.1:8000` (Swagger: `http://127.0.0.1:8000/docs`)
- **Frontend Web:** `http://localhost:5173` (Manager: `http://localhost:5173/manager`)
- **Hardware Dashboard (OpenCV):** tự kết nối `COM6`, Webcam và tự đồng bộ token `APPLE_CONVEYOR_TOKEN` với Backend.

---

### Cách B: Chạy tách 3 Terminal thủ công (dễ xem log khi debug mạch)

**Terminal 1 — Backend API:**
```powershell
cd E:\HocTap\Doan2\Web_apple
$env:APPLE_MANAGER_PASSWORD = "mat-khau-demo"
$env:APPLE_JWT_SECRET = "chuoi-bi-mat-it-nhat-32-ky-tu-de-ky-jwt"
$env:APPLE_CONVEYOR_TOKEN = "conveyor-token-test"
$env:GEMINI_API_KEY = "PASTE_GEMINI_KEY_CUA_BAN"   # tùy chọn

# (Khuyên dùng lần đầu nếu muốn có sẵn giá bán mẫu thay vì 0đ/kg)
python seed_demo.py

python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — Frontend Web:**
```powershell
cd E:\HocTap\Doan2\Web_apple\frontend
npm run dev
```

**Terminal 3 — Hardware Dashboard:**
```powershell
cd E:\HocTap\Doan2\Phan_ben_hardware\doan2\doan2
python dashboard_chinh_thuc.py `
  --serial-port COM6 `
  --camera 0 `
  --api-url http://127.0.0.1:8000 `
  --conveyor-token conveyor-token-test `
  --unit-kg 0.15 `
  --min-conf 55
```

---

### Cách C: Chạy Web và Hardware trên 2 máy khác nhau (cùng mạng Wi-Fi / LAN)

Nếu 1 bạn chạy **Web (Backend + Frontend)** trên máy A và 1 bạn cắm **mạch + Webcam** trên máy B:

1. **Trên máy A (chạy Web):**
   - Xem IP LAN của máy A bằng lệnh `ipconfig` (dòng `IPv4 Address`, ví dụ `192.168.1.15`).
   - Chạy Backend với `--host 0.0.0.0` để các máy khác trong LAN gọi vào được (nhớ bấm **Allow access** nếu Windows Firewall hỏi, hoặc mở inbound TCP port `8000`):
     ```powershell
     python -m uvicorn main:app --host 0.0.0.0 --port 8000
     ```
2. **Trên máy B (chạy Hardware):**
   - Trỏ `--api-url` về **IP LAN của máy A** (thay cho `127.0.0.1`), và dùng đúng `--conveyor-token` giống máy A:
     ```powershell
     cd E:\HocTap\Doan2\Phan_ben_hardware\doan2\doan2
     python dashboard_chinh_thuc.py `
       --serial-port COM6 `
       --camera 0 `
       --api-url http://192.168.1.15:8000 `
       --conveyor-token conveyor-token-test `
       --unit-kg 0.15 `
       --min-conf 55
     ```

---

## 5. Checklist kiểm tra khi test trực tiếp với băng chuyền

1. **Kiểm tra kết nối ban đầu trên cửa sổ OpenCV:**
   - Góc trên phải hiện `ESP32: DA KET NOI (COM6)` màu xanh lá.
   - Dòng thứ 3 hiện `WEB: CHUA GUI` (nếu hiện `WEB: CHUA CO TOKEN` là bạn quên truyền `--conveyor-token`).
2. **Test bằng tay trước (không cần thả quả):**
   - Bấm **`SPACE`** trên cửa sổ OpenCV: giả lập cảm biến E18 dừng băng chuyền soi 2 giây.
   - Sau 2 giây (nếu độ tin cậy `>= 55%`), màn hình sẽ báo `DA CHOT NHAN` và dòng log web chuyển thành:
     `WEB OK: Grade_1 (+0.15kg -> ...kg)`
   - Bấm **`1` / `2` / `3`** để test đẩy ngay Servo 1, 2, 3; **`+` / `-`** chỉnh tốc độ; **`P`** dừng/chạy; **`C`** kiểm tra E18; **`R`** reset bộ đếm; **`Q`** thoát.
3. **Kiểm tra dữ liệu nhảy lên Web:**
   - Mở `http://localhost:5173/manager/login` → đăng nhập bằng `APPLE_MANAGER_PASSWORD` (`mat-khau-demo`).
   - Vào mục **Băng chuyền** (`/manager/conveyor`):
     - Trạng thái hiện **"Đang chạy"** (nếu vừa có sự kiện trong vòng 60 giây).
     - Bảng lịch sử tự cập nhật `event_id` mới có nhãn **`mới`** sau tối đa 6 giây.
   - Vào mục **Kho & Sản phẩm** (`/manager/inventory`) hoặc **Storefront** (`http://localhost:5173`):
     - Kiểm tra tồn kho `Grade_1` / `Grade_2` / `Grade_3` đã tăng đúng `+0.15 kg` mỗi quả đạt.
     - *(Lưu ý: nếu dùng DB mới chưa chạy `seed_demo.py`, giá bán mặc định là `0đ/kg`; hãy vào **Kho & Sản phẩm → Sửa giá** để đặt giá cho từng loại cà chua.)*

---

## 6. Xử lý lỗi thường gặp khi test Hardware

| Triệu chứng | Nguyên nhân | Cách khắc phục |
|---|---|---|
| `ESP32: CHUA KET NOI (OFFLINE)` | Sai cổng COM hoặc đang mở Serial Monitor | Đóng Arduino/VS Code Serial Monitor; xem lại COM trong Device Manager rồi truyền `--serial-port COMx` |
| `Khong doc duoc hinh anh tu Webcam!` | Sai camera index hoặc app khác đang dùng cam | Đóng app camera khác, thử truyền `--camera 1` |
| `WEB: CHUA CO TOKEN` hoặc `WEB LOI 401` | Thiếu hoặc sai `--conveyor-token` | Đảm bảo `--conveyor-token` giống hệt `APPLE_CONVEYOR_TOKEN` của Backend |
| `WEB: MAT KET NOI` | Backend cổng `8000` chưa bật | Kiểm tra Terminal 1 xem `uvicorn` đã chạy chưa |
| `BO QUA: Tin cay thap` | Nền trống hoặc ánh sáng yếu | Đặt quả vào giữa khung ROI, tăng sáng hoặc giảm `--min-conf 45` |

---

## 7. Các chế độ chạy khác & Kiểm thử tự động

- **Chạy demo giả lập (không cần cắm mạch ESP32/Webcam):**
  ```cmd
  cd /d E:\HocTap\Doan2\Web_apple
  run_all.bat
  ```
- **Chạy chế độ Production 1 cổng (`http://127.0.0.1:8000`):**
  ```cmd
  cd /d E:\HocTap\Doan2\Web_apple
  run_prod.bat
  ```
- **Chạy bộ test tự động:**
  ```powershell
  # Backend (14 integration tests)
  cd E:\HocTap\Doan2\Web_apple
  python -m unittest tests/test_stage0.py -v

  # Frontend (lint + 7 unit tests + typecheck & build)
  cd E:\HocTap\Doan2\Web_apple\frontend
  npm run lint && npm test && npm run build
  ```

---

## 8. Cấu trúc thư mục
- `Phan_ben_hardware/doan2/doan2/`: Code chạy mạch thực tế (`dashboard_chinh_thuc.py`, `tomato_model.keras`, `tomato_labels.json`).
- `Web_apple/`: Backend FastAPI (`main.py`, `models.py`, `services.py`, `agent_tools.py`), Frontend React (`frontend/`), scripts chạy (`run_with_hardware.bat`, `run_all.bat`, `run_prod.bat`), tài liệu chi tiết tại [Web_apple/README.md](Web_apple/README.md) và [Web_apple/API.md](Web_apple/API.md).
- `ai/`, `firmware/`, `shared/`, `docs/`: Pipeline huấn luyện ONNX Runtime & giao thức JSON tham khảo.
