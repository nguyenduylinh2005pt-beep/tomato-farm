"""SQLAlchemy schema and idempotent SQLite migrations for Apple Farm."""
from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    create_engine,
    inspect,
)
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.engine import URL
from sqlalchemy.orm import declarative_base, sessionmaker

VALID_GRADES = ("Grade_1", "Grade_2", "Grade_3")
ORDER_STATUSES = ("draft", "confirmed", "cancelled")
now_utc = lambda: datetime.now(timezone.utc)

Base = declarative_base()


class Inventory(Base):
    __tablename__ = "inventory"

    id = Column(Integer, primary_key=True, index=True)
    grade = Column(String(32), unique=True, nullable=False, index=True)
    stock_kg = Column(Float, nullable=False, default=0.0)
    price_per_kg = Column(Float, nullable=False, default=0.0)


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    customer_phone = Column(String(32), nullable=False, index=True)
    customer_name = Column(String(160), nullable=True)
    address = Column(String(500), nullable=True)
    note = Column(Text, nullable=True)
    # Legacy single-line columns remain populated for old clients and migrated rows.
    grade_ordered = Column(String(32), nullable=False, index=True)
    quantity_kg = Column(Float, nullable=False)
    status = Column(String(16), nullable=False, default="draft", index=True)
    price_per_kg = Column(Float, nullable=False, default=0.0)
    created_at = Column(DateTime(timezone=True), nullable=True, default=now_utc)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    cancelled_at = Column(DateTime(timezone=True), nullable=True)


class OrderItem(Base):
    __tablename__ = "order_items"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    grade = Column(String(32), nullable=False, index=True)
    quantity_kg = Column(Float, nullable=False)
    price_per_kg = Column(Float, nullable=False, default=0.0)


class OrderStatusHistory(Base):
    __tablename__ = "order_status_history"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(16), nullable=False)
    changed_at = Column(DateTime(timezone=True), nullable=False, default=now_utc, index=True)
    changed_by = Column(String(80), nullable=False, default="system")
    note = Column(String(300), nullable=True)


class SortingEvent(Base):
    __tablename__ = "sorting_events"

    id = Column(Integer, primary_key=True, index=True)
    event_id = Column(String(128), nullable=False, unique=True, index=True)
    grade = Column(String(32), nullable=False, index=True)
    weight_kg = Column(Float, nullable=False)
    timestamp = Column(DateTime(timezone=True), nullable=False, index=True)


class PriceChange(Base):
    __tablename__ = "price_changes"

    id = Column(Integer, primary_key=True, index=True)
    grade = Column(String(32), nullable=False, index=True)
    old_price = Column(Float, nullable=False)
    new_price = Column(Float, nullable=False)
    changed_at = Column(DateTime(timezone=True), nullable=False, default=now_utc, index=True)
    changed_by = Column(String(80), nullable=False, default="manager")


class AppSetting(Base):
    __tablename__ = "app_settings"

    key = Column(String(80), primary_key=True)
    value = Column(String(500), nullable=False)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=now_utc, onupdate=now_utc)


class Conversation(Base):
    __tablename__ = "conversations"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(128), nullable=False, index=True)
    customer_phone = Column(String(32), nullable=True, index=True)
    status = Column(String(16), nullable=False, default="open", index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=now_utc)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=now_utc, index=True)


class Message(Base):
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    sender = Column(String(16), nullable=False)  # customer | manager
    body = Column(Text, nullable=False)
    status = Column(String(16), nullable=False, default="sent")  # sent | read | replied
    created_at = Column(DateTime(timezone=True), nullable=False, default=now_utc, index=True)
    read_at = Column(DateTime(timezone=True), nullable=True)


Index("ix_sorting_events_timestamp_grade", SortingEvent.timestamp, SortingEvent.grade)
Index("ix_order_history_order_time", OrderStatusHistory.order_id, OrderStatusHistory.changed_at)
Index("ix_conversation_status_updated", Conversation.status, Conversation.updated_at)

DATABASE_PATH = Path(os.getenv("APPLE_DATABASE_PATH", str(Path(__file__).resolve().with_name("apple_farm.db")))).resolve()
DATABASE_URL = URL.create("sqlite", database=str(DATABASE_PATH))
engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False, "timeout": 30},
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def init_db() -> None:
    """Create new tables, migrate old order columns and backfill legacy rows once."""
    Base.metadata.create_all(bind=engine)
    order_columns = {column["name"] for column in inspect(engine).get_columns("orders")}
    additions = {
        "customer_name": "VARCHAR(160)",
        "address": "VARCHAR(500)",
        "note": "TEXT",
        "confirmed_at": "DATETIME",
        "cancelled_at": "DATETIME",
        "price_per_kg": "FLOAT NOT NULL DEFAULT 0",
        "created_at": "DATETIME",
    }
    with engine.begin() as connection:
        for column_name, column_sql in additions.items():
            if column_name not in order_columns:
                connection.exec_driver_sql(f"ALTER TABLE orders ADD COLUMN {column_name} {column_sql}")
        connection.execute(
            sqlite_insert(Inventory)
            .values([{"grade": grade, "stock_kg": 0.0, "price_per_kg": 0.0} for grade in VALID_GRADES])
            .on_conflict_do_nothing(index_elements=[Inventory.grade])
        )
        connection.execute(
            sqlite_insert(AppSetting)
            .values(key="low_stock_threshold_kg", value="20")
            .on_conflict_do_nothing(index_elements=[AppSetting.key])
        )
        # Preserve every existing single-grade order as one order item.
        connection.exec_driver_sql(
            """INSERT INTO order_items (order_id, grade, quantity_kg, price_per_kg)
               SELECT o.id, o.grade_ordered, o.quantity_kg, COALESCE(o.price_per_kg, 0)
               FROM orders o
               WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id)"""
        )
        # Existing DBs cannot reconstruct earlier transitions; record their current state once.
        connection.exec_driver_sql(
            """INSERT INTO order_status_history (order_id, status, changed_at, changed_by, note)
               SELECT o.id, o.status, COALESCE(o.created_at, CURRENT_TIMESTAMP), 'migration',
                      'Trạng thái hiện tại đã được nhập khi nâng cấp database'
               FROM orders o
               WHERE NOT EXISTS (
                   SELECT 1 FROM order_status_history h WHERE h.order_id = o.id
               )"""
        )
        connection.exec_driver_sql(
            """UPDATE orders SET confirmed_at = (
                   SELECT changed_at FROM order_status_history
                   WHERE order_id = orders.id AND status = 'confirmed'
                   ORDER BY changed_at DESC LIMIT 1
               ) WHERE status = 'confirmed' AND confirmed_at IS NULL"""
        )
        connection.exec_driver_sql(
            """UPDATE orders SET cancelled_at = (
                   SELECT changed_at FROM order_status_history
                   WHERE order_id = orders.id AND status = 'cancelled'
                   ORDER BY changed_at DESC LIMIT 1
               ) WHERE status = 'cancelled' AND cancelled_at IS NULL"""
        )


init_db()
