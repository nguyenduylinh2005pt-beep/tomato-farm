# Apple Farm API Reference

Backend chạy mặc định tại `http://127.0.0.1:8000` (Swagger UI tại `/docs`).

## Xác thực & Bảo mật

| Nhóm route | Cơ chế xác thực | Ghi chú |
|---|---|---|
| Công khai (`health`, `inventory`, `POST /api/orders`, `lookup`, `chat/customer`) | Không cần token | `lookup` giới hạn 5 lần / 10 phút / IP + SĐT |
| Customer Inbox (`GET .../messages`, `GET .../unread`) | Header `X-Conversation-Session: <session_id>` | `session_id` dài tối thiểu 16 ký tự |
| Băng chuyền (`POST /api/sorting-events`) | Header `X-Conveyor-Token: <token>` | So khớp bằng `APPLE_CONVEYOR_TOKEN` |
| Toàn bộ route Manager (`/api/manager/*`, `orders/{id}/confirm|cancel`, `PUT /price`, `price-history`, `GET /api/orders`, `GET /api/sorting-events`, `POST /api/chat/manager`) | `Authorization: Bearer <JWT>` (HS256, 8 giờ) | Trả `401` nếu thiếu, giả hoặc hết hạn |

## Danh sách Endpoint

### 1. Hệ thống, Kho & Băng chuyền
- `GET /api/health` → `{"status":"ok"}`
- `GET /api/inventory` → Danh sách `[{"id", "grade", "stock_kg", "price_per_kg"}]`
- `POST /api/sorting-events` *(Conveyor token)* → Body `{"event_id","grade","weight_kg","timestamp"}`. Trả `201` (mới), `200 duplicate:true` (lặp cùng payload), `409` (trùng `event_id` khác payload).
- `GET /api/sorting-events?limit=100` *(Manager)* → Danh sách sự kiện phân loại mới nhất.

### 2. Đăng nhập & Đơn hàng
- `POST /api/auth/manager/login` → Body `{"password":"..."}` (rate limit 10 lần/15 phút/IP) → `{"access_token","token_type":"bearer","expires_in":28800}`.
- `POST /api/orders` → Tạo đơn `draft` (không giữ/trừ kho). Hỗ trợ nhiều dòng `items: [{"grade","quantity_kg"}]` (hoặc legacy `grade_ordered`, `quantity_kg`), kèm `customer_phone`, `customer_name`, `address`, `note`.
- `GET /api/orders?status=draft&limit=200` *(Manager, legacy)*
- `GET /api/manager/orders?page=1&page_size=20&status=&q=&date_from=&date_to=` *(Manager)* → Phân trang server-side.
- `GET /api/manager/orders/{order_id}` *(Manager)* → Chi tiết đơn + `items` + `status_history`.
- `POST /api/orders/{order_id}/confirm` *(Manager)* → Trừ kho nguyên tử & snapshot giá vào `order_items`. Trả `409` nếu thiếu hàng; idempotent (`already_done:true`).
- `POST /api/orders/{order_id}/cancel` *(Manager)* → Hủy đơn; nếu đơn đã `confirmed` thì hoàn kho đúng một lần.
- `POST /api/customer/orders/lookup` → Body `{"order_id":12,"customer_phone":"0901234567"}` → trả `404` chung nếu không khớp, `429` nếu vượt 5 lần/10 phút.

### 3. Giá, Báo cáo & Cài đặt
- `PUT /api/inventory/{grade}/price` *(Manager)* → Body `{"new_price":52000}`, ghi lịch sử vào `price_changes`.
- `GET /api/inventory/{grade}/price-history?limit=50` *(Manager)*
- `GET /api/manager/summary?day=YYYY-MM-DD` *(Manager)* → `revenue_vnd`, `orders_today`, `draft_orders`, `low_stock_count`, `low_stock_threshold_kg`, `low_stock_items`.
- `GET /api/manager/analytics/revenue?days=30` *(Manager)* → Chuỗi doanh thu theo ngày.
- `GET /api/manager/settings` & `PUT /api/manager/settings` *(Manager)* → `{"low_stock_threshold_kg":20.0}` (`> 0` và `<= 100000`).

### 4. Hộp thư hỗ trợ (Customer ↔ Manager)
- `POST /api/customer/conversations` → Body `{"session_id":"...","customer_phone":"..."}` (`customer_phone` tùy chọn).
- `POST /api/customer/conversations/{id}/messages` → Body `{"session_id":"...","body":"..."}`. Trả `409` nếu hội thoại đã `resolved`.
- `GET /api/customer/conversations/{id}/messages` *(Header `X-Conversation-Session`)* → Đánh dấu tin Manager là `read`.
- `GET /api/customer/conversations/{id}/unread` *(Header `X-Conversation-Session`)* → `{"unread_count": N}`.
- `GET /api/manager/conversations?status=open&page=1&page_size=20&q=` *(Manager)*
- `GET /api/manager/conversations/{id}/messages` *(Manager)* → Đánh dấu tin khách là `read`.
- `POST /api/manager/conversations/{id}/reply` *(Manager)* → Body `{"body":"..."}`.
- `PATCH /api/manager/conversations/{id}` *(Manager)* → Body `{"status":"open" | "resolved"}`.
- `GET /api/manager/messages/unread-count` *(Manager)*

### 5. AI Agent Chat
- `POST /api/chat/customer` → Body `{"session_id":"...","message":"..."}` → `{"session_id","text","answer","cards":[...],"action_proposal":null}` (không trả `action_proposals`).
- `POST /api/chat/manager` *(Manager)* → Body `{"session_id":"...","message":"..."}`:
  ```json
  {
    "session_id": "manager-session-123456789",
    "text": "Tôi đã tạo đề xuất duyệt đơn hàng số 3 và đơn hàng số 1...",
    "answer": "Tôi đã tạo đề xuất duyệt đơn hàng số 3 và đơn hàng số 1...",
    "cards": [],
    "action_proposal": {"type": "confirm_order", "order_id": 3, "confirmation_required": true},
    "action_proposals": [
      {"type": "confirm_order", "order_id": 3, "confirmation_required": true},
      {"type": "confirm_order", "order_id": 1, "confirmation_required": true}
    ]
  }
  ```
  - `action_proposals` là nguồn chính (tối đa 5 đề xuất mỗi lượt, đã qua kiểm tra DB và loại trùng); `action_proposal` giữ phần tử đầu để tương thích client cũ.
  - Đề xuất **không bao giờ tự ghi DB**; UI chỉ gọi API ghi sau khi Manager bấm xác nhận.
