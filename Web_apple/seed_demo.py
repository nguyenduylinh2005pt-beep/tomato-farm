"""Seed safe demo inventory/orders only when the database has no business activity."""
from __future__ import annotations

from sqlalchemy import select

from models import AppSetting, Inventory, Order, PriceChange, SessionLocal, SortingEvent
from services import create_draft_order, transition_order

DEMO_INVENTORY = {
    "Grade_1": {"stock_kg": 120.0, "price_per_kg": 48_000.0},
    "Grade_2": {"stock_kg": 85.0, "price_per_kg": 36_000.0},
    "Grade_3": {"stock_kg": 60.0, "price_per_kg": 25_000.0},
}


def main() -> None:
    db = SessionLocal()
    try:
        if db.get(AppSetting, "demo_seed_version"):
            print("Demo seed already applied; no data changed.")
            return
        if db.execute(select(Order.id).limit(1)).first() or db.execute(select(SortingEvent.id).limit(1)).first():
            raise SystemExit("Refusing to seed: database already has orders or conveyor events.")
        rows = db.execute(select(Inventory)).scalars().all()
        if any(float(row.stock_kg or 0) != 0 or float(row.price_per_kg or 0) != 0 for row in rows):
            raise SystemExit("Refusing to seed: inventory is not empty. Use a fresh demo database to avoid overwriting data.")
        for row in rows:
            values = DEMO_INVENTORY.get(row.grade)
            if values:
                old_price = float(row.price_per_kg or 0)
                row.stock_kg = values["stock_kg"]
                row.price_per_kg = values["price_per_kg"]
                db.add(PriceChange(grade=row.grade, old_price=old_price, new_price=values["price_per_kg"], changed_by="demo_seed"))
        db.commit()

        draft = create_draft_order(
            db,
            "0900000001",
            [{"grade": "Grade_1", "quantity_kg": 5}, {"grade": "Grade_2", "quantity_kg": 3}],
            customer_name="Khách demo chờ duyệt",
            address="12 Đường Mẫu, TP. Hồ Chí Minh",
            note="Đơn mẫu ở trạng thái nháp",
            changed_by="demo_seed",
        )
        confirmed = create_draft_order(
            db,
            "0900000002",
            [{"grade": "Grade_1", "quantity_kg": 4}, {"grade": "Grade_3", "quantity_kg": 2}],
            customer_name="Khách demo đã xác nhận",
            address="25 Đường Vườn, Hà Nội",
            changed_by="demo_seed",
        )
        transition_order(db, confirmed.id, "confirm", changed_by="demo_seed")
        db.add(AppSetting(key="demo_seed_version", value="1"))
        db.commit()
        print(f"Seeded demo data: draft order #{draft.id}, confirmed order #{confirmed.id}.")
        print("Initial stock was reduced by the confirmed order lines.")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
