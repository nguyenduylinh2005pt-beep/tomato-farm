"""Integration checks for Stage 0 API behavior; uses an isolated temporary SQLite DB."""
import atexit
import json
import os
import sqlite3
import shutil
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

_TEST_ROOT = tempfile.mkdtemp(prefix="apple-farm-tests-")
os.environ["APPLE_DATABASE_PATH"] = str(Path(_TEST_ROOT) / "test.db")
os.environ["APPLE_MANAGER_PASSWORD"] = "test-manager-password"
os.environ["APPLE_JWT_SECRET"] = "test-jwt-secret-value-at-least-32-bytes"
os.environ["APPLE_CONVEYOR_TOKEN"] = "test-conveyor-token"
os.environ.pop("GEMINI_API_KEY", None)  # Never send external requests from the test suite.

import agent_tools
import main
import models
from fastapi.testclient import TestClient
from sqlalchemy import func, select


def _cleanup():
    models.engine.dispose()
    shutil.rmtree(_TEST_ROOT, ignore_errors=True)


atexit.register(_cleanup)


class Stage0IntegrationTests(unittest.TestCase):
    def setUp(self):
        db = models.SessionLocal()
        for entity in (models.Message, models.Conversation, models.OrderStatusHistory, models.OrderItem, models.PriceChange, models.SortingEvent, models.Order):
            db.query(entity).delete()
        for item in db.execute(select(models.Inventory)).scalars():
            item.stock_kg, item.price_per_kg = 0.0, 0.0
        for setting in db.execute(select(models.AppSetting)).scalars():
            if setting.key == "low_stock_threshold_kg":
                setting.value = "20"
            else:
                db.delete(setting)
        db.commit()
        db.close()
        main._rate_hits.clear()
        self.client = TestClient(main.app)
        self.manager_headers = {"Authorization": f"Bearer {self._login()}"}

    def tearDown(self):
        self.client.close()

    def _login(self):
        response = self.client.post("/api/auth/manager/login", json={"password": "test-manager-password"})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["access_token"]

    def _stock(self, grade):
        return next(x["stock_kg"] for x in self.client.get("/api/inventory").json() if x["grade"] == grade)

    def test_multiline_order_lifecycle_and_customer_lookup(self):
        db = models.SessionLocal()
        for grade, stock, price in (("Grade_1", 10, 100_000), ("Grade_2", 20, 50_000)):
            row = db.execute(select(models.Inventory).where(models.Inventory.grade == grade)).scalar_one()
            row.stock_kg, row.price_per_kg = stock, price
        db.commit(); db.close()
        payload = {"customer_phone": "0901234567", "customer_name": "Nguyen An", "address": "12 Duong Mau", "note": "Giao buoi sang", "items": [{"grade": "Grade_1", "quantity_kg": 2}, {"grade": "Grade_2", "quantity_kg": 3}]}
        created = self.client.post("/api/orders", json=payload)
        self.assertEqual(created.status_code, 201, created.text)
        order = created.json()
        self.assertEqual(order["status"], "draft")
        self.assertEqual(len(order["items"]), 2)
        self.assertEqual(len(order["status_history"]), 1)
        self.assertEqual((self._stock("Grade_1"), self._stock("Grade_2")), (10, 20))
        wrong = self.client.post("/api/customer/orders/lookup", json={"order_id": order["id"], "customer_phone": "0909999999"})
        self.assertEqual(wrong.status_code, 404)
        looked_up = self.client.post("/api/customer/orders/lookup", json={"order_id": order["id"], "customer_phone": payload["customer_phone"]})
        self.assertEqual(looked_up.status_code, 200)
        confirmed = self.client.post(f"/api/orders/{order['id']}/confirm", headers=self.manager_headers)
        self.assertEqual(confirmed.status_code, 200, confirmed.text)
        self.assertEqual((self._stock("Grade_1"), self._stock("Grade_2")), (8, 17))
        self.assertEqual(confirmed.json()["order"]["status_history"][-1]["status"], "confirmed")
        repeated = self.client.post(f"/api/orders/{order['id']}/confirm", headers=self.manager_headers)
        self.assertTrue(repeated.json()["already_done"])
        self.assertEqual((self._stock("Grade_1"), self._stock("Grade_2")), (8, 17))
        cancelled = self.client.post(f"/api/orders/{order['id']}/cancel", headers=self.manager_headers)
        self.assertEqual(cancelled.status_code, 200)
        self.assertEqual((self._stock("Grade_1"), self._stock("Grade_2")), (10, 20))
        self.assertEqual(len(cancelled.json()["order"]["status_history"]), 3)

    def test_sorting_idempotency_timezone_and_auth(self):
        event = {"event_id": "same-event", "grade": "Grade_1", "weight_kg": 4.5, "timestamp": "2026-11-27T10:00:00Z"}
        headers = {"X-Conveyor-Token": "test-conveyor-token"}
        self.assertEqual(self.client.post("/api/sorting-events", json=event).status_code, 401)
        first = self.client.post("/api/sorting-events", json=event, headers=headers)
        self.assertEqual(first.status_code, 201, first.text)
        duplicate = self.client.post("/api/sorting-events", json={**event, "timestamp": "2026-11-27T17:00:00+07:00"}, headers=headers)
        self.assertEqual(duplicate.status_code, 200)
        self.assertTrue(duplicate.json()["duplicate"])
        conflict = self.client.post("/api/sorting-events", json={**event, "weight_kg": 5}, headers=headers)
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(self._stock("Grade_1"), 4.5)

    def test_jwt_legacy_auth_and_protected_manager_routes(self):
        self.assertEqual(self.client.get("/api/orders").status_code, 401)
        legacy_rejected = self.client.get("/api/orders", headers={"X-Manager-Token": "legacy-test-manager-token"})
        self.assertEqual(legacy_rejected.status_code, 401)
        bad = self.client.post("/api/auth/manager/login", json={"password": "wrong"})
        self.assertEqual(bad.status_code, 401)
        response = self.client.get("/api/manager/settings", headers=self.manager_headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["low_stock_threshold_kg"], 20)

    def test_structured_chat_contract_and_manager_protection_without_live_gemini(self):
        customer = self.client.post("/api/chat/customer", json={"session_id": "customer-session-123456789", "message": "Xin chao"})
        self.assertEqual(customer.status_code, 200)
        self.assertTrue({"text", "answer", "cards", "action_proposal"} <= set(customer.json()))
        self.assertIsInstance(customer.json()["cards"], list)
        self.assertEqual(self.client.post("/api/chat/manager", json={"session_id": "manager-session-123456789", "message": "Bao cao"}).status_code, 401)
        manager = self.client.post("/api/chat/manager", headers=self.manager_headers, json={"session_id": "manager-session-123456789", "message": "Bao cao"})
        self.assertEqual(manager.status_code, 200)
        self.assertTrue({"text", "cards", "action_proposal"} <= set(manager.json()))

    def test_pagination_summary_revenue_price_history_and_settings(self):
        db = models.SessionLocal()
        inv = db.execute(select(models.Inventory).where(models.Inventory.grade == "Grade_1")).scalar_one()
        inv.stock_kg, inv.price_per_kg = 50, 100_000
        db.commit(); db.close()
        created = self.client.post("/api/orders", json={"customer_phone": "0901234567", "grade_ordered": "Grade_1", "quantity_kg": 2, "customer_name": "Test buyer"}).json()
        self.client.post(f"/api/orders/{created['id']}/confirm", headers=self.manager_headers)
        page = self.client.get("/api/manager/orders?page=1&page_size=1&q=0901234567&status=confirmed", headers=self.manager_headers)
        self.assertEqual(page.status_code, 200, page.text)
        self.assertEqual((page.json()["total"], len(page.json()["items"])), (1, 1))
        summary = self.client.get("/api/manager/summary", headers=self.manager_headers)
        self.assertEqual(summary.status_code, 200)
        self.assertEqual(summary.json()["revenue_vnd"], 200_000)
        analytics = self.client.get("/api/manager/analytics/revenue?days=7", headers=self.manager_headers)
        self.assertEqual(analytics.status_code, 200)
        self.assertEqual(analytics.json()["series"][-1]["revenue_vnd"], 200_000)
        updated = self.client.put("/api/inventory/Grade_1/price", json={"new_price": 120000}, headers=self.manager_headers)
        self.assertEqual(updated.status_code, 200)
        history = self.client.get("/api/inventory/Grade_1/price-history", headers=self.manager_headers)
        self.assertEqual(history.json()[0]["old_price"], 100000)
        setting = self.client.put("/api/manager/settings", json={"low_stock_threshold_kg": 12}, headers=self.manager_headers)
        self.assertEqual(setting.json()["low_stock_threshold_kg"], 12)

    def test_customer_order_lookup_rate_limit(self):
        for _ in range(5):
            response = self.client.post("/api/customer/orders/lookup", json={"order_id": 999, "customer_phone": "0901234567"})
            self.assertEqual(response.status_code, 404)
        limited = self.client.post("/api/customer/orders/lookup", json={"order_id": 999, "customer_phone": "0901234567"})
        self.assertEqual(limited.status_code, 429)
        self.assertIn("Retry-After", limited.headers)

    def test_customer_manager_messages_read_reply_and_resolve(self):
        sid = "customer-session-123456789"
        conv = self.client.post("/api/customer/conversations", json={"session_id": sid, "customer_phone": "0901234567"})
        self.assertEqual(conv.status_code, 201, conv.text)
        cid = conv.json()["id"]
        sent = self.client.post(f"/api/customer/conversations/{cid}/messages", json={"session_id": sid, "body": "Can tu van"})
        self.assertEqual(sent.status_code, 201)
        self.assertEqual(self.client.get("/api/manager/messages/unread-count", headers=self.manager_headers).json()["unread_count"], 1)
        self.client.get(f"/api/manager/conversations/{cid}/messages", headers=self.manager_headers)
        self.assertEqual(self.client.get("/api/manager/messages/unread-count", headers=self.manager_headers).json()["unread_count"], 0)
        reply = self.client.post(f"/api/manager/conversations/{cid}/reply", json={"body": "Shop se lien he"}, headers=self.manager_headers)
        self.assertEqual(reply.status_code, 201)
        inbox = self.client.get("/api/manager/conversations?status=open", headers=self.manager_headers)
        self.assertEqual(inbox.json()["total"], 1)
        customer_headers = {"X-Conversation-Session": sid}
        unread_before = self.client.get(f"/api/customer/conversations/{cid}/unread", headers=customer_headers)
        self.assertEqual(unread_before.json()["unread_count"], 1)
        customer_msgs = self.client.get(f"/api/customer/conversations/{cid}/messages", headers=customer_headers)
        self.assertEqual(len(customer_msgs.json()["messages"]), 2)
        unread_after = self.client.get(f"/api/customer/conversations/{cid}/unread", headers=customer_headers)
        self.assertEqual(unread_after.json()["unread_count"], 0)
        resolved = self.client.patch(f"/api/manager/conversations/{cid}", json={"status": "resolved"}, headers=self.manager_headers)
        self.assertEqual(resolved.json()["status"], "resolved")

    def test_agent_role_separation_and_manager_proposal_has_no_side_effect(self):
        db = models.SessionLocal()
        row = db.execute(select(models.Inventory).where(models.Inventory.grade == "Grade_1")).scalar_one()
        row.stock_kg, row.price_per_kg = 10, 100_000
        db.commit(); db.close()
        draft = self.client.post("/api/orders", json={"customer_phone": "0901234567", "grade_ordered": "Grade_1", "quantity_kg": 1}).json()
        proposal = agent_tools.de_xuat_xu_ly_don_hang(draft["id"], "confirm")
        self.assertTrue(proposal["ok"])
        self.assertEqual(proposal["proposal"]["type"], "confirm_order")
        self.assertEqual(self._stock("Grade_1"), 10)
        price_proposal = agent_tools.de_xuat_cap_nhat_gia_ban("Grade_1", 150_000)
        self.assertTrue(price_proposal["ok"])
        self.assertEqual(self.client.get("/api/inventory").json()[0]["price_per_kg"], 100_000)
        self.assertTrue(set(agent_tools.CUSTOMER_TOOLS).isdisjoint(agent_tools.MANAGER_TOOLS))
        self.assertNotIn("de_xuat_xu_ly_don_hang", agent_tools.CUSTOMER_TOOLS)
        self.assertNotIn("tao_don_nhap", agent_tools.MANAGER_TOOLS)

    def test_agent_structured_cards_and_proposal(self):
        class FakeChat:
            def __init__(self, name, args):
                call = SimpleNamespace(name=name, args=args)
                part = SimpleNamespace(function_call=call)
                candidate = SimpleNamespace(content=SimpleNamespace(parts=[part]))
                self.responses = [SimpleNamespace(candidates=[candidate], text=None), SimpleNamespace(candidates=[], text="Da tra cuu")]
            def send_message(self, _content):
                return self.responses.pop(0)
        customer = agent_tools.send_agent_message(FakeChat("tra_cuu_ton_kho", {"grade": "Grade_1"}), "ton kho", "customer")
        self.assertEqual(customer["cards"][0]["type"], "product")
        manager = agent_tools.send_agent_message(FakeChat("de_xuat_xu_ly_don_hang", {"order_id": 1, "action": "confirm"}), "duyet", "manager")
        self.assertIn("action_proposal", manager)

    def test_demo_seed_is_idempotent_and_only_runs_on_empty_db(self):
        import seed_demo
        seed_demo.main()
        db = models.SessionLocal()
        try:
            orders = db.execute(select(models.Order)).scalars().all()
            self.assertEqual(len(orders), 2)
            self.assertEqual({order.status for order in orders}, {"draft", "confirmed"})
            self.assertEqual(self._stock("Grade_1"), 116)
            self.assertEqual(self._stock("Grade_3"), 58)
            seed_demo.main()  # second run must leave the same data untouched
            self.assertEqual(db.execute(select(func.count(models.Order.id))).scalar_one(), 2)
        finally:
            db.close()

    def test_concurrent_confirmations_cannot_oversell(self):
        import threading
        from concurrent.futures import ThreadPoolExecutor
        import services
        db = models.SessionLocal()
        row = db.execute(select(models.Inventory).where(models.Inventory.grade == "Grade_1")).scalar_one()
        row.stock_kg, row.price_per_kg = 10, 50_000
        db.commit(); db.close()
        order_ids = []
        for phone in ("0901234567", "0901234568"):
            body = {"customer_phone": phone, "grade_ordered": "Grade_1", "quantity_kg": 7}
            order_ids.append(self.client.post("/api/orders", json=body).json()["id"])
        barrier = threading.Barrier(2)
        def confirm(order_id):
            session = models.SessionLocal()
            try:
                barrier.wait()
                services.transition_order(session, order_id, "confirm")
                return "confirmed"
            except services.BusinessError as exc:
                return exc.status_code
            finally:
                session.close()
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(confirm, order_ids))
        self.assertCountEqual(results, ["confirmed", 409])
        self.assertEqual(self._stock("Grade_1"), 3)

    def test_old_sqlite_schema_migrates_without_losing_order(self):
        old_dir = Path(tempfile.mkdtemp(prefix="apple-old-db-"))
        old_db = old_dir / "old.db"
        conn = sqlite3.connect(old_db)
        conn.executescript("""
            CREATE TABLE inventory (id INTEGER PRIMARY KEY, grade VARCHAR(32) UNIQUE NOT NULL, stock_kg FLOAT NOT NULL DEFAULT 0, price_per_kg FLOAT NOT NULL DEFAULT 0);
            INSERT INTO inventory VALUES (1,'Grade_1',9,50000);
            CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_phone VARCHAR(32) NOT NULL, grade_ordered VARCHAR(32) NOT NULL, quantity_kg FLOAT NOT NULL, status VARCHAR(16) NOT NULL, price_per_kg FLOAT NOT NULL DEFAULT 0, created_at DATETIME);
            INSERT INTO orders VALUES (7,'0901234567','Grade_1',2,'confirmed',50000,'2026-11-20 10:00:00');
        """)
        conn.commit(); conn.close()
        env = os.environ.copy()
        env["APPLE_DATABASE_PATH"] = str(old_db)
        script = "import json,models; from sqlalchemy import select; d=models.SessionLocal(); o=d.get(models.Order,7); print(json.dumps({'items':d.query(models.OrderItem).filter_by(order_id=7).count(),'history':d.query(models.OrderStatusHistory).filter_by(order_id=7).count(),'status':o.status,'confirmed':o.confirmed_at is not None})); d.close()"
        try:
            result = subprocess.run([sys.executable, "-c", script], cwd=Path(__file__).resolve().parents[1], env=env, capture_output=True, text=True, check=True)
            migrated = json.loads(result.stdout.strip().splitlines()[-1])
            self.assertEqual(migrated, {"items": 1, "history": 1, "status": "confirmed", "confirmed": True})
        finally:
            shutil.rmtree(old_dir, ignore_errors=True)

    def test_manager_multi_action_proposals_validation_dedup_cap_and_text_reconcile(self):
        db = models.SessionLocal()
        row = db.execute(select(models.Inventory).where(models.Inventory.grade == "Grade_1")).scalar_one()
        row.stock_kg, row.price_per_kg = 100, 50_000
        db.commit(); db.close()

        draft_ids = []
        for i in range(6):
            order = self.client.post("/api/orders", json={"customer_phone": f"090123456{i}", "grade_ordered": "Grade_1", "quantity_kg": 1}).json()
            draft_ids.append(order["id"])

        # Confirm draft_ids[5] so it is no longer draft
        self.client.post(f"/api/orders/{draft_ids[5]}/confirm", headers=self.manager_headers)

        class MultiToolChat:
            def __init__(self, calls, final_text):
                parts = [SimpleNamespace(function_call=SimpleNamespace(name=n, args=a)) for n, a in calls]
                self.responses = [
                    SimpleNamespace(candidates=[SimpleNamespace(content=SimpleNamespace(parts=parts))], text=None),
                    SimpleNamespace(candidates=[], text=final_text),
                ]
            def send_message(self, _content):
                return self.responses.pop(0)

        # 1. Multi-proposal: confirm draft 3 and draft 1 in order, DB untouched
        chat1 = MultiToolChat(
            [
                ("de_xuat_xu_ly_don_hang", {"order_id": draft_ids[2], "action": "confirm"}),
                ("de_xuat_xu_ly_don_hang", {"order_id": draft_ids[0], "action": "confirm"}),
            ],
            f"Đã tạo đề xuất cho đơn #{draft_ids[2]} và #{draft_ids[0]}.",
        )
        res1 = agent_tools.send_agent_message(chat1, "duyet don 3 va don 1", "manager")
        self.assertEqual([p["order_id"] for p in res1["action_proposals"]], [draft_ids[2], draft_ids[0]])
        self.assertEqual(res1["action_proposal"], res1["action_proposals"][0])
        for oid in (draft_ids[2], draft_ids[0]):
            self.assertEqual(self.client.get(f"/api/manager/orders/{oid}", headers=self.manager_headers).json()["status"], "draft")

        # 2. Duplicate proposals collapsed to 1
        chat_dup = MultiToolChat(
            [
                ("de_xuat_xu_ly_don_hang", {"order_id": draft_ids[0], "action": "confirm"}),
                ("de_xuat_xu_ly_don_hang", {"order_id": draft_ids[0], "action": "confirm"}),
            ],
            f"Đề xuất duyệt đơn #{draft_ids[0]}.",
        )
        res_dup = agent_tools.send_agent_message(chat_dup, "duyet trung", "manager")
        self.assertEqual(len(res_dup["action_proposals"]), 1)

        # 3. Already-confirmed order proposal is filtered out + text explains
        chat_confirmed = MultiToolChat(
            [("de_xuat_xu_ly_don_hang", {"order_id": draft_ids[5], "action": "confirm"})],
            f"Đã duyệt đơn #{draft_ids[5]}.",
        )
        res_conf = agent_tools.send_agent_message(chat_confirmed, "duyet don da confirm", "manager")
        self.assertEqual(res_conf["action_proposals"], [])
        self.assertIn(str(draft_ids[5]), res_conf["text"])
        self.assertNotIn("đã duyệt", res_conf["text"].lower())

        # 4. >5 proposals capped at 5 + text says remaining count
        extra = self.client.post("/api/orders", json={"customer_phone": "0909999991", "grade_ordered": "Grade_1", "quantity_kg": 1}).json()
        six_drafts = draft_ids[:5] + [extra["id"]]
        chat_cap = MultiToolChat(
            [("de_xuat_xu_ly_don_hang", {"order_id": oid, "action": "confirm"}) for oid in six_drafts],
            "Đã tạo 6 đề xuất.",
        )
        res_cap = agent_tools.send_agent_message(chat_cap, "duyet 6 don", "manager")
        self.assertEqual(len(res_cap["action_proposals"]), 5)
        self.assertIn("Còn 1 đơn nữa, hãy yêu cầu tiếp", res_cap["text"])

        # 5. Text mentioning missing proposal / claiming execution is replaced by backend summary
        chat_hallucinate = MultiToolChat(
            [("de_xuat_xu_ly_don_hang", {"order_id": draft_ids[0], "action": "confirm"})],
            f"Đã duyệt đơn #{draft_ids[0]} và đơn #99999 thành công!",
        )
        res_hal = agent_tools.send_agent_message(chat_hallucinate, "duyet", "manager")
        self.assertEqual(len(res_hal["action_proposals"]), 1)
        self.assertIn("chưa thực hiện thao tác nào", res_hal["text"])
        self.assertNotIn("99999", res_hal["text"])

        # 6. Customer agent never returns action_proposals
        cust_resp = self.client.post("/api/chat/customer", json={"session_id": "customer-session-123456789", "message": "Xin chao"}).json()
        self.assertNotIn("action_proposals", cust_resp)

    def test_revenue_analytics_groups_by_app_timezone(self):
        db = models.SessionLocal()
        inv = db.execute(select(models.Inventory).where(models.Inventory.grade == "Grade_1")).scalar_one()
        inv.stock_kg, inv.price_per_kg = 50, 100_000
        db.commit(); db.close()
        created = self.client.post("/api/orders", json={"customer_phone": "0901234567", "grade_ordered": "Grade_1", "quantity_kg": 1}).json()
        self.client.post(f"/api/orders/{created['id']}/confirm", headers=self.manager_headers)
        # Force confirmed timestamp to 01:00 local time (18:00 UTC previous day)
        local_today = datetime.now(main.APP_TIMEZONE).date()
        early_local_utc = datetime(local_today.year, local_today.month, local_today.day, 1, 0, tzinfo=main.APP_TIMEZONE).astimezone(timezone.utc)
        db = models.SessionLocal()
        hist = db.execute(select(models.OrderStatusHistory).where(models.OrderStatusHistory.order_id == created["id"], models.OrderStatusHistory.status == "confirmed")).scalar_one()
        hist.changed_at = early_local_utc
        db.commit(); db.close()
        series = self.client.get("/api/manager/analytics/revenue?days=7", headers=self.manager_headers).json()["series"]
        self.assertEqual(series[-1]["date"], local_today.isoformat())
        self.assertEqual(series[-1]["revenue_vnd"], 100_000)


if __name__ == "__main__":
    unittest.main(verbosity=2)
