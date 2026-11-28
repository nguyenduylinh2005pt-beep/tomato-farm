# Giai đoạn 0 — API backend và kiểm thử

Các API dưới đây chạy trên `http://127.0.0.1:8000`. Manager login dùng `APPLE_MANAGER_PASSWORD`; Manager JWT hết hạn sau 8 giờ. Các route Manager vẫn chấp nhận `X-Manager-Token` cũ để Streamlit hiện tại không hỏng. `POST /api/customer/orders/lookup` giới hạn 5 lần/10 phút theo IP + SĐT; bộ đếm hiện nằm trong RAM một tiến trình và reset khi API khởi động lại.

Chạy bằng PowerShell sau khi vào thư mục dự án:

```powershell
$env:APPLE_MANAGER_PASSWORD = "mat-khau-demo"
$env:APPLE_JWT_SECRET = "chuoi-bi-mat-it-nhat-32-ky-tu-de-ky-jwt"
$env:APPLE_MANAGER_TOKEN = "legacy-token-neu-can-giu-streamlit"
$env:APPLE_CONVEYOR_TOKEN = "conveyor-token"
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Login lấy JWT để dùng cho các lệnh Manager:

```powershell
$BASE = "http://127.0.0.1:8000"
$JWT = (curl.exe -s -X POST "$BASE/api/auth/manager/login" -H "Content-Type: application/json" -d '{"password":"mat-khau-demo"}' | ConvertFrom-Json).access_token
```

Mẫu dưới dùng cú pháp PowerShell và `curl.exe`. Thay `ID_DON`, `ID_HOI_THOAI`, `SESSION_UUID` bằng giá trị trả về từ các bước trước.

## Health, kho và băng chuyền

### `GET /api/health` — công khai

```powershell
curl.exe -s "$BASE/api/health"
```

Response: `{"status":"ok"}`.

### `GET /api/inventory` — công khai

```powershell
curl.exe -s "$BASE/api/inventory"
```

Response: `[ {"id":1,"grade":"Grade_1","stock_kg":25.0,"price_per_kg":48000.0} ]` (thực tế trả đủ các grade đã có).

### `POST /api/sorting-events` — Conveyor token

Request:

```powershell
curl.exe -s -X POST "$BASE/api/sorting-events" -H "X-Conveyor-Token: conveyor-token" -H "Content-Type: application/json" -d '{"event_id":"evt-demo-01","grade":"Grade_1","weight_kg":2.5,"timestamp":"2026-11-27T10:00:00+07:00"}'
```

Response mới: `{"event_id":"evt-demo-01","grade":"Grade_1","weight_kg":2.5,"timestamp":"2026-11-27T03:00:00+00:00","duplicate":false,"current_stock_kg":27.5}`. Gửi lại payload tương đương trả HTTP 200 và `duplicate:true`; dùng lại ID với payload khác trả 409.

### `GET /api/sorting-events?limit=100` — Manager JWT

```powershell
curl.exe -s "$BASE/api/sorting-events?limit=100" -H "Authorization: Bearer $JWT"
```

Response: `[ {"event_id":"evt-demo-01","grade":"Grade_1","weight_kg":2.5,"timestamp":"2026-11-27T03:00:00+00:00"} ]`.

## Đăng nhập và đơn hàng

### `POST /api/auth/manager/login` — công khai, giới hạn 10 lần/15 phút/IP

Request: `{"password":"mat-khau-demo"}`.

```powershell
curl.exe -s -X POST "$BASE/api/auth/manager/login" -H "Content-Type: application/json" -d '{"password":"mat-khau-demo"}'
```

Response: `{"access_token":"<JWT>","token_type":"bearer","expires_in":28800}`. Sai mật khẩu trả 401.

### `POST /api/orders` — công khai, tạo draft

Request nhiều dòng:

```powershell
curl.exe -s -X POST "$BASE/api/orders" -H "Content-Type: application/json" -d '{"customer_phone":"0901234567","customer_name":"Nguyen An","address":"12 Duong Mau","note":"Giao buoi sang","items":[{"grade":"Grade_1","quantity_kg":2},{"grade":"Grade_2","quantity_kg":3}]}'
```

Response rút gọn: `{"id":12,"customer_phone":"0901234567","status":"draft","items":[{"grade":"Grade_1","quantity_kg":2.0,"price_per_kg":0.0},{"grade":"Grade_2","quantity_kg":3.0,"price_per_kg":0.0}],"status_history":[{"status":"draft",...}]}`. Draft không kiểm tra/giữ/trừ tồn.

Định dạng cũ một dòng vẫn dùng được: `{"customer_phone":"0901234567","grade_ordered":"Grade_1","quantity_kg":2}`.

### `GET /api/orders?status=draft&limit=200` — Manager JWT, tương thích API cũ

```powershell
curl.exe -s "$BASE/api/orders?status=draft&limit=200" -H "Authorization: Bearer $JWT"
```

Response là danh sách các đơn, vẫn có `grade_ordered`, `quantity_kg`, đồng thời thêm `items` và thông tin liên hệ.

### `GET /api/manager/orders?page=1&page_size=20&status=draft&q=090&date_from=2026-11-01&date_to=2026-11-30` — Manager JWT

```powershell
curl.exe -s "$BASE/api/manager/orders?page=1&page_size=20&status=draft&q=090" -H "Authorization: Bearer $JWT"
```

Response: `{"items":[...],"page":1,"page_size":20,"total":3,"pages":1}`. `q` tìm mã đơn, SĐT hoặc tên khách; ngày lọc theo múi giờ Asia/Bangkok.

### `GET /api/manager/orders/{order_id}` — Manager JWT

```powershell
curl.exe -s "$BASE/api/manager/orders/12" -H "Authorization: Bearer $JWT"
```

Response là một đơn có `items`, địa chỉ/ghi chú, tổng giá trị và `status_history`.

### `POST /api/orders/{order_id}/confirm` — Manager JWT

```powershell
curl.exe -s -X POST "$BASE/api/orders/12/confirm" -H "Authorization: Bearer $JWT"
```

Response: `{"order":{..."status":"confirmed","status_history":[...]},"already_done":false,"message":"Đã xác nhận đơn và trừ kho."}`. Hết hàng trả 409, không đổi trạng thái hay trừ một phần.

### `POST /api/orders/{order_id}/cancel` — Manager JWT

```powershell
curl.exe -s -X POST "$BASE/api/orders/12/cancel" -H "Authorization: Bearer $JWT"
```

Response tương tự confirm. Hủy draft chỉ đổi trạng thái; hủy confirmed hoàn các dòng hàng; gọi lặp không hoàn lần hai.

### `POST /api/customer/orders/lookup` — công khai, có rate limit

Request: `{"order_id":12,"customer_phone":"0901234567"}`.

```powershell
curl.exe -s -X POST "$BASE/api/customer/orders/lookup" -H "Content-Type: application/json" -d '{"order_id":12,"customer_phone":"0901234567"}'
```

Response: `{"order":{..."id":12,"status":"confirmed","items":[...],"status_history":[...]}}`. Mã đơn hoặc SĐT không khớp đều trả cùng 404.

## Giá, báo cáo và cài đặt

### `PUT /api/inventory/{grade}/price` — Manager JWT

```powershell
curl.exe -s -X PUT "$BASE/api/inventory/Grade_1/price" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"new_price":52000}'
```

Response: `{"grade":"Grade_1","price_per_kg":52000.0}`. Mỗi lần giá thực sự đổi sẽ thêm một bản ghi lịch sử.

### `GET /api/inventory/{grade}/price-history?limit=50` — Manager JWT

```powershell
curl.exe -s "$BASE/api/inventory/Grade_1/price-history?limit=50" -H "Authorization: Bearer $JWT"
```

Response: `[ {"id":1,"grade":"Grade_1","old_price":48000.0,"new_price":52000.0,"changed_at":"...","changed_by":"manager"} ]`.

### `GET /api/manager/summary?day=2026-11-27` — Manager JWT

```powershell
curl.exe -s "$BASE/api/manager/summary?day=2026-11-27" -H "Authorization: Bearer $JWT"
```

Response gồm `revenue_vnd`, `orders_today`, `draft_orders`, `low_stock_count`, `low_stock_threshold_kg`, `low_stock_items`.

### `GET /api/manager/analytics/revenue?days=30` — Manager JWT

```powershell
curl.exe -s "$BASE/api/manager/analytics/revenue?days=30" -H "Authorization: Bearer $JWT"
```

Response: `{"days":30,"currency":"VND","series":[{"date":"2026-11-27","revenue_vnd":196000.0},...]}`.

### `GET /api/manager/settings` và `PUT /api/manager/settings` — Manager JWT

```powershell
curl.exe -s "$BASE/api/manager/settings" -H "Authorization: Bearer $JWT"
curl.exe -s -X PUT "$BASE/api/manager/settings" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"low_stock_threshold_kg":15}'
```

Response GET/PUT: `{"low_stock_threshold_kg":15.0}`.

## Nhắn tin với cửa hàng

`SESSION_UUID` phải là chuỗi khó đoán (frontend nên tạo UUID và lưu theo phiên). Manager routes cần JWT.

### `POST /api/customer/conversations` — tạo hội thoại

```powershell
curl.exe -s -X POST "$BASE/api/customer/conversations" -H "Content-Type: application/json" -d '{"session_id":"customer-session-123456789","customer_phone":"0901234567"}'
```

Response: `{"id":5,"session_id":"customer-session-123456789","customer_phone":"0901234567","status":"open","created_at":"..."}`.

### `POST /api/customer/conversations/{id}/messages` — gửi tin

```powershell
curl.exe -s -X POST "$BASE/api/customer/conversations/5/messages" -H "Content-Type: application/json" -d '{"session_id":"customer-session-123456789","body":"Toi muon hoi don hang"}'
```

Response: `{"id":18,"conversation_id":5,"sender":"customer","body":"...","status":"sent","created_at":"...","read_at":null}`.

### `GET /api/customer/conversations/{id}/messages` và `GET /api/customer/conversations/{id}/unread`

```powershell
curl.exe -s "$BASE/api/customer/conversations/5/messages" -H "X-Conversation-Session: customer-session-123456789"
curl.exe -s "$BASE/api/customer/conversations/5/unread" -H "X-Conversation-Session: customer-session-123456789"
```

Response lần lượt gồm danh sách `messages`, hoặc `{"unread_count":1}`. Đọc messages sẽ đánh dấu trả lời từ Manager là đã đọc.

### `GET /api/manager/conversations?status=open&page=1&page_size=20&q=090` — Manager JWT

```powershell
curl.exe -s "$BASE/api/manager/conversations?status=open&page=1&page_size=20" -H "Authorization: Bearer $JWT"
```

Response: `{"items":[{"id":5,"customer_phone":"0901234567","status":"open","unread_count":1,"last_message":"..."}],"page":1,"page_size":20,"total":1,"unread_total":1}`.

### `GET /api/manager/conversations/{id}/messages`, `POST /api/manager/conversations/{id}/reply`, `PATCH /api/manager/conversations/{id}` — Manager JWT

```powershell
curl.exe -s "$BASE/api/manager/conversations/5/messages" -H "Authorization: Bearer $JWT"
curl.exe -s -X POST "$BASE/api/manager/conversations/5/reply" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"body":"Shop se lien he trong hom nay"}'
curl.exe -s -X PATCH "$BASE/api/manager/conversations/5" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"status":"resolved"}'
```

GET trả `{"conversation_id":5,"messages":[...]}` và đánh dấu tin khách là `read`. POST trả một message `sender:"manager"`; tin khách gần nhất đổi thành `replied`. PATCH nhận `open` hoặc `resolved`.

### `GET /api/manager/messages/unread-count` — Manager JWT

```powershell
curl.exe -s "$BASE/api/manager/messages/unread-count" -H "Authorization: Bearer $JWT"
```

Response: `{"unread_count":1}`.

## Agent chat

### `POST /api/chat/customer` — Customer Agent

```powershell
curl.exe -s -X POST "$BASE/api/chat/customer" -H "Content-Type: application/json" -d '{"session_id":"customer-session-123456789","message":"Grade_1 con bao nhieu kg?"}'
```

Response: `{"session_id":"...","text":"...","answer":"...","cards":[{"type":"product","data":{"grade":"Grade_1","stock_kg":...}}],"action_proposal":null}`. `answer` được giữ để tương thích client Streamlit cũ.

### `POST /api/chat/manager` — Manager JWT

```powershell
curl.exe -s -X POST "$BASE/api/chat/manager" -H "Authorization: Bearer $JWT" -H "Content-Type: application/json" -d '{"session_id":"manager-session-123456789","message":"Duyet don so 12"}'
```

Response khi có thao tác: `{"text":"...","cards":[],"action_proposals":[{"type":"confirm_order","order_id":12,"confirmation_required":true}],"action_proposal":{"type":"confirm_order","order_id":12,"confirmation_required":true}}`. `action_proposals` là mảng chính (tối đa 5 đề xuất mỗi lượt); `action_proposal` giữ phần tử đầu để tương thích client cũ. Đề xuất **không ghi database**. Chỉ sau khi người quản lý xác nhận, UI mới gọi `POST /api/orders/12/confirm`; đổi giá tương tự bằng `PUT /api/inventory/Grade_1/price`.

## Kiểm thử

Chạy trong môi trường Python dự án:

```powershell
python -m unittest discover -s tests -v
```

Bộ test dùng SQLite tạm, không sửa `apple_farm.db`. Nó kiểm tra migration/luồng order, idempotency và concurrency-safe logic qua service, JWT và legacy token, phân trang/báo cáo, lookup rate limit, inbox, phân quyền Agent, thẻ phản hồi và đề xuất không ghi dữ liệu.

## Migration và giới hạn prototype

Khi backend import, migration thêm các trường liên hệ và thời điểm trạng thái, tạo `order_items`, `order_status_history`, `conversations`, `messages`, `price_changes`, `app_settings`, backfill mỗi đơn cũ thành một dòng hàng và ghi trạng thái hiện tại cũ vào timeline. Lịch sử trạng thái trước thời điểm migration không thể dựng lại. Hãy sao lưu `apple_farm.db` trước lần chạy đầu.

Rate limiter hiện trong RAM của một API worker; production nhiều worker cần Redis. Tra cứu đơn chỉ dùng SĐT + mã đơn theo quyết định hiện tại; chưa có OTP. Chat history AI vẫn nằm trong session Gemini của tiến trình, còn inbox người–người được lưu SQLite.
