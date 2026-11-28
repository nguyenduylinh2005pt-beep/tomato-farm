# Apple Farm — Hệ thống Bán hàng & Quản lý Vận hành

Prototype hoàn chỉnh gồm **Storefront** (React + TypeScript), **Manager Console** (Dashboard, Đơn hàng, Kho & Giá, Băng chuyền, Tin nhắn, Trợ lý Manager AI, Cài đặt), **FastAPI Backend**, **SQLite** và **Mock Conveyor**.

---

## 1. Kiến trúc hệ thống

```text
┌───────────────────────────┐      /api/* (Vite Proxy)      ┌────────────────────────────┐
│  Frontend (React + Vite)  │ ────────────────────────────► │   FastAPI Backend (8000)   │
│  - Storefront: /          │                               │   - REST API + JWT HS256   │
│  - Manager:    /manager   │ ◄──────────────────────────── │   - Gemini Customer/Mgr AI │
└───────────────────────────┘   JSON / action_proposals     └─────────────┬──────────────┘
                                                                          │ SQLAlchemy
┌───────────────────────────┐   POST /api/sorting-events                  ▼
│  mock_conveyor.py         │ ────────────────────────────► ┌────────────────────────────┐
│  (Giả lập băng chuyền)    │   X-Conveyor-Token            │   SQLite (apple_farm.db)   │
└───────────────────────────┘                               └────────────────────────────┘
```

*(Chế độ Production 1 cổng: đặt `APPLE_SERVE_FRONTEND=1`, FastAPI phục vụ trực tiếp `frontend/dist` trên cổng `8000`.)*

---

## 2. Yêu cầu cài đặt

- **Python** 3.10+ (khuyên dùng môi trường conda `apple_web`)
- **Node.js** >= 20 và **npm**

```powershell
# 1. Cài dependencies Python
conda activate apple_web
cd E:\HocTap\Doan2\Web_apple
pip install -r requirements.txt

# 2. Cài dependencies Frontend
cd frontend
npm install
```

---

## 3. Biến môi trường

Copy `.env.example` thành `.env` (không commit `.env` lên Git):

| Biến | Mô tả | Mặc định / Ghi chú |
|---|---|---|
| `APPLE_MANAGER_PASSWORD` | Mật khẩu đăng nhập `/manager/login` | `run_all.bat` tự sinh nếu chưa đặt |
| `APPLE_JWT_SECRET` | Chuỗi bí mật ký JWT HS256 (≥ 32 ký tự) | Bắt buộc; `run_all.bat` tự sinh |
| `APPLE_CONVEYOR_TOKEN` | Token cho `POST /api/sorting-events` | `run_all.bat` tự sinh |
| `GEMINI_API_KEY` | API key cho Customer AI & Manager AI | Cần đặt để dùng AI chat |
| `GEMINI_MODEL` | Model Gemini | `gemini-3.5-flash-lite` |
| `APPLE_CORS_ORIGINS` | Danh sách origin cho phép CORS | `http://localhost:5173,...` |
| `APPLE_TIMEZONE` | Múi giờ thống kê backend | `Asia/Bangkok` |
| `APPLE_DATABASE_PATH` | Đường dẫn file SQLite | `apple_farm.db` |
| `APPLE_SERVE_FRONTEND` | `1` để FastAPI phục vụ `frontend/dist` | `0` |

---

## 4. Cách chạy

### Chế độ Dev (2 cổng: Frontend `5173` + Backend `8000`)
```cmd
cd /d E:\HocTap\Doan2\Web_apple
set GEMINI_API_KEY=KEY_CUA_BAN
run_all.bat
```
- **Storefront:** `http://localhost:5173`
- **Manager:** `http://localhost:5173/manager`
- **API Docs:** `http://127.0.0.1:8000/docs`
- **Mật khẩu Manager demo:** Nếu không đặt `APPLE_MANAGER_PASSWORD`, `run_all.bat` sẽ sinh mật khẩu ngẫu nhiên và in ra dòng `Temporary Manager login password: ...` ngay trên màn hình console.

### Chế độ Production Demo (1 cổng `8000`)
```cmd
cd /d E:\HocTap\Doan2\Web_apple
set GEMINI_API_KEY=KEY_CUA_BAN
run_prod.bat
```
Truy cập cùng một địa chỉ `http://127.0.0.1:8000` (Storefront `/`, Manager `/manager`, API `/docs`).

---

## 5. Dữ liệu mẫu (Seed) & Kiểm thử

```powershell
# Tạo dữ liệu mẫu (chỉ chạy khi DB chưa có đơn hàng / sự kiện / tồn kho)
python seed_demo.py

# Test Backend (13 integration tests trên SQLite tạm)
python -m unittest tests/test_stage0.py -v

# Test, Lint & Build Frontend
cd frontend
npm run lint
npm test
npm run build
```

---

## 6. Danh sách Route Frontend

- **Storefront (công khai):**
  - `/` — Trang chủ & danh mục táo
  - `/products/:grade` — Chi tiết sản phẩm
  - `/checkout` — Đặt hàng nhiều dòng (`draft`)
  - `/order-success/:id` — Xác nhận tiếp nhận đơn & mã tra cứu
  - `/orders/lookup` — Tra cứu đơn theo mã đơn + SĐT & timeline
  - `/dev/components` — Trang xem trước bộ Design System
- **Manager (bảo vệ bằng JWT):**
  - `/manager/login` — Đăng nhập
  - `/manager` — Tổng quan KPI & biểu đồ
  - `/manager/orders` — Quản lý đơn hàng, lọc, xác nhận/hủy trừ & hoàn kho
  - `/manager/inventory` — Tồn kho, sửa giá, lịch sử giá
  - `/manager/conveyor` — Luồng sự kiện băng chuyền trực tiếp
  - `/manager/messages` — Hộp thư hỗ trợ khách hàng
  - `/manager/settings` — Ngưỡng cảnh báo tồn kho & phiên đăng nhập

---

## 7. Tài liệu API & Giới hạn đã biết

- Xem chi tiết toàn bộ endpoint tại [API.md](API.md).
- **Giới hạn của bản prototype:**
  1. **Rate limiter nằm trong RAM** của một tiến trình API (reset khi restart; production nhiều worker cần Redis).
  2. **Tra cứu đơn hàng** hiện chỉ kiểm tra mã đơn + SĐT, chưa có xác thực OTP.
  3. **Lịch sử chat AI** nằm trong RAM tiến trình FastAPI (mất ngữ cảnh khi restart backend); chỉ hộp thư khách–nhân viên lưu bền vững trong SQLite.
  4. **Ảnh sản phẩm** dùng bộ SVG cục bộ trong `frontend/src/assets/`, chưa lưu URL ảnh trong DB.
  5. `legacy/` là bản Streamlit cũ, không còn hỗ trợ và không chạy được sau khi tắt token cũ.
