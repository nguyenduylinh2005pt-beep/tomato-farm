"""Validated business operations shared by REST APIs and agent tools."""
from __future__ import annotations

import math
import re
from datetime import date, datetime, time, timezone
from typing import Iterable

from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session

from models import (
    AppSetting,
    Conversation,
    Inventory,
    Message,
    Order,
    OrderItem,
    OrderStatusHistory,
    PriceChange,
    SortingEvent,
    VALID_GRADES,
)


class BusinessError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def validate_grade(grade: str) -> str:
    normalized = (grade or "").strip()
    if normalized not in VALID_GRADES:
        raise BusinessError(422, f"grade phải là một trong: {', '.join(VALID_GRADES)}.")
    return normalized


def normalize_phone(phone: str) -> str:
    normalized = re.sub(r"[\s().-]", "", (phone or "").strip())
    if normalized.startswith("+84"):
        normalized = "0" + normalized[3:]
    elif normalized.startswith("84") and len(normalized) == 11:
        normalized = "0" + normalized[2:]
    if not re.fullmatch(r"0\d{9}", normalized):
        raise BusinessError(422, "Số điện thoại phải gồm 10 chữ số theo định dạng Việt Nam.")
    return normalized


def validate_quantity(quantity_kg: float) -> float:
    try:
        quantity = float(quantity_kg)
    except (TypeError, ValueError) as exc:
        raise BusinessError(422, "quantity_kg phải là số dương.") from exc
    if not math.isfinite(quantity) or quantity <= 0 or quantity > 100_000:
        raise BusinessError(422, "quantity_kg phải lớn hơn 0 và không vượt 100.000 kg.")
    return quantity


def _begin_immediate(db: Session) -> None:
    db.execute(text("BEGIN IMMEDIATE"))


def order_lines(db: Session, order: Order) -> list[dict]:
    items = db.execute(
        select(OrderItem).where(OrderItem.order_id == order.id).order_by(OrderItem.id)
    ).scalars().all()
    if items:
        return [
            {"grade": item.grade, "quantity_kg": float(item.quantity_kg), "price_per_kg": float(item.price_per_kg or 0)}
            for item in items
        ]
    # Compatibility fallback if an old row was not backfilled for some reason.
    return [{"grade": order.grade_ordered, "quantity_kg": float(order.quantity_kg), "price_per_kg": float(order.price_per_kg or 0)}]


def create_draft_order(
    db: Session,
    customer_phone: str,
    items: Iterable[dict],
    customer_name: str | None = None,
    address: str | None = None,
    note: str | None = None,
    changed_by: str = "customer",
) -> Order:
    phone = normalize_phone(customer_phone)
    normalized_items: list[dict] = []
    for raw in items:
        grade = validate_grade(str(raw.get("grade", "")))
        quantity = validate_quantity(raw.get("quantity_kg"))
        if db.execute(select(Inventory.id).where(Inventory.grade == grade)).scalar_one_or_none() is None:
            raise BusinessError(404, f"Không có mã tồn kho {grade}.")
        normalized_items.append({"grade": grade, "quantity_kg": quantity})
    if not normalized_items or len(normalized_items) > 50:
        raise BusinessError(422, "Đơn hàng cần có từ 1 đến 50 dòng sản phẩm.")
    if sum(item["quantity_kg"] for item in normalized_items) > 100_000:
        raise BusinessError(422, "Tổng khối lượng của một đơn không vượt 100.000 kg.")
    if customer_name is not None and len(customer_name.strip()) > 160:
        raise BusinessError(422, "customer_name tối đa 160 ký tự.")
    if address is not None and len(address.strip()) > 500:
        raise BusinessError(422, "address tối đa 500 ký tự.")
    if note is not None and len(note.strip()) > 2000:
        raise BusinessError(422, "note tối đa 2.000 ký tự.")

    primary_grade = normalized_items[0]["grade"]
    total_quantity = sum(item["quantity_kg"] for item in normalized_items)
    order = Order(
        customer_phone=phone,
        customer_name=customer_name.strip() if customer_name and customer_name.strip() else None,
        address=address.strip() if address and address.strip() else None,
        note=note.strip() if note and note.strip() else None,
        grade_ordered=primary_grade,
        quantity_kg=total_quantity,
        status="draft",
        price_per_kg=0.0,
        created_at=utc_now(),
    )
    try:
        db.add(order)
        db.flush()
        for item in normalized_items:
            db.add(OrderItem(order_id=order.id, grade=item["grade"], quantity_kg=item["quantity_kg"], price_per_kg=0.0))
        db.add(OrderStatusHistory(order_id=order.id, status="draft", changed_at=utc_now(), changed_by=changed_by, note="Đơn nháp được tạo"))
        db.commit()
        db.refresh(order)
        return order
    except Exception:
        db.rollback()
        raise


def transition_order(db: Session, order_id: int, action: str, changed_by: str = "manager") -> tuple[Order, bool]:
    """Atomically confirm/cancel all lines and add one immutable history record."""
    action = (action or "").strip().lower()
    if action not in {"confirm", "cancel"}:
        raise BusinessError(422, "action phải là 'confirm' hoặc 'cancel'.")
    try:
        _begin_immediate(db)
        order = db.execute(select(Order).where(Order.id == order_id)).scalar_one_or_none()
        if order is None:
            db.rollback()
            raise BusinessError(404, f"Không tìm thấy đơn hàng #{order_id}.")
        if action == "confirm" and order.status == "confirmed":
            db.rollback()
            db.refresh(order)
            return order, True
        if action == "cancel" and order.status == "cancelled":
            db.rollback()
            db.refresh(order)
            return order, True
        if action == "confirm" and order.status == "cancelled":
            db.rollback()
            raise BusinessError(409, "Không thể xác nhận đơn đã hủy.")

        lines = order_lines(db, order)
        quantities: dict[str, float] = {}
        for line in lines:
            quantities[line["grade"]] = quantities.get(line["grade"], 0.0) + line["quantity_kg"]

        if action == "confirm":
            prices: dict[str, float] = {}
            for grade, quantity in quantities.items():
                inventory = db.execute(select(Inventory).where(Inventory.grade == grade)).scalar_one_or_none()
                if inventory is None:
                    db.rollback()
                    raise BusinessError(404, f"Không có mã tồn kho {grade}.")
                available = float(inventory.stock_kg or 0)
                changed = db.execute(
                    update(Inventory)
                    .where(Inventory.grade == grade, Inventory.stock_kg >= quantity)
                    .values(stock_kg=Inventory.stock_kg - quantity)
                )
                if changed.rowcount != 1:
                    db.rollback()
                    raise BusinessError(409, f"Không đủ {grade}: cần {quantity:g} kg, hiện còn {available:g} kg.")
                prices[grade] = float(inventory.price_per_kg or 0)
            items = db.execute(select(OrderItem).where(OrderItem.order_id == order.id)).scalars().all()
            for item in items:
                item.price_per_kg = prices[item.grade]
            order.price_per_kg = prices.get(order.grade_ordered, 0.0)
            order.status = "confirmed"
            order.confirmed_at = utc_now()
        else:
            if order.status == "confirmed":
                for grade, quantity in quantities.items():
                    inventory = db.execute(select(Inventory).where(Inventory.grade == grade)).scalar_one_or_none()
                    if inventory is None:
                        db.rollback()
                        raise BusinessError(409, f"Không thể hoàn kho: không tìm thấy {grade}.")
                    inventory.stock_kg = float(inventory.stock_kg or 0) + quantity
            order.status = "cancelled"
            order.cancelled_at = utc_now()

        db.add(OrderStatusHistory(order_id=order.id, status=order.status, changed_at=utc_now(), changed_by=changed_by, note="Đơn đã được " + ("xác nhận" if action == "confirm" else "hủy")))
        db.commit()
        db.refresh(order)
        return order, False
    except BusinessError:
        if db.in_transaction():
            db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def update_grade_price(db: Session, grade: str, new_price: float, changed_by: str = "manager") -> Inventory:
    selected_grade = validate_grade(grade)
    try:
        price = float(new_price)
    except (TypeError, ValueError) as exc:
        raise BusinessError(422, "new_price phải là số dương.") from exc
    if not math.isfinite(price) or price <= 0 or price > 1_000_000_000:
        raise BusinessError(422, "new_price phải lớn hơn 0 và không vượt 1 tỷ đồng/kg.")
    try:
        _begin_immediate(db)
        item = db.execute(select(Inventory).where(Inventory.grade == selected_grade)).scalar_one_or_none()
        if item is None:
            db.rollback()
            raise BusinessError(404, f"Không có mã tồn kho {selected_grade}.")
        old_price = float(item.price_per_kg or 0)
        if old_price != price:
            item.price_per_kg = price
            db.add(PriceChange(grade=selected_grade, old_price=old_price, new_price=price, changed_at=utc_now(), changed_by=changed_by))
        db.commit()
        db.refresh(item)
        return item
    except BusinessError:
        if db.in_transaction():
            db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def ingest_sorting_event(db: Session, event_id: str, grade: str, weight_kg: float, timestamp: datetime) -> tuple[SortingEvent, bool, float]:
    event_key = (event_id or "").strip()
    if not event_key or len(event_key) > 128:
        raise BusinessError(422, "event_id phải có từ 1 đến 128 ký tự.")
    selected_grade = validate_grade(grade)
    quantity = validate_quantity(weight_kg)
    if quantity > 5_000:
        raise BusinessError(422, "Một sự kiện băng chuyền không được vượt 5.000 kg.")
    event_time = as_utc(timestamp)
    try:
        _begin_immediate(db)
        existing = db.execute(select(SortingEvent).where(SortingEvent.event_id == event_key)).scalar_one_or_none()
        if existing is not None:
            same = existing.grade == selected_grade and math.isclose(float(existing.weight_kg), quantity, rel_tol=1e-9) and as_utc(existing.timestamp) == event_time
            db.rollback()
            if not same:
                raise BusinessError(409, "event_id đã được dùng cho payload khác; tồn kho không thay đổi.")
            db.refresh(existing)
            stock = db.execute(select(Inventory.stock_kg).where(Inventory.grade == selected_grade)).scalar_one_or_none()
            return existing, True, float(stock or 0)
        event = SortingEvent(event_id=event_key, grade=selected_grade, weight_kg=quantity, timestamp=event_time)
        db.add(event)
        db.flush()
        changed = db.execute(update(Inventory).where(Inventory.grade == selected_grade).values(stock_kg=Inventory.stock_kg + quantity))
        if changed.rowcount != 1:
            raise BusinessError(404, f"Không có mã tồn kho {selected_grade}.")
        db.commit()
        db.refresh(event)
        stock = db.execute(select(Inventory.stock_kg).where(Inventory.grade == selected_grade)).scalar_one()
        return event, False, float(stock)
    except BusinessError:
        if db.in_transaction():
            db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


def lookup_customer_order(db: Session, order_id: int, phone: str) -> Order:
    normalized_phone = normalize_phone(phone)
    order = db.execute(select(Order).where(Order.id == order_id, Order.customer_phone == normalized_phone)).scalar_one_or_none()
    if order is None:
        raise BusinessError(404, "Không tìm thấy đơn với mã đơn và số điện thoại đã nhập.")
    return order


def get_low_stock_threshold(db: Session) -> float:
    value = db.get(AppSetting, "low_stock_threshold_kg")
    try:
        return float(value.value) if value else 20.0
    except ValueError:
        return 20.0


def set_low_stock_threshold(db: Session, threshold: float) -> float:
    try:
        value = float(threshold)
    except (TypeError, ValueError) as exc:
        raise BusinessError(422, "threshold_kg phải là số dương.") from exc
    if not math.isfinite(value) or value <= 0 or value > 100_000:
        raise BusinessError(422, "threshold_kg phải trong khoảng (0, 100000].")
    record = db.get(AppSetting, "low_stock_threshold_kg")
    if record is None:
        record = AppSetting(key="low_stock_threshold_kg", value=str(value))
        db.add(record)
    else:
        record.value = str(value)
        record.updated_at = utc_now()
    db.commit()
    return value


def history_for_order(db: Session, order_id: int) -> list[OrderStatusHistory]:
    return db.execute(select(OrderStatusHistory).where(OrderStatusHistory.order_id == order_id).order_by(OrderStatusHistory.changed_at, OrderStatusHistory.id)).scalars().all()


def conversation_unread_count(db: Session, conversation_id: int, recipient: str) -> int:
    sender = "customer" if recipient == "manager" else "manager"
    return int(db.execute(select(func.count(Message.id)).where(Message.conversation_id == conversation_id, Message.sender == sender, Message.read_at.is_(None))).scalar_one())
