
"""FastAPI backend for Apple Farm orders, inventory, support inbox, and agents."""
from __future__ import annotations

import base64, hashlib, hmac, json, logging, os, threading, time
from collections import defaultdict, deque
from dataclasses import dataclass, field
from datetime import date, datetime, time as day_time, timedelta, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from agent_tools import create_customer_agent, create_manager_agent, send_agent_message
from models import Conversation, Inventory, Message, Order, OrderItem, OrderStatusHistory, PriceChange, SessionLocal, SortingEvent
from services import BusinessError, as_utc, conversation_unread_count, create_draft_order, get_low_stock_threshold, history_for_order, ingest_sorting_event, lookup_customer_order, order_lines, set_low_stock_threshold, transition_order, update_grade_price, validate_grade

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
APP_TIMEZONE = ZoneInfo(os.getenv("APPLE_TIMEZONE", "Asia/Bangkok"))
app = FastAPI(title="Apple Farm API", version="3.0.0")
origins = {v.strip() for v in os.getenv("APPLE_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8501,http://127.0.0.1:8501,http://localhost:8502,http://127.0.0.1:8502").split(",") if v.strip()}
app.add_middleware(CORSMiddleware, allow_origins=sorted(origins), allow_credentials=False, allow_methods=["GET", "POST", "PUT", "PATCH", "OPTIONS"], allow_headers=["Content-Type", "Authorization", "X-Conveyor-Token", "X-Conversation-Session"])


class OrderLineIn(BaseModel):
    grade: str = Field(min_length=1, max_length=32)
    quantity_kg: float = Field(gt=0, le=100_000, allow_inf_nan=False)


class OrderCreate(BaseModel):
    customer_phone: str = Field(min_length=3, max_length=32)
    customer_name: str | None = Field(default=None, max_length=160)
    address: str | None = Field(default=None, max_length=500)
    note: str | None = Field(default=None, max_length=2000)
    items: list[OrderLineIn] | None = None
    grade_ordered: str | None = Field(default=None, max_length=32)
    quantity_kg: float | None = Field(default=None, gt=0, le=100_000, allow_inf_nan=False)

    @model_validator(mode="after")
    def require_items_or_legacy_line(self):
        if not self.items and (not self.grade_ordered or self.quantity_kg is None):
            raise ValueError("Cần items hoặc cặp grade_ordered và quantity_kg.")
        if self.items and len(self.items) > 50:
            raise ValueError("Tối đa 50 dòng sản phẩm mỗi đơn.")
        return self

    def normalized_items(self) -> list[dict]:
        return [i.model_dump() for i in self.items] if self.items else [{"grade": self.grade_ordered, "quantity_kg": self.quantity_kg}]


class SortingEventCreate(BaseModel):
    event_id: str = Field(min_length=1, max_length=128)
    grade: str
    weight_kg: float = Field(gt=0, le=5000, allow_inf_nan=False)
    timestamp: datetime

    @field_validator("event_id")
    @classmethod
    def strip_event_id(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("event_id không được để trống.")
        return value


class PriceUpdate(BaseModel):
    new_price: float = Field(gt=0, le=1_000_000_000, allow_inf_nan=False)


class ChatRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=128)
    message: str = Field(min_length=1, max_length=4000)

    @field_validator("session_id", "message")
    @classmethod
    def strip_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Giá trị không được để trống.")
        return value


class ManagerLogin(BaseModel):
    password: str = Field(min_length=1, max_length=256)


class CustomerOrderLookup(BaseModel):
    order_id: int = Field(gt=0)
    customer_phone: str = Field(min_length=3, max_length=32)


class SettingsUpdate(BaseModel):
    low_stock_threshold_kg: float = Field(gt=0, le=100_000, allow_inf_nan=False)


class ConversationCreate(BaseModel):
    session_id: str = Field(min_length=16, max_length=128)
    customer_phone: str | None = Field(default=None, max_length=32)


class CustomerMessageCreate(BaseModel):
    session_id: str = Field(min_length=16, max_length=128)
    body: str = Field(min_length=1, max_length=4000)

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Nội dung tin nhắn không được để trống.")
        return value


class ManagerReply(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class ConversationStatusUpdate(BaseModel):
    status: str

    @field_validator("status")
    @classmethod
    def valid_status(cls, value: str) -> str:
        if value not in {"open", "resolved"}:
            raise ValueError("status phải là open hoặc resolved.")
        return value


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _jwt_secret() -> bytes:
    secret = os.getenv("APPLE_JWT_SECRET", "")
    if len(secret) < 32:
        raise HTTPException(status_code=503, detail="APPLE_JWT_SECRET chưa được cấu hình đủ mạnh.")
    return secret.encode()


def _make_access_token() -> tuple[str, int]:
    now, ttl = int(time.time()), 8 * 60 * 60
    head = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    body = _b64url(json.dumps({"sub": "manager", "iat": now, "exp": now + ttl}, separators=(",", ":")).encode())
    signing = f"{head}.{body}"
    return f"{signing}.{_b64url(hmac.new(_jwt_secret(), signing.encode(), hashlib.sha256).digest())}", ttl


def _valid_manager_jwt(token: str) -> bool:
    try:
        head, body, signature = token.split(".")
        signing = f"{head}.{body}"
        expected = _b64url(hmac.new(_jwt_secret(), signing.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return False
        decode = lambda s: json.loads(base64.urlsafe_b64decode(s + "=" * (-len(s) % 4)))
        claims = decode(body)
        return decode(head).get("alg") == "HS256" and claims.get("sub") == "manager" and int(claims.get("exp", 0)) > int(time.time())
    except (ValueError, TypeError, KeyError, json.JSONDecodeError, HTTPException):
        return False


def require_manager(authorization: str | None = Header(default=None)) -> None:
    if authorization and authorization.lower().startswith("bearer "):
        if _valid_manager_jwt(authorization[7:].strip()):
            return
        raise HTTPException(status_code=401, detail="Manager JWT không hợp lệ hoặc đã hết hạn.")
    raise HTTPException(status_code=401, detail="Cần đăng nhập Manager.")


def require_conveyor(x_conveyor_token: str | None = Header(default=None, alias="X-Conveyor-Token")) -> None:
    expected = os.getenv("APPLE_CONVEYOR_TOKEN", "")
    if not expected:
        raise HTTPException(status_code=503, detail="Chưa cấu hình APPLE_CONVEYOR_TOKEN.")
    if not x_conveyor_token or not hmac.compare_digest(x_conveyor_token, expected):
        raise HTTPException(status_code=401, detail="Thiếu hoặc sai token băng chuyền.")


_rate_lock = threading.Lock()
_rate_hits: dict[str, deque[float]] = defaultdict(deque)


def _check_rate_limit(key: str, limit: int, window_seconds: int) -> None:
    now = time.monotonic()
    with _rate_lock:
        queue = _rate_hits[key]
        while queue and now - queue[0] > window_seconds:
            queue.popleft()
        if len(queue) >= limit:
            retry = max(1, int(window_seconds - (now - queue[0])))
            raise HTTPException(status_code=429, detail="Quá nhiều yêu cầu. Vui lòng thử lại sau.", headers={"Retry-After": str(retry)})
        queue.append(now)

@dataclass
class AgentSession:
    client: Any
    chat: Any
    last_used: float = field(default_factory=time.monotonic)
    lock: threading.Lock = field(default_factory=threading.Lock)


_agent_sessions: dict[tuple[str, str], AgentSession] = {}
_agent_sessions_lock = threading.Lock()
_SESSION_TTL_SECONDS = 3600
_MAX_AGENT_SESSIONS = 500


def _close_client(client: Any) -> None:
    try:
        client.close()
    except Exception:
        logger.debug("Could not close agent client", exc_info=True)


def get_or_create_agent_session(role: str, session_id: str) -> AgentSession:
    key, now = (role, session_id), time.monotonic()
    expired = []
    with _agent_sessions_lock:
        for old_key, entry in list(_agent_sessions.items()):
            if now - entry.last_used > _SESSION_TTL_SECONDS:
                expired.append(_agent_sessions.pop(old_key))
        current = _agent_sessions.get(key)
        if current:
            current.last_used = now
    for item in expired:
        _close_client(item.client)
    if current:
        return current
    creator = create_customer_agent if role == "customer" else create_manager_agent
    client, chat, _ = creator()
    candidate, discarded = AgentSession(client=client, chat=chat), None
    with _agent_sessions_lock:
        current = _agent_sessions.get(key)
        if current is None:
            if len(_agent_sessions) >= _MAX_AGENT_SESSIONS:
                oldest = min(_agent_sessions, key=lambda k: _agent_sessions[k].last_used)
                discarded = _agent_sessions.pop(oldest)
            _agent_sessions[key] = candidate
            current = candidate
        else:
            discarded = candidate
            current.last_used = time.monotonic()
    if discarded:
        _close_client(discarded.client)
    return current


def _agent_chat(role: str, payload: ChatRequest) -> dict:
    try:
        agent = get_or_create_agent_session(role, payload.session_id)
        with agent.lock:
            agent.last_used = time.monotonic()
            result = send_agent_message(agent.chat, payload.message, role)
        if isinstance(result, str):
            result = {"text": result, "cards": [], "action_proposal": None, "action_proposals": []}
        text_value = str(result.get("text") or "")
        payload_out: dict[str, Any] = {
            "session_id": payload.session_id,
            "text": text_value,
            "answer": text_value,
            "cards": result.get("cards", []),
            "action_proposal": result.get("action_proposal"),
        }
        if role == "manager":
            # `action_proposals` is the primary array; `action_proposal` stays for legacy compatibility.
            payload_out["action_proposals"] = result.get("action_proposals") or []
        return payload_out
    except Exception as exc:
        logger.exception("%s agent request failed", role)
        code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
        if code == 429:
            message = "Trợ lý đang nhận nhiều yêu cầu. Vui lòng thử lại sau ít phút."
        elif code == 503:
            message = "Dịch vụ AI đang bận. Vui lòng thử lại sau ít phút."
        elif code == 504:
            message = "Dịch vụ AI phản hồi quá thời hạn. Vui lòng thử lại sau."
        elif role == "manager":
            message = "Trợ lý chưa hoàn tất. Kiểm tra trạng thái đơn trên Dashboard trước khi thử lại lệnh."
        else:
            message = "Trợ lý chưa hoàn tất. Nếu vừa đặt hàng, tra đơn bằng mã đơn và số điện thoại trước khi thử lại."
        err_out: dict[str, Any] = {
            "session_id": payload.session_id,
            "text": message,
            "answer": message,
            "cards": [],
            "action_proposal": None,
        }
        if role == "manager":
            err_out["action_proposals"] = []
        return err_out


def _now_range(day: date) -> tuple[datetime, datetime]:
    start_local = datetime.combine(day, day_time.min, tzinfo=APP_TIMEZONE)
    end_local = datetime.combine(day + timedelta(days=1), day_time.min, tzinfo=APP_TIMEZONE)
    return start_local.astimezone(timezone.utc), end_local.astimezone(timezone.utc)


def _serialize_order(db: Session, order: Order, include_history: bool = True) -> dict:
    items = order_lines(db, order)
    total = sum(row["quantity_kg"] * row["price_per_kg"] for row in items)
    history = history_for_order(db, order.id) if include_history else []
    return {
        "id": order.id, "customer_phone": order.customer_phone, "customer_name": order.customer_name,
        "address": order.address, "note": order.note, "grade_ordered": order.grade_ordered,
        "quantity_kg": float(order.quantity_kg), "items": items, "status": order.status,
        "price_per_kg": float(order.price_per_kg or 0), "total_vnd": round(total, 2),
        "created_at": as_utc(order.created_at).isoformat() if order.created_at else None,
        "confirmed_at": as_utc(order.confirmed_at).isoformat() if order.confirmed_at else None,
        "cancelled_at": as_utc(order.cancelled_at).isoformat() if order.cancelled_at else None,
        "status_history": [{"status": h.status, "changed_at": as_utc(h.changed_at).isoformat(), "changed_by": h.changed_by, "note": h.note} for h in history],
    }


def _order_revenue(db: Session, order: Order) -> float:
    return sum(row["quantity_kg"] * row["price_per_kg"] for row in order_lines(db, order))


def _message_payload(row: Message) -> dict:
    return {"id": row.id, "conversation_id": row.conversation_id, "sender": row.sender, "body": row.body, "status": row.status, "created_at": as_utc(row.created_at).isoformat(), "read_at": as_utc(row.read_at).isoformat() if row.read_at else None}


def _get_customer_conversation(db: Session, conversation_id: int, session_id: str) -> Conversation:
    conv = db.get(Conversation, conversation_id)
    if conv is None or not hmac.compare_digest(conv.session_id, session_id):
        raise HTTPException(status_code=404, detail="Không tìm thấy cuộc hội thoại.")
    return conv


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/api/auth/manager/login")
def manager_login(payload: ManagerLogin, request: Request) -> dict:
    ip = request.client.host if request.client else "unknown"
    _check_rate_limit(f"manager-login:{ip}", 10, 900)
    expected = os.getenv("APPLE_MANAGER_PASSWORD", "")
    if not expected:
        raise HTTPException(status_code=503, detail="Chưa cấu hình APPLE_MANAGER_PASSWORD.")
    if not hmac.compare_digest(payload.password, expected):
        raise HTTPException(status_code=401, detail="Sai mật khẩu Manager.")
    token, ttl = _make_access_token()
    return {"access_token": token, "token_type": "bearer", "expires_in": ttl}


@app.get("/api/inventory")
def list_inventory(db: Session = Depends(get_db)) -> list[dict]:
    rows = db.execute(select(Inventory).order_by(Inventory.grade)).scalars().all()
    return [{"id": r.id, "grade": r.grade, "stock_kg": float(r.stock_kg or 0), "price_per_kg": float(r.price_per_kg or 0)} for r in rows]


@app.post("/api/sorting-events", status_code=201, dependencies=[Depends(require_conveyor)])
def receive_sorting_event(payload: SortingEventCreate, response: Response, db: Session = Depends(get_db)) -> dict:
    try:
        event, duplicate, stock = ingest_sorting_event(db, payload.event_id, payload.grade, payload.weight_kg, payload.timestamp)
        if duplicate:
            response.status_code = 200
        return {"event_id": event.event_id, "grade": event.grade, "weight_kg": event.weight_kg, "timestamp": as_utc(event.timestamp).isoformat(), "duplicate": duplicate, "current_stock_kg": stock}
    except BusinessError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not save sorting event")
        raise HTTPException(status_code=503, detail="Không lưu được sự kiện phân loại.") from exc


@app.get("/api/sorting-events", dependencies=[Depends(require_manager)])
def list_sorting_events(limit: int = Query(default=100, ge=1, le=500), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.execute(select(SortingEvent).order_by(SortingEvent.timestamp.desc(), SortingEvent.id.desc()).limit(limit)).scalars().all()
    return [{"event_id": r.event_id, "grade": r.grade, "weight_kg": float(r.weight_kg), "timestamp": as_utc(r.timestamp).isoformat()} for r in rows]


@app.post("/api/orders", status_code=201)
def create_order(payload: OrderCreate, db: Session = Depends(get_db)) -> dict:
    try:
        order = create_draft_order(db, payload.customer_phone, payload.normalized_items(), payload.customer_name, payload.address, payload.note)
        return _serialize_order(db, order)
    except BusinessError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not create draft order")
        raise HTTPException(status_code=503, detail="Không lưu được đơn nháp.") from exc


@app.get("/api/orders", dependencies=[Depends(require_manager)])
def list_orders(status_filter: str | None = Query(default=None, alias="status"), limit: int = Query(default=200, ge=1, le=1000), db: Session = Depends(get_db)) -> list[dict]:
    if status_filter and status_filter not in {"draft", "confirmed", "cancelled"}:
        raise HTTPException(status_code=422, detail="status phải là draft, confirmed hoặc cancelled.")
    query = select(Order).order_by(Order.id.desc()).limit(limit)
    if status_filter:
        query = query.where(Order.status == status_filter)
    return [_serialize_order(db, row, include_history=False) for row in db.execute(query).scalars().all()]

@app.get("/api/manager/orders", dependencies=[Depends(require_manager)])
def list_manager_orders(page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=100), status_filter: str | None = Query(default=None, alias="status"), q: str | None = Query(default=None, max_length=100), date_from: date | None = None, date_to: date | None = None, db: Session = Depends(get_db)) -> dict:
    if status_filter and status_filter not in {"draft", "confirmed", "cancelled"}:
        raise HTTPException(status_code=422, detail="status phải là draft, confirmed hoặc cancelled.")
    filters = []
    if status_filter:
        filters.append(Order.status == status_filter)
    if q:
        term = q.strip()
        filters.append((Order.id == int(term)) | Order.customer_phone.contains(term) if term.isdigit() else Order.customer_phone.contains(term) | Order.customer_name.contains(term))
    if date_from:
        filters.append(Order.created_at >= _now_range(date_from)[0])
    if date_to:
        filters.append(Order.created_at < _now_range(date_to)[1])
    query, count_query = select(Order), select(func.count(Order.id))
    if filters:
        query, count_query = query.where(*filters), count_query.where(*filters)
    total = int(db.execute(count_query).scalar_one())
    rows = db.execute(query.order_by(Order.id.desc()).offset((page - 1) * page_size).limit(page_size)).scalars().all()
    return {"items": [_serialize_order(db, row) for row in rows], "page": page, "page_size": page_size, "total": total, "pages": (total + page_size - 1) // page_size}


@app.get("/api/manager/orders/{order_id}", dependencies=[Depends(require_manager)])
def get_manager_order(order_id: int, db: Session = Depends(get_db)) -> dict:
    order = db.get(Order, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy đơn hàng.")
    return _serialize_order(db, order)


@app.post("/api/orders/{order_id}/confirm", dependencies=[Depends(require_manager)])
def confirm_order(order_id: int, db: Session = Depends(get_db)) -> dict:
    try:
        order, repeated = transition_order(db, order_id, "confirm")
        return {"order": _serialize_order(db, order), "already_done": repeated, "message": "Đơn đã xác nhận trước đó; kho không bị trừ lần nữa." if repeated else "Đã xác nhận đơn và trừ kho."}
    except BusinessError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@app.post("/api/orders/{order_id}/cancel", dependencies=[Depends(require_manager)])
def cancel_order(order_id: int, db: Session = Depends(get_db)) -> dict:
    try:
        order, repeated = transition_order(db, order_id, "cancel")
        return {"order": _serialize_order(db, order), "already_done": repeated, "message": "Đơn đã hủy trước đó; kho không thay đổi lần nữa." if repeated else "Đã hủy đơn; đơn đã xác nhận được hoàn kho."}
    except BusinessError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@app.post("/api/customer/orders/lookup")
def customer_order_lookup(payload: CustomerOrderLookup, request: Request, db: Session = Depends(get_db)) -> dict:
    ip = request.client.host if request.client else "unknown"
    phone_hash = hashlib.sha256(payload.customer_phone.encode()).hexdigest()[:16]
    _check_rate_limit(f"order-lookup:{ip}:{phone_hash}", 5, 600)
    try:
        order = lookup_customer_order(db, payload.order_id, payload.customer_phone)
        return {"order": _serialize_order(db, order)}
    except BusinessError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@app.put("/api/inventory/{grade}/price", dependencies=[Depends(require_manager)])
def set_price(grade: str, payload: PriceUpdate, db: Session = Depends(get_db)) -> dict:
    try:
        item = update_grade_price(db, grade, payload.new_price)
        return {"grade": item.grade, "price_per_kg": item.price_per_kg}
    except BusinessError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@app.get("/api/inventory/{grade}/price-history", dependencies=[Depends(require_manager)])
def price_history(grade: str, limit: int = Query(default=50, ge=1, le=200), db: Session = Depends(get_db)) -> list[dict]:
    try:
        grade = validate_grade(grade)
    except BusinessError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    rows = db.execute(select(PriceChange).where(PriceChange.grade == grade).order_by(PriceChange.changed_at.desc(), PriceChange.id.desc()).limit(limit)).scalars().all()
    return [{"id": r.id, "grade": r.grade, "old_price": r.old_price, "new_price": r.new_price, "changed_at": as_utc(r.changed_at).isoformat(), "changed_by": r.changed_by} for r in rows]


@app.get("/api/manager/summary", dependencies=[Depends(require_manager)])
def manager_summary(day: date = Query(default_factory=lambda: datetime.now(APP_TIMEZONE).date()), db: Session = Depends(get_db)) -> dict:
    start, end = _now_range(day)
    created = int(db.execute(select(func.count(Order.id)).where(Order.created_at >= start, Order.created_at < end)).scalar_one())
    drafts = int(db.execute(select(func.count(Order.id)).where(Order.status == "draft")).scalar_one())
    stock = db.execute(select(Inventory).order_by(Inventory.grade)).scalars().all()
    threshold = get_low_stock_threshold(db)
    low = [{"grade": r.grade, "stock_kg": float(r.stock_kg or 0)} for r in stock if float(r.stock_kg or 0) <= threshold]
    confirmed = db.execute(select(Order).where(Order.status == "confirmed", Order.confirmed_at >= start, Order.confirmed_at < end)).scalars().all()
    return {"date": day.isoformat(), "revenue_vnd": round(sum(_order_revenue(db, r) for r in confirmed), 2), "orders_today": created, "draft_orders": drafts, "low_stock_count": len(low), "low_stock_threshold_kg": threshold, "low_stock_items": low}


@app.get("/api/manager/analytics/revenue", dependencies=[Depends(require_manager)])
def revenue_analytics(days: int = Query(default=30, ge=1, le=365), db: Session = Depends(get_db)) -> dict:
    today = datetime.now(APP_TIMEZONE).date()
    first = today - timedelta(days=days - 1)
    _, last_end = _now_range(today)
    history = db.execute(select(Order, OrderStatusHistory.changed_at).join(OrderStatusHistory, OrderStatusHistory.order_id == Order.id).where(Order.status == "confirmed", OrderStatusHistory.status == "confirmed", OrderStatusHistory.changed_at >= _now_range(first)[0], OrderStatusHistory.changed_at < last_end)).all()
    totals = {(first + timedelta(days=i)).isoformat(): 0.0 for i in range(days)}
    for order, changed_at in history:
        key = as_utc(changed_at).astimezone(APP_TIMEZONE).date().isoformat()
        if key in totals:
            totals[key] += _order_revenue(db, order)
    return {"days": days, "currency": "VND", "series": [{"date": k, "revenue_vnd": round(v, 2)} for k, v in totals.items()]}


@app.get("/api/manager/settings", dependencies=[Depends(require_manager)])
def manager_settings(db: Session = Depends(get_db)) -> dict:
    return {"low_stock_threshold_kg": get_low_stock_threshold(db)}


@app.put("/api/manager/settings", dependencies=[Depends(require_manager)])
def update_manager_settings(payload: SettingsUpdate, db: Session = Depends(get_db)) -> dict:
    try:
        return {"low_stock_threshold_kg": set_low_stock_threshold(db, payload.low_stock_threshold_kg)}
    except BusinessError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


@app.post("/api/customer/conversations", status_code=201)
def create_conversation(payload: ConversationCreate, request: Request, db: Session = Depends(get_db)) -> dict:
    ip = request.client.host if request.client else "unknown"
    _check_rate_limit(f"conversation-create:{ip}", 20, 3600)
    phone = None
    if payload.customer_phone:
        from services import normalize_phone
        try:
            phone = normalize_phone(payload.customer_phone)
        except BusinessError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    conv = Conversation(session_id=payload.session_id, customer_phone=phone, status="open")
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return {"id": conv.id, "session_id": conv.session_id, "customer_phone": conv.customer_phone, "status": conv.status, "created_at": as_utc(conv.created_at).isoformat()}


@app.post("/api/customer/conversations/{conversation_id}/messages", status_code=201)
def customer_send_message(conversation_id: int, payload: CustomerMessageCreate, db: Session = Depends(get_db)) -> dict:
    conv = _get_customer_conversation(db, conversation_id, payload.session_id)
    if conv.status == "resolved":
        raise HTTPException(status_code=409, detail="Cuộc hội thoại đã đóng; hãy mở hội thoại mới.")
    msg = Message(conversation_id=conv.id, sender="customer", body=payload.body, status="sent")
    conv.updated_at = datetime.now(timezone.utc)
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return _message_payload(msg)


@app.get("/api/customer/conversations/{conversation_id}/messages")
def customer_get_messages(conversation_id: int, session_id: str = Header(min_length=16, max_length=128, alias="X-Conversation-Session"), db: Session = Depends(get_db)) -> dict:
    conv = _get_customer_conversation(db, conversation_id, session_id)
    now = datetime.now(timezone.utc)
    db.query(Message).filter(Message.conversation_id == conv.id, Message.sender == "manager", Message.read_at.is_(None)).update({Message.read_at: now, Message.status: "read"}, synchronize_session=False)
    db.commit()
    rows = db.execute(select(Message).where(Message.conversation_id == conv.id).order_by(Message.id)).scalars().all()
    return {"conversation_id": conv.id, "messages": [_message_payload(r) for r in rows]}


@app.get("/api/customer/conversations/{conversation_id}/unread")
def customer_unread_count(conversation_id: int, session_id: str = Header(min_length=16, max_length=128, alias="X-Conversation-Session"), db: Session = Depends(get_db)) -> dict:
    conv = _get_customer_conversation(db, conversation_id, session_id)
    count = int(db.execute(select(func.count(Message.id)).where(Message.conversation_id == conv.id, Message.sender == "manager", Message.read_at.is_(None))).scalar_one())
    return {"unread_count": count}


@app.get("/api/manager/conversations", dependencies=[Depends(require_manager)])
def manager_conversations(status_filter: str = Query(default="open", alias="status"), page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=100), q: str | None = Query(default=None, max_length=100), db: Session = Depends(get_db)) -> dict:
    if status_filter not in {"open", "resolved", "all"}:
        raise HTTPException(status_code=422, detail="status phải là open, resolved hoặc all.")
    query, count_query = select(Conversation), select(func.count(Conversation.id))
    if status_filter != "all":
        query, count_query = query.where(Conversation.status == status_filter), count_query.where(Conversation.status == status_filter)
    if q:
        query, count_query = query.where(Conversation.customer_phone.contains(q) | Conversation.session_id.contains(q)), count_query.where(Conversation.customer_phone.contains(q) | Conversation.session_id.contains(q))
    total = int(db.execute(count_query).scalar_one())
    rows = db.execute(query.order_by(Conversation.updated_at.desc()).offset((page - 1) * page_size).limit(page_size)).scalars().all()
    items = []
    for conv in rows:
        last = db.execute(select(Message).where(Message.conversation_id == conv.id).order_by(Message.id.desc()).limit(1)).scalar_one_or_none()
        items.append({"id": conv.id, "customer_phone": conv.customer_phone, "status": conv.status, "updated_at": as_utc(conv.updated_at).isoformat(), "unread_count": conversation_unread_count(db, conv.id, "manager"), "last_message": last.body[:160] if last else None})
    unread = int(db.execute(select(func.count(Message.id)).where(Message.sender == "customer", Message.read_at.is_(None))).scalar_one())
    return {"items": items, "page": page, "page_size": page_size, "total": total, "unread_total": unread}


@app.get("/api/manager/conversations/{conversation_id}/messages", dependencies=[Depends(require_manager)])
def manager_get_messages(conversation_id: int, db: Session = Depends(get_db)) -> dict:
    conv = db.get(Conversation, conversation_id)
    if conv is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy cuộc hội thoại.")
    now = datetime.now(timezone.utc)
    db.query(Message).filter(Message.conversation_id == conv.id, Message.sender == "customer", Message.read_at.is_(None)).update({Message.read_at: now, Message.status: "read"}, synchronize_session=False)
    db.commit()
    rows = db.execute(select(Message).where(Message.conversation_id == conv.id).order_by(Message.id)).scalars().all()
    return {"conversation_id": conv.id, "messages": [_message_payload(r) for r in rows]}


@app.post("/api/manager/conversations/{conversation_id}/reply", status_code=201, dependencies=[Depends(require_manager)])
def manager_reply(conversation_id: int, payload: ManagerReply, db: Session = Depends(get_db)) -> dict:
    conv = db.get(Conversation, conversation_id)
    if conv is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy cuộc hội thoại.")
    db.query(Message).filter(Message.conversation_id == conv.id, Message.sender == "customer", Message.status == "read").update({Message.status: "replied"}, synchronize_session=False)
    msg = Message(conversation_id=conv.id, sender="manager", body=payload.body.strip(), status="sent")
    conv.status, conv.updated_at = "open", datetime.now(timezone.utc)
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return _message_payload(msg)


@app.patch("/api/manager/conversations/{conversation_id}", dependencies=[Depends(require_manager)])
def manager_update_conversation(conversation_id: int, payload: ConversationStatusUpdate, db: Session = Depends(get_db)) -> dict:
    conv = db.get(Conversation, conversation_id)
    if conv is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy cuộc hội thoại.")
    conv.status, conv.updated_at = payload.status, datetime.now(timezone.utc)
    db.commit()
    return {"id": conv.id, "status": conv.status, "updated_at": as_utc(conv.updated_at).isoformat()}


@app.get("/api/manager/messages/unread-count", dependencies=[Depends(require_manager)])
def manager_unread_count(db: Session = Depends(get_db)) -> dict:
    count = int(db.execute(select(func.count(Message.id)).where(Message.sender == "customer", Message.read_at.is_(None))).scalar_one())
    return {"unread_count": count}


@app.post("/api/chat/customer")
def customer_chat(payload: ChatRequest) -> dict:
    return _agent_chat("customer", payload)


@app.post("/api/chat/manager", dependencies=[Depends(require_manager)])
def manager_chat(payload: ChatRequest) -> dict:
    return _agent_chat("manager", payload)


_DIST_DIR = (Path(__file__).resolve().parent / "frontend" / "dist").resolve()
if os.getenv("APPLE_SERVE_FRONTEND") == "1" and (_DIST_DIR / "index.html").is_file():
    _assets_dir = _DIST_DIR / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (_DIST_DIR / full_path).resolve()
        if full_path and candidate.is_relative_to(_DIST_DIR) and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(_DIST_DIR / "index.html")
