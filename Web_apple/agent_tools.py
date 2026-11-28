"""Role-separated Gemini agents. Manager write tools only propose; APIs perform writes."""
from __future__ import annotations

import logging
import math
import os
import re
from collections.abc import Mapping
from datetime import timezone
from typing import Any

from google import genai
from google.genai import types
from sqlalchemy import func, select

from models import Inventory, Order, OrderItem, OrderStatusHistory, SessionLocal, SortingEvent
from services import BusinessError, create_draft_order, lookup_customer_order, order_lines, utc_now, validate_grade

logger = logging.getLogger(__name__)
MAX_TOOL_ROUNDS = 3
MAX_TOOL_CALLS_PER_ROUND = 10
MAX_PROPOSALS_PER_TURN = 5
ALLOWED_PROPOSAL_TYPES = {"confirm_order", "cancel_order", "update_price"}

CUSTOMER_SYSTEM_INSTRUCTION = """
Bạn là nhân viên bán hàng Tomato Farm, tư vấn ngắn gọn bằng tiếng Việt.
Các mã sản phẩm gồm: Grade_1 (Cà chua chín - Loại 1), Grade_2 (Cà chua xanh - Loại 2), Grade_3 (Cà chua già/chế biến - Loại 3).
Chỉ dùng dữ liệu tool để báo giá và tồn kho, không tự bịa đặc tính Grade_1/2/3.
Muốn tra đơn phải có đủ SĐT và mã đơn; hỏi thông tin còn thiếu trước khi gọi tool.
Khi khách đặt hàng cần đủ SĐT, loại cà chua, số kg; đơn tạo ra luôn là draft và chưa giữ/trừ kho.
Nếu tool báo lỗi, nêu đúng lỗi và không nói thao tác thành công.
Trả lời văn bản ngắn; API sẽ ghép thẻ sản phẩm/đơn hàng từ dữ liệu tool.
""".strip()

MANAGER_SYSTEM_INSTRUCTION = """
Bạn là trợ lý vận hành nội bộ Tomato Farm. Dựa trên tools để trả lời số liệu.
Các mã sản phẩm gồm: Grade_1 (Cà chua chín - Loại 1), Grade_2 (Cà chua xanh - Loại 2), Grade_3 (Cà chua già/chế biến - Loại 3).
Khi được yêu cầu duyệt/hủy đơn hoặc đổi giá cho các đối tượng cụ thể, CHỈ gọi tool đề xuất tương ứng; tuyệt đối không tự ghi vào database.
Được phép đề xuất nhiều thao tác trong một lượt (tối đa 5 đề xuất). Với yêu cầu mơ hồ kiểu "duyệt hết đơn chờ" hoặc không nêu rõ mã đơn, CHỈ gọi lay_danh_sach_don_hang để liệt kê các đơn draft rồi hỏi lại Manager, tuyệt đối không tự đề xuất hàng loạt.
Phải nêu rõ mã đơn/grade và hành động hoặc giá mới. API trả action_proposals JSON để UI hỏi xác nhận.
Sau thao tác đọc, trả lời ngắn gọn. Không bao giờ nói thao tác đã được thực hiện trước khi Manager xác nhận trên UI.
""".strip()


def resolve_model() -> str:
    return os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").removeprefix("models/")


def _new_client() -> Any:
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        raise RuntimeError("Chưa cấu hình GEMINI_API_KEY trong môi trường backend.")
    return genai.Client(api_key=key, http_options=types.HttpOptions(timeout=20_000, retry_options=types.HttpRetryOptions(attempts=1, initial_delay=0.2, max_delay=0.2, exp_base=2, jitter=0.2, http_status_codes=[408, 429, 500, 502, 503])))


def _create_chat(system_instruction: str, tools: list[Any]) -> tuple[Any, Any, str]:
    client = _new_client()
    try:
        config = types.GenerateContentConfig(
            system_instruction=system_instruction,
            tools=tools,
            automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
            temperature=0.1,
            max_output_tokens=512,
        )
        chat = client.chats.create(model=resolve_model(), config=config)
        return client, chat, resolve_model()
    except Exception:
        client.close()
        raise


def create_customer_agent() -> tuple[Any, Any, str]:
    return _create_chat(CUSTOMER_SYSTEM_INSTRUCTION, [tra_cuu_ton_kho, tao_don_nhap, tra_cuu_don_hang_khach])


def create_manager_agent() -> tuple[Any, Any, str]:
    return _create_chat(MANAGER_SYSTEM_INSTRUCTION, [bao_cao_tong_quan, lay_danh_sach_don_hang, de_xuat_xu_ly_don_hang, de_xuat_cap_nhat_gia_ban])


def tra_cuu_ton_kho(grade: str) -> dict[str, Any]:
    db = SessionLocal()
    try:
        grade = validate_grade(grade)
        row = db.execute(select(Inventory).where(Inventory.grade == grade)).scalar_one_or_none()
        if row is None:
            return {"ok": False, "error": f"Không tìm thấy {grade}."}
        return {"ok": True, "grade": grade, "stock_kg": float(row.stock_kg or 0), "price_per_kg": float(row.price_per_kg or 0), "price_configured": float(row.price_per_kg or 0) > 0}
    except BusinessError as exc:
        return {"ok": False, "error": exc.detail}
    except Exception:
        logger.exception("Inventory agent tool failed")
        return {"ok": False, "error": "Chưa tra cứu được tồn kho."}
    finally:
        db.close()


def tao_don_nhap(customer_phone: str, grade: str, quantity_kg: float) -> dict[str, Any]:
    db = SessionLocal()
    try:
        order = create_draft_order(db, customer_phone, [{"grade": grade, "quantity_kg": quantity_kg}], changed_by="customer_agent")
        return {"ok": True, "order_id": order.id, "customer_phone": order.customer_phone, "grade": order.grade_ordered, "quantity_kg": order.quantity_kg, "status": order.status, "message": "Đơn nháp đã được tạo; nhân viên cần xác nhận."}
    except BusinessError as exc:
        return {"ok": False, "error": exc.detail}
    except Exception:
        logger.exception("Draft order agent tool failed")
        return {"ok": False, "error": "Chưa tạo được đơn nháp."}
    finally:
        db.close()


def tra_cuu_don_hang_khach(customer_phone: str, order_id: int) -> dict[str, Any]:
    db = SessionLocal()
    try:
        order = lookup_customer_order(db, int(order_id), customer_phone)
        history = db.execute(select(OrderStatusHistory).where(OrderStatusHistory.order_id == order.id).order_by(OrderStatusHistory.changed_at, OrderStatusHistory.id)).scalars().all()
        return {"ok": True, "order_id": order.id, "customer_phone": order.customer_phone, "status": order.status, "items": order_lines(db, order), "status_history": [{"status": h.status, "changed_at": _iso(h.changed_at)} for h in history]}
    except BusinessError as exc:
        return {"ok": False, "error": exc.detail}
    except Exception:
        logger.exception("Customer order lookup tool failed")
        return {"ok": False, "error": "Chưa tra được đơn hàng."}
    finally:
        db.close()


def bao_cao_tong_quan() -> dict[str, Any]:
    db = SessionLocal()
    try:
        inventory = db.execute(select(Inventory).order_by(Inventory.grade)).scalars().all()
        sorted_kg = float(db.execute(select(func.coalesce(func.sum(SortingEvent.weight_kg), 0.0))).scalar_one())
        counts = {s: 0 for s in ("draft", "confirmed", "cancelled")}
        for state, count in db.execute(select(Order.status, func.count(Order.id)).group_by(Order.status)):
            counts[state] = int(count)
        confirmed = db.execute(select(Order).where(Order.status == "confirmed")).scalars().all()
        revenue = 0.0
        for order in confirmed:
            revenue += sum(line["quantity_kg"] * line["price_per_kg"] for line in order_lines(db, order))
        return {"ok": True, "inventory": [{"grade": i.grade, "stock_kg": i.stock_kg, "price_per_kg": i.price_per_kg} for i in inventory], "total_stock_kg": round(sum(float(i.stock_kg or 0) for i in inventory), 3), "total_sorted_kg_all_time": round(sorted_kg, 3), "orders_by_status": counts, "confirmed_revenue_vnd": round(revenue, 2)}
    except Exception:
        logger.exception("Manager report tool failed")
        return {"ok": False, "error": "Chưa tạo được báo cáo tổng quan."}
    finally:
        db.close()


def lay_danh_sach_don_hang(status: str = "draft") -> dict[str, Any]:
    db = SessionLocal()
    try:
        status = (status or "draft").strip().lower()
        query = select(Order).order_by(Order.id.desc()).limit(100)
        if status != "all":
            if status not in {"draft", "confirmed", "cancelled"}:
                return {"ok": False, "error": "status phải là draft, confirmed, cancelled hoặc all."}
            query = query.where(Order.status == status)
        orders = db.execute(query).scalars().all()
        return {"ok": True, "orders": [{"order_id": o.id, "customer_phone": o.customer_phone, "status": o.status, "items": order_lines(db, o)} for o in orders]}
    except Exception:
        logger.exception("Manager orders tool failed")
        return {"ok": False, "error": "Chưa lấy được danh sách đơn."}
    finally:
        db.close()


def de_xuat_xu_ly_don_hang(order_id: int, action: str) -> dict[str, Any]:
    """Propose a confirm/cancel operation. This tool never changes the database."""
    action = (action or "").strip().lower()
    if action in {"duyet", "xác nhận", "xac nhan", "confirmed"}:
        action = "confirm"
    if action in {"hủy", "huy", "cancelled"}:
        action = "cancel"
    if action not in {"confirm", "cancel"}:
        return {"ok": False, "error": "action phải là confirm hoặc cancel."}
    db = SessionLocal()
    try:
        order = db.get(Order, int(order_id))
        if order is None:
            return {"ok": False, "error": f"Không tìm thấy đơn #{order_id}."}
        if action == "confirm" and order.status != "draft":
            return {"ok": False, "error": f"Chỉ đơn draft mới được duyệt; hiện là {order.status}."}
        if action == "cancel" and order.status == "cancelled":
            return {"ok": False, "error": "Đơn đã hủy rồi."}
        proposal = {"type": "confirm_order" if action == "confirm" else "cancel_order", "order_id": order.id, "confirmation_required": True}
        return {"ok": True, "proposal": proposal, "order_id": order.id, "current_status": order.status, "items": order_lines(db, order)}
    except (TypeError, ValueError):
        return {"ok": False, "error": "order_id không hợp lệ."}
    except Exception:
        logger.exception("Manager order proposal failed")
        return {"ok": False, "error": "Chưa tạo được đề xuất."}
    finally:
        db.close()


def de_xuat_cap_nhat_gia_ban(grade: str, new_price: float) -> dict[str, Any]:
    """Propose a price change; UI must ask for confirmation before PUT price API."""
    try:
        grade = validate_grade(grade)
        price = float(new_price)
        if not math.isfinite(price) or price <= 0 or price > 1_000_000_000:
            return {"ok": False, "error": "new_price phải trong khoảng (0, 1 tỷ]."}
    except (BusinessError, TypeError, ValueError) as exc:
        return {"ok": False, "error": exc.detail if isinstance(exc, BusinessError) else "new_price không hợp lệ."}
    db = SessionLocal()
    try:
        row = db.execute(select(Inventory).where(Inventory.grade == grade)).scalar_one_or_none()
        if row is None:
            return {"ok": False, "error": f"Không tìm thấy {grade}."}
        current_price = float(row.price_per_kg or 0)
        if price == current_price:
            return {"ok": False, "error": f"Giá mới phải khác giá hiện tại ({current_price:,.0f} đ/kg)."}
        return {"ok": True, "proposal": {"type": "update_price", "grade": grade, "new_price": price, "confirmation_required": True}, "current_price": current_price}
    except Exception:
        logger.exception("Manager price proposal failed")
        return {"ok": False, "error": "Chưa tạo được đề xuất đổi giá."}
    finally:
        db.close()


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


CUSTOMER_TOOLS = {"tra_cuu_ton_kho": tra_cuu_ton_kho, "tao_don_nhap": tao_don_nhap, "tra_cuu_don_hang_khach": tra_cuu_don_hang_khach}
MANAGER_TOOLS = {"bao_cao_tong_quan": bao_cao_tong_quan, "lay_danh_sach_don_hang": lay_danh_sach_don_hang, "de_xuat_xu_ly_don_hang": de_xuat_xu_ly_don_hang, "de_xuat_cap_nhat_gia_ban": de_xuat_cap_nhat_gia_ban}


def _function_calls(response: Any) -> list[Any]:
    found = []
    for candidate in getattr(response, "candidates", None) or []:
        for part in getattr(getattr(candidate, "content", None), "parts", None) or []:
            call = getattr(part, "function_call", None)
            if call is not None and getattr(call, "name", None):
                found.append(call)
    return found


def _run_tool(role: str, call: Any) -> Any:
    allowed = CUSTOMER_TOOLS if role == "customer" else MANAGER_TOOLS
    function = allowed.get(call.name)
    if function is None:
        return {"ok": False, "error": "Tool không được cấp cho vai trò này."}
    raw = getattr(call, "args", None) or {}
    try:
        return function(**(dict(raw) if isinstance(raw, Mapping) else {}))
    except Exception:
        logger.exception("Tool %s failed", call.name)
        return {"ok": False, "error": "Tool gặp lỗi; chưa xác nhận thao tác."}


def _validate_and_filter_proposals(raw_proposals: list[dict[str, Any]], role: str) -> tuple[list[dict[str, Any]], list[str], int]:
    """Re-verify every model-triggered proposal against DB, deduplicate, and cap at 5."""
    if role != "manager" or not raw_proposals:
        return [], [], 0
    valid: list[dict[str, Any]] = []
    rejected: list[str] = []
    seen_keys: set[tuple[Any, ...]] = set()
    db = SessionLocal()
    try:
        for raw in raw_proposals:
            if not isinstance(raw, Mapping):
                continue
            ptype = raw.get("type")
            if ptype not in ALLOWED_PROPOSAL_TYPES:
                continue
            if ptype in {"confirm_order", "cancel_order"}:
                oid = raw.get("order_id")
                if not isinstance(oid, int) or isinstance(oid, bool) or oid <= 0:
                    rejected.append("Mã đơn đề xuất không hợp lệ.")
                    continue
                key = (ptype, oid)
                if key in seen_keys:
                    continue
                order = db.get(Order, oid)
                if order is None:
                    rejected.append(f"Đơn #{oid} không tồn tại.")
                    continue
                if ptype == "confirm_order" and order.status != "draft":
                    rejected.append(f"Đơn #{oid} đang ở trạng thái {order.status}, không thể đề xuất xác nhận.")
                    continue
                if ptype == "cancel_order" and order.status == "cancelled":
                    rejected.append(f"Đơn #{oid} đã hủy trước đó.")
                    continue
                seen_keys.add(key)
                valid.append({"type": ptype, "order_id": oid, "confirmation_required": True})
            elif ptype == "update_price":
                grade = raw.get("grade")
                new_price = raw.get("new_price")
                if not isinstance(grade, str) or not isinstance(new_price, (int, float)) or isinstance(new_price, bool):
                    rejected.append("Thông tin đề xuất đổi giá không hợp lệ.")
                    continue
                if new_price <= 0 or new_price > 1_000_000_000:
                    rejected.append(f"Giá mới cho {grade} phải lớn hơn 0 và không vượt 1 tỷ.")
                    continue
                key = (ptype, grade)
                if key in seen_keys:
                    continue
                inv = db.execute(select(Inventory).where(Inventory.grade == grade)).scalar_one_or_none()
                if inv is None:
                    rejected.append(f"Không tìm thấy {grade} trong kho.")
                    continue
                if float(new_price) == float(inv.price_per_kg or 0):
                    rejected.append(f"Giá mới cho {grade} trùng với giá hiện tại.")
                    continue
                seen_keys.add(key)
                valid.append({"type": "update_price", "grade": grade, "new_price": float(new_price), "confirmation_required": True})
    finally:
        db.close()

    overflow = max(0, len(valid) - MAX_PROPOSALS_PER_TURN)
    return valid[:MAX_PROPOSALS_PER_TURN], rejected, overflow


def _reconcile_manager_text(raw_text: str, proposals: list[dict[str, Any]], rejected: list[str], overflow: int) -> str:
    """Ensure Manager response text matches final validated proposals and never claims execution."""
    text = (raw_text or "").strip()
    lower = text.lower()
    claims_executed = any(
        phrase in lower for phrase in ("đã duyệt đơn", "đã xác nhận đơn", "đã hủy đơn", "đã cập nhật giá", "đã đổi giá")
    ) and "chưa" not in lower and "đề xuất" not in lower and "xác nhận trên" not in lower

    proposed_order_ids = {str(p["order_id"]) for p in proposals if "order_id" in p}
    proposed_grades = {p["grade"] for p in proposals if "grade" in p}
    mentioned_orders = set(re.findall(r"(?:#|đơn\s+(?:hàng\s+)?(?:số\s+)?)(\d+)", lower))
    mentioned_grades = set(re.findall(r"Grade_\d+", text))
    mentions_missing_proposal = bool((mentioned_orders - proposed_order_ids) or (mentioned_grades - proposed_grades))

    if proposals:
        if claims_executed or mentions_missing_proposal or overflow > 0 or rejected or not text:
            summary = f"Mình đã chuẩn bị {len(proposals)} đề xuất bên dưới, chưa thực hiện thao tác nào, hãy xác nhận từng cái."
            parts = [summary]
            if rejected:
                parts.append(" ".join(rejected))
            if overflow > 0:
                parts.append(f"Còn {overflow} đơn nữa, hãy yêu cầu tiếp.")
            return " ".join(parts)
        return text

    if rejected:
        return " ".join(rejected)
    if claims_executed or "đã tạo đề xuất" in lower:
        return "Chưa có đề xuất hợp lệ nào được tạo; không có dữ liệu nào bị thay đổi."
    return text or "Mình đã kiểm tra dữ liệu nhưng chưa có đề xuất nào được tạo."


def send_agent_message(chat: Any, message: str, role: str) -> dict[str, Any]:
    """Run role-allowlisted tools and return renderable cards/proposals separately.

    Note: `action_proposals` (list) is the primary source for Manager UI;
    `action_proposal` keeps the first element (or None) for legacy compatibility.
    """
    if role not in {"customer", "manager"}:
        raise ValueError("Unknown agent role")
    response = chat.send_message(message)
    cards: list[dict[str, Any]] = []
    raw_proposals: list[dict[str, Any]] = []
    tool_rejections: list[str] = []
    for _ in range(MAX_TOOL_ROUNDS):
        calls = _function_calls(response)
        if not calls:
            text_value = getattr(response, "text", None)
            if not text_value:
                raise RuntimeError("Gemini trả phản hồi trống hoặc không có tool call.")
            break
        function_responses = []
        for index, call in enumerate(calls):
            result = _run_tool(role, call) if index < MAX_TOOL_CALLS_PER_ROUND else {"ok": False, "error": "Đạt giới hạn tool call cho một lượt."}
            if result.get("ok"):
                if call.name == "tra_cuu_ton_kho":
                    cards.append({"type": "product", "data": result})
                elif call.name == "tao_don_nhap":
                    cards.append({"type": "order", "data": result})
                elif call.name == "tra_cuu_don_hang_khach":
                    cards.append({"type": "order", "data": result})
                elif call.name in {"de_xuat_xu_ly_don_hang", "de_xuat_cap_nhat_gia_ban"} and result.get("proposal"):
                    raw_proposals.append(result["proposal"])
            elif call.name in {"de_xuat_xu_ly_don_hang", "de_xuat_cap_nhat_gia_ban"} and result.get("error"):
                raw_args = getattr(call, "args", None) or {}
                oid = raw_args.get("order_id") if isinstance(raw_args, Mapping) else None
                prefix = f"Đơn #{oid}: " if oid is not None else ""
                tool_rejections.append(f"{prefix}{result['error']}")
            function_responses.append(types.Part.from_function_response(name=call.name, response={"result": result}))
        response = chat.send_message(function_responses)
    else:
        text_value = getattr(response, "text", None) or "Mình đã chuẩn bị dữ liệu, nhưng chưa nhận được câu trả lời cuối cùng."

    if role == "manager":
        proposals, rejected, overflow = _validate_and_filter_proposals(raw_proposals, role)
        all_rejected = tool_rejections + rejected
        final_text = _reconcile_manager_text(text_value, proposals, all_rejected, overflow)
        return {
            "text": final_text,
            "cards": cards,
            "action_proposals": proposals,  # Primary source for UI
            "action_proposal": proposals[0] if proposals else None,  # Legacy compatibility
        }

    return {"text": text_value, "cards": cards, "action_proposal": None}
