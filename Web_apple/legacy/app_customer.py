"""Customer storefront, manual draft-order form, and Sales Agent chat."""
import os
import uuid

import requests
import streamlit as st

API_BASE_URL = os.getenv("APPLE_API_URL", "http://127.0.0.1:8000").rstrip("/")
REQUEST_TIMEOUT = 25
GRADES = ["Grade_1", "Grade_2", "Grade_3"]
HERO_IMAGE = (
    "https://images.unsplash.com/photo-1636958926605-2016302f4e35"
    "?auto=format&fit=crop&w=1400&q=85"
)

st.set_page_config(
    page_title="Apple Farm | Đặt táo",
    page_icon=":material/nutrition:",
    layout="wide",
    initial_sidebar_state="expanded",
)


@st.cache_data(ttl=10, max_entries=2)
def load_inventory(api_base: str) -> tuple[list[dict], str | None]:
    try:
        response = requests.get(f"{api_base}/api/inventory", timeout=REQUEST_TIMEOUT)
        response.raise_for_status()
        return response.json(), None
    except requests.RequestException as exc:
        return [], str(exc)


def _stock_label(item: dict | None) -> str:
    if item is None:
        return "Chưa có dữ liệu"
    quantity = float(item.get("stock_kg") or 0)
    if quantity <= 0:
        return "Hết hàng hiện tại"
    return f"Còn {quantity:,.1f} kg"


inventory, inventory_error = load_inventory(API_BASE_URL)

with st.sidebar:
    st.title("Apple Farm", icon=":material/nutrition:")
    st.caption("Táo phân loại · đặt lẻ và đặt sỉ")
    st.subheader("Đặt nhanh", divider="green")
    st.caption("Tạo đơn nháp; nhân viên sẽ xác nhận giá và lượng hàng.")
    with st.form("customer_order_form", border=True):
        customer_phone = st.text_input(
            "Số điện thoại", placeholder="0901 234 567"
        )
        grade_ordered = st.selectbox(
            "Loại táo",
            GRADES,
            format_func=lambda grade: grade.replace("_", " "),
        )
        quantity_kg = st.number_input(
            "Số lượng (kg)", min_value=0.5, max_value=100_000.0, value=1.0, step=0.5
        )
        order_submit = st.form_submit_button(
            "Gửi yêu cầu đặt hàng",
            type="primary",
            icon=":material/shopping_bag:",
            width="stretch",
        )
    if order_submit:
        if len(customer_phone.strip()) < 3:
            st.error("Vui lòng nhập số điện thoại để nhân viên liên hệ.")
        else:
            try:
                response = requests.post(
                    f"{API_BASE_URL}/api/orders",
                    json={
                        "customer_phone": customer_phone.strip(),
                        "grade_ordered": grade_ordered,
                        "quantity_kg": quantity_kg,
                    },
                    timeout=REQUEST_TIMEOUT,
                )
                response.raise_for_status()
                order = response.json()
                st.success(
                    f"Đã nhận đơn nháp #{order['id']}. "
                    "Kho chưa bị trừ; nhân viên sẽ xác nhận."
                )
            except requests.HTTPError as exc:
                try:
                    detail = exc.response.json().get("detail", str(exc))
                except (ValueError, AttributeError):
                    detail = str(exc)
                st.error(f"Chưa gửi được đơn: {detail}")
            except (requests.RequestException, KeyError, ValueError) as exc:
                st.error(f"Không kết nối được hệ thống đặt hàng: {exc}")
    st.space("medium")
    st.caption("Gửi đơn không đồng nghĩa với xác nhận tồn kho hoặc chốt giá.")

brand_col, status_col = st.columns([3, 1], vertical_alignment="center")
with brand_col:
    st.title("Táo ngon, đặt hàng an tâm")
    st.write("Chọn mã phân loại, gửi yêu cầu và trao đổi trực tiếp với trợ lý bán hàng.")
with status_col:
    st.badge("Bán lẻ & bán sỉ", icon=":material/storefront:", color="green")

hero_text, hero_photo = st.columns([1, 1], gap="large", vertical_alignment="center")
with hero_text:
    st.header("Từ vườn táo đến đơn hàng của bạn", divider="green")
    st.write(
        "Xem tình trạng kho hiện tại hoặc nhờ trợ lý kiểm tra giá. "
        "Mọi đơn đặt qua form hay hội thoại đều ở trạng thái nháp cho đến khi nhân viên duyệt."
    )
    with st.container(horizontal=True):
        st.metric("Mã phân loại", len(inventory) if inventory else len(GRADES), border=True)
        st.metric(
            "Tổng lượng đang có",
            f"{sum(float(item.get('stock_kg') or 0) for item in inventory):,.1f} kg"
            if inventory
            else "Chưa có dữ liệu",
            border=True,
        )
with hero_photo:
    try:
        st.image(
            HERO_IMAGE,
            alt="Giỏ táo đỏ thu hoạch trong vườn",
            width="stretch",
        )
        st.caption(
            "Ảnh minh họa · [Julia Kicova trên Unsplash]"
            "(https://unsplash.com/photos/a-basket-filled-with-lots-of-red-apples-2ip11Nhylts)"
        )
    except Exception:
        st.info("Apple Farm · táo phân loại theo mã.", icon=":material/nutrition:")

st.space("large")
st.subheader("Danh mục táo", anchor=False)
if inventory_error:
    st.warning(f"Chưa tải được dữ liệu kho: {inventory_error}")
products = inventory or [
    {"grade": grade, "stock_kg": 0.0, "price_per_kg": 0.0}
    for grade in GRADES
]
product_columns = st.columns(min(3, len(products)), gap="medium")
for index, item in enumerate(products):
    grade = item.get("grade", "Chưa phân loại")
    price = float(item.get("price_per_kg") or 0)
    with product_columns[index % len(product_columns)]:
        with st.container(border=True):
            st.subheader(grade.replace("_", " "), icon=":material/nutrition:")
            st.caption("Mã phân loại của nhà vườn")
            st.markdown(f"### {f'{price:,.0f} đ/kg' if price > 0 else 'Liên hệ báo giá'}")
            available = float(item.get("stock_kg") or 0)
            if item.get("stock_kg") is None:
                st.badge("Chưa cập nhật", icon=":material/info:", color="gray")
            elif available > 0:
                st.badge(f"Còn {available:,.1f} kg", icon=":material/check_circle:", color="green")
            else:
                st.badge("Tạm hết hàng", icon=":material/remove_shopping_cart:", color="orange")
            st.caption("Đơn chỉ được xác nhận sau khi nhân viên kiểm tra.")

st.space("large")
st.header("Cần tư vấn?", icon=":material/support_agent:")
st.caption("Hỏi tồn kho, giá, đặt hàng bằng hội thoại hoặc kiểm tra trạng thái đơn.")
if "customer_session_id" not in st.session_state:
    st.session_state.customer_session_id = str(uuid.uuid4())
if "customer_messages" not in st.session_state:
    st.session_state.customer_messages = []

if not st.session_state.customer_messages:
    suggestions = {
        ":material/inventory_2: Kiểm tra hàng": "Táo loại 1 còn bao nhiêu kg?",
        ":material/payments: Hỏi giá": "Giá táo loại 1 bao nhiêu?",
        ":material/shopping_bag: Đặt táo": "Tôi muốn đặt 10 kg Grade_1",
    }
    picked = st.pills("Thử hỏi", list(suggestions), label_visibility="collapsed")
    if picked:
        st.session_state.customer_suggested_prompt = suggestions[picked]
        st.rerun()

for item in st.session_state.customer_messages:
    avatar = ":material/person:" if item["role"] == "user" else ":material/support_agent:"
    with st.chat_message(item["role"], avatar=avatar):
        st.markdown(item["content"])

prompt = st.session_state.pop("customer_suggested_prompt", None) or st.chat_input(
    "Nhập câu hỏi hoặc yêu cầu đặt táo…", key="customer_chat_input", max_chars=1000
)
if prompt:
    st.session_state.customer_messages.append({"role": "user", "content": prompt})
    with st.chat_message("user", avatar=":material/person:"):
        st.markdown(prompt)
    try:
        with st.chat_message("assistant", avatar=":material/support_agent:"):
            with st.spinner("Trợ lý đang xử lý…"):
                response = requests.post(
                    f"{API_BASE_URL}/api/chat/customer",
                    json={"session_id": st.session_state.customer_session_id, "message": prompt},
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
        answer = f"Hệ thống chưa xử lý được câu hỏi: {detail}"
        with st.chat_message("assistant", avatar=":material/support_agent:"):
            st.markdown(answer)
    except requests.RequestException as exc:
        answer = f"Chưa kết nối được trợ lý: {exc}"
        with st.chat_message("assistant", avatar=":material/support_agent:"):
            st.markdown(answer)
    except (KeyError, ValueError) as exc:
        answer = f"Phản hồi chưa hợp lệ: {exc}"
        with st.chat_message("assistant", avatar=":material/support_agent:"):
            st.markdown(answer)
    st.session_state.customer_messages.append({"role": "assistant", "content": answer})

st.space("large")
st.caption("Apple Farm · Đơn nháp chỉ được chốt sau khi Manager xác nhận")
