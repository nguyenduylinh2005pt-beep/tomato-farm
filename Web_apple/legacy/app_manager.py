"""Internal manager dashboard for inventory, conveyor events, orders, and Ops AI."""
import os
import uuid

import pandas as pd
import requests
import streamlit as st

API_BASE_URL = os.getenv("APPLE_API_URL", "http://127.0.0.1:8000").rstrip("/")
MANAGER_TOKEN = os.getenv("APPLE_MANAGER_TOKEN", "")
REQUEST_TIMEOUT = 25

st.set_page_config(
    page_title="Apple Farm | Quản lý",
    page_icon=":material/monitoring:",
    layout="wide",
    initial_sidebar_state="collapsed",
)


def _manager_headers() -> dict[str, str]:
    return {"X-Manager-Token": MANAGER_TOKEN}


@st.cache_data(ttl=3, max_entries=2)
def load_inventory(api_base: str) -> tuple[list[dict], str | None]:
    try:
        response = requests.get(f"{api_base}/api/inventory", timeout=REQUEST_TIMEOUT)
        response.raise_for_status()
        return response.json(), None
    except requests.RequestException as exc:
        return [], str(exc)


@st.cache_data(ttl=3, max_entries=8)
def load_manager_data(api_base: str, token: str, endpoint: str) -> tuple[list[dict], str | None]:
    if not token:
        return [], "Thiếu token Manager. Hãy chạy run_all.bat để cấu hình phiên demo."
    try:
        response = requests.get(
            f"{api_base}/api/{endpoint}",
            headers={"X-Manager-Token": token},
            timeout=REQUEST_TIMEOUT,
        )
        response.raise_for_status()
        return response.json(), None
    except requests.HTTPError as exc:
        try:
            detail = exc.response.json().get("detail", str(exc))
        except (ValueError, AttributeError):
            detail = str(exc)
        return [], str(detail)
    except requests.RequestException as exc:
        return [], str(exc)


def _run_order_action(order_id: int, action: str) -> tuple[bool, str]:
    try:
        response = requests.post(
            f"{API_BASE_URL}/api/orders/{order_id}/{action}",
            headers=_manager_headers(),
            timeout=REQUEST_TIMEOUT,
        )
        response.raise_for_status()
        return True, response.json().get("message", "Đã cập nhật đơn hàng.")
    except requests.HTTPError as exc:
        try:
            detail = exc.response.json().get("detail", str(exc))
        except (ValueError, AttributeError):
            detail = str(exc)
        return False, str(detail)
    except requests.RequestException as exc:
        return False, str(exc)


@st.fragment(run_every=3)
def conveyor_live_panel(api_base: str, token: str) -> None:
    """Refresh conveyor history and stock while the manager stays on this view."""
    events, event_error = load_manager_data(api_base, token, "sorting-events?limit=200")
    inventory, inventory_error = load_inventory(api_base)
    if st.button("Làm mới ngay", icon=":material/refresh:"):
        load_manager_data.clear()
        load_inventory.clear()
        st.rerun(scope="fragment")
    if event_error:
        st.error(f"Không đọc được lịch sử băng chuyền: {event_error}")
    elif events:
        frame = pd.DataFrame(events)
        frame["timestamp"] = pd.to_datetime(frame["timestamp"], errors="coerce", utc=True)
        frame["weight_kg"] = pd.to_numeric(frame["weight_kg"], errors="coerce").fillna(0)
        total_stock = sum(float(item.get("stock_kg") or 0) for item in inventory)
        with st.container(horizontal=True):
            st.metric("Sự kiện đã nhận", len(frame), border=True)
            st.metric("Khối lượng phân loại", f"{frame['weight_kg'].sum():,.2f} kg", border=True)
            st.metric("Tồn kho hiện tại", f"{total_stock:,.2f} kg", border=True)
        chart_col, history_col = st.columns([1, 1], gap="large")
        with chart_col.container(border=True):
            st.subheader("Khối lượng theo grade")
            by_grade = frame.groupby("grade", as_index=False)["weight_kg"].sum()
            st.bar_chart(by_grade, x="grade", y="weight_kg", alt="Khối lượng đã phân loại theo grade")
            if inventory_error:
                st.caption(f"Không cập nhật được tồn kho: {inventory_error}")
        with history_col.container(border=True):
            st.subheader("Sự kiện gần nhất")
            st.dataframe(
                frame[["timestamp", "event_id", "grade", "weight_kg"]],
                hide_index=True,
                width="stretch",
                alt="Lịch sử sự kiện phân loại từ băng chuyền",
            )
    elif event_error is None:
        st.info("Chưa nhận được sự kiện nào. Có thể bật mock_conveyor.py để giả lập.", icon=":material/info:")


st.title("Apple Farm", icon=":material/monitoring:")
st.caption("Trung tâm vận hành · tồn kho · băng chuyền · đơn hàng")
if not MANAGER_TOKEN:
    st.warning("Token Manager chưa được cấu hình. Hãy khởi chạy bằng run_all.bat.")

page = st.segmented_control(
    "Khu vực quản lý",
    ["Tổng quan", "Băng chuyền", "Đơn hàng", "Trợ lý Manager"],
    default="Tổng quan",
    key="manager_page",
    label_visibility="collapsed",
    width="stretch",
)

inventory, inventory_error = load_inventory(API_BASE_URL)

if page == "Tổng quan":
    st.header("Tồn kho hiện tại", icon=":material/inventory_2:")
    if st.button("Làm mới", icon=":material/refresh:"):
        load_inventory.clear()
        load_manager_data.clear()
        st.rerun()
    if inventory_error:
        st.error(f"Không kết nối được API: {inventory_error}")
    elif inventory:
        frame = pd.DataFrame(inventory)
        frame["stock_kg"] = pd.to_numeric(frame["stock_kg"], errors="coerce").fillna(0)
        frame["price_per_kg"] = pd.to_numeric(frame["price_per_kg"], errors="coerce").fillna(0)
        total_stock = float(frame["stock_kg"].sum())
        active_grades = int((frame["stock_kg"] > 0).sum())
        with st.container(horizontal=True):
            st.metric("Mã phân loại", len(frame), border=True)
            st.metric("Tổng tồn kho", f"{total_stock:,.1f} kg", border=True)
            st.metric("Mã đang có hàng", active_grades, border=True)
        chart_col, table_col = st.columns([1.1, 0.9], gap="large")
        with chart_col.container(border=True):
            st.subheader("Số lượng theo loại")
            st.bar_chart(frame, x="grade", y="stock_kg", alt="Khối lượng táo tồn kho theo grade")
        with table_col.container(border=True):
            st.subheader("Bảng giá và tồn kho")
            st.dataframe(
                frame.rename(columns={
                    "grade": "Mã táo",
                    "stock_kg": "Tồn kho (kg)",
                    "price_per_kg": "Giá bán (đ/kg)",
                })[["Mã táo", "Tồn kho (kg)", "Giá bán (đ/kg)"]],
                hide_index=True,
                width="stretch",
                alt="Bảng tồn kho và giá bán theo mã táo",
            )
    else:
        st.info("Chưa có mã táo trong kho.", icon=":material/info:")

    with st.expander("Cập nhật giá bán", icon=":material/payments:"):
        if not MANAGER_TOKEN:
            st.caption("Cần token Manager để cập nhật giá.")
        else:
            with st.form("price_form", border=True):
                grade_for_price = st.selectbox("Mã táo", ["Grade_1", "Grade_2", "Grade_3"])
                new_price = st.number_input("Giá mới (đ/kg)", min_value=1.0, value=100_000.0, step=1_000.0)
                price_submit = st.form_submit_button("Lưu giá", type="primary", icon=":material/save:")
            if price_submit:
                try:
                    response = requests.put(
                        f"{API_BASE_URL}/api/inventory/{grade_for_price}/price",
                        headers=_manager_headers(),
                        json={"new_price": new_price},
                        timeout=REQUEST_TIMEOUT,
                    )
                    response.raise_for_status()
                    load_inventory.clear()
                    st.success(f"Đã cập nhật {grade_for_price}: {new_price:,.0f} đ/kg")
                    st.rerun()
                except requests.HTTPError as exc:
                    try:
                        detail = exc.response.json().get("detail", str(exc))
                    except (ValueError, AttributeError):
                        detail = str(exc)
                    st.error(f"Không lưu được giá: {detail}")
                except requests.RequestException as exc:
                    st.error(f"Không kết nối được API: {exc}")

elif page == "Băng chuyền":
    st.header("Lịch sử phân loại", icon=":material/sensors:")
    st.caption("Mỗi event ID chỉ cộng tồn kho một lần · tự làm mới mỗi 3 giây.")
    conveyor_live_panel(API_BASE_URL, MANAGER_TOKEN)

elif page == "Đơn hàng":
    st.header("Quản lý đơn hàng", icon=":material/receipt_long:")
    filter_col, refresh_col = st.columns([2, 1], vertical_alignment="bottom")
    with filter_col:
        selected_status = st.selectbox("Lọc trạng thái", ["draft", "confirmed", "cancelled", "all"])
    with refresh_col:
        if st.button("Làm mới đơn", icon=":material/refresh:"):
            load_manager_data.clear()
            st.rerun()
    status_query = "" if selected_status == "all" else f"?status={selected_status}&limit=500"
    orders, order_error = load_manager_data(API_BASE_URL, MANAGER_TOKEN, f"orders{status_query}")
    if order_error:
        st.error(f"Không đọc được đơn hàng: {order_error}")
    elif not orders:
        st.info("Không có đơn hàng ở trạng thái này.", icon=":material/inbox:")
    else:
        order_frame = pd.DataFrame(orders).rename(columns={
            "id": "Mã đơn",
            "customer_phone": "Số điện thoại",
            "grade_ordered": "Mã táo",
            "quantity_kg": "Khối lượng (kg)",
            "status": "Trạng thái",
            "price_per_kg": "Giá chốt (đ/kg)",
            "created_at": "Thời điểm tạo",
        })
        visible = ["Mã đơn", "Số điện thoại", "Mã táo", "Khối lượng (kg)", "Trạng thái", "Giá chốt (đ/kg)", "Thời điểm tạo"]
        st.dataframe(order_frame[[column for column in visible if column in order_frame]], hide_index=True, width="stretch", alt="Danh sách đơn hàng Apple Farm")
        order_ids = [int(item["id"]) for item in orders]
        chosen_id = st.selectbox("Chọn đơn để xử lý", order_ids)
        chosen_order = next(item for item in orders if int(item["id"]) == chosen_id)
        st.caption(f"Đơn #{chosen_id}: {chosen_order['grade_ordered']} · {float(chosen_order['quantity_kg']):g} kg · {chosen_order['status']}")
        left, right = st.columns(2)
        if chosen_order["status"] == "draft":
            with left:
                if st.button("Xác nhận và trừ kho", type="primary", icon=":material/check_circle:", width="stretch"):
                    ok, result = _run_order_action(chosen_id, "confirm")
                    if ok:
                        st.success(result)
                        load_inventory.clear()
                        load_manager_data.clear()
                        st.rerun()
                    st.error(result)
            with right:
                if st.button("Hủy đơn nháp", icon=":material/cancel:", width="stretch"):
                    ok, result = _run_order_action(chosen_id, "cancel")
                    if ok:
                        st.success(result)
                        load_manager_data.clear()
                        st.rerun()
                    st.error(result)
        elif chosen_order["status"] == "confirmed":
            if st.button("Hủy và hoàn kho", icon=":material/undo:"):
                ok, result = _run_order_action(chosen_id, "cancel")
                if ok:
                    st.success(result)
                    load_inventory.clear()
                    load_manager_data.clear()
                    st.rerun()
                st.error(result)

elif page == "Trợ lý Manager":
    st.header("Trợ lý vận hành", icon=":material/support_agent:")
    st.caption("Hỏi báo cáo, xem đơn nháp, hoặc ra lệnh duyệt/hủy đơn và cập nhật giá.")
    if "manager_session_id" not in st.session_state:
        st.session_state.manager_session_id = str(uuid.uuid4())
    if "manager_messages" not in st.session_state:
        st.session_state.manager_messages = []
    if not MANAGER_TOKEN:
        st.warning("Chat Manager bị khóa cho đến khi có token Manager.")
    if st.button("Cuộc trò chuyện mới", icon=":material/refresh:"):
        st.session_state.manager_session_id = str(uuid.uuid4())
        st.session_state.manager_messages = []
        st.rerun()
    for item in st.session_state.manager_messages:
        with st.chat_message(item["role"]):
            st.markdown(item["content"])
    prompt = st.chat_input("Ví dụ: Báo cáo kho hiện tại", max_chars=1000)
    if prompt:
        st.session_state.manager_messages.append({"role": "user", "content": prompt})
        with st.chat_message("user"):
            st.markdown(prompt)
        try:
            with st.chat_message("assistant"):
                with st.spinner("Đang truy vấn dữ liệu vận hành…"):
                    response = requests.post(
                        f"{API_BASE_URL}/api/chat/manager",
                        headers=_manager_headers(),
                        json={"session_id": st.session_state.manager_session_id, "message": prompt},
                        timeout=45,
                    )
                    response.raise_for_status()
                    answer = response.json()["answer"]
                st.markdown(answer)
        except requests.HTTPError as exc:
            try:
                detail = exc.response.json().get("detail", str(exc))
            except (ValueError, AttributeError):
                detail = str(exc)
            answer = f"Không gửi được yêu cầu Manager: {detail}"
            with st.chat_message("assistant"):
                st.markdown(answer)
        except requests.RequestException as exc:
            answer = f"Không kết nối được API: {exc}"
            with st.chat_message("assistant"):
                st.markdown(answer)
        st.session_state.manager_messages.append({"role": "assistant", "content": answer})

st.space("large")
st.caption("Apple Farm · Khu vực nội bộ")
