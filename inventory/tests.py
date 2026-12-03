"""
API tests for the pharmacy inventory / billing workflow.

Run with:  python manage.py test
"""
import os
from datetime import timedelta
from io import StringIO
from unittest import mock

from django.contrib.auth.models import Group, User
from django.db import IntegrityError, transaction
from django.db.models import F
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase
from rest_framework_simplejwt.tokens import AccessToken

from inventory.models import (
    Batch,
    Category,
    Medicine,
    Order,
    PurchaseInvoice,
    PurchaseOrder,
    SalesOrderItem,
    Supplier,
)

PASSWORD = "S0me-Str0ng-Pass!"


@override_settings(SECURE_SSL_REDIRECT=False)
class PharmacyAPITestCase(APITestCase):
    """Shared fixtures: one medicine with two sellable batches and one expired."""

    @classmethod
    def setUpTestData(cls):
        today = timezone.localdate()

        cls.category = Category.objects.create(category_name="Pain relief")
        cls.medicine = Medicine.objects.create(
            medicine_name="Paracetamol 500",
            generic_name="Paracetamol",
            description="Analgesic",
            low_stock_threshold=20,
            category=cls.category,
        )

        supplier = Supplier.objects.create(
            sup_name="MediSupply", contact_person="Anil", phone_no="9999999999", address="Delhi"
        )
        purchase_order = PurchaseOrder.objects.create(
            medicine_name="Paracetamol 500", quantity_ordered=200, supplier=supplier
        )
        cls.invoice = PurchaseInvoice.objects.create(
            purchase_order_item=purchase_order,
            invoice_no="INV-001",
            received_date=today,
            total_amount=1000,
        )

        def make_batch(batch_no, expires_in_days, quantity, mrp):
            return Batch.objects.create(
                batch_no=batch_no,
                manufacture_date=today - timedelta(days=400),
                expiry_date=today + timedelta(days=expires_in_days),
                initial_quantity=quantity,
                current_quantity=quantity,
                purchase_price=5,
                mrp=mrp,
                medicine=cls.medicine,
                purchaseOrder=cls.invoice,
            )

        cls.batch_soon = make_batch("B-SOON", 20, 10, 10)      # expires first, inside the 30-day warning window
        cls.batch_late = make_batch("B-LATE", 300, 50, 12)     # expires later
        cls.batch_expired = make_batch("B-EXPIRED", -5, 30, 10)

        admin_group, _ = Group.objects.get_or_create(name="ADMIN")
        seller_group, _ = Group.objects.get_or_create(name="SELLER")

        cls.admin = User.objects.create_user("admin_user", password=PASSWORD)
        cls.admin.groups.add(admin_group)
        cls.seller = User.objects.create_user("seller_user", password=PASSWORD)
        cls.seller.groups.add(seller_group)
        cls.nobody = User.objects.create_user("nobody", password=PASSWORD)

    # ---- helpers ---------------------------------------------------------
    def as_seller(self):
        self.client.force_authenticate(self.seller)

    def as_admin(self):
        self.client.force_authenticate(self.admin)

    def qty(self, batch):
        batch.refresh_from_db()
        return batch.current_quantity

    def new_order(self):
        response = self.client.post("/inventory/order/", {"customer_name": "Ravi"}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        return response.data["id"]

    def add_medicine(self, order_id, quantity, batch=None):
        return self.client.post(
            f"/inventory/order/{order_id}/add_medicine/",
            {
                "medicine": self.medicine.id,
                "starting_batch": (batch or self.batch_soon).id,
                "quantity": quantity,
            },
            format="json",
        )

    def order_total(self, order_id):
        return Order.objects.get(pk=order_id).total_amount


class FefoAndStockTests(PharmacyAPITestCase):
    def test_sale_is_split_across_batches_earliest_expiry_first(self):
        self.as_seller()
        order_id = self.new_order()

        response = self.add_medicine(order_id, 25)

        self.assertEqual(response.status_code, 201, response.data)
        allocation = [(i["batch_no"], i["quantity"]) for i in response.data["allocated_items"]]
        self.assertEqual(allocation, [("B-SOON", 10), ("B-LATE", 15)])
        self.assertEqual(self.qty(self.batch_soon), 0)
        self.assertEqual(self.qty(self.batch_late), 35)
        # 10 x MRP 10  +  15 x MRP 12
        self.assertEqual(self.order_total(order_id), 280)

    def test_insufficient_stock_is_rejected_and_changes_nothing(self):
        self.as_seller()
        order_id = self.new_order()

        response = self.add_medicine(order_id, 61)  # only 60 sellable units exist

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.qty(self.batch_soon), 10)
        self.assertEqual(self.qty(self.batch_late), 50)
        self.assertEqual(SalesOrderItem.objects.count(), 0)

    def test_expired_batch_cannot_be_sold(self):
        self.as_seller()
        order_id = self.new_order()

        response = self.add_medicine(order_id, 1, batch=self.batch_expired)

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.qty(self.batch_expired), 30)

    def test_invalid_quantity_values_are_rejected(self):
        self.as_seller()
        order_id = self.new_order()

        for bad in (0, -3, "abc"):
            self.assertEqual(self.add_medicine(order_id, bad).status_code, 400, bad)

    def test_cancel_restores_stock_and_blocks_further_changes(self):
        self.as_seller()
        order_id = self.new_order()
        self.add_medicine(order_id, 25)

        response = self.client.post(f"/inventory/order/{order_id}/cancel_order/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.qty(self.batch_soon), 10)
        self.assertEqual(self.qty(self.batch_late), 50)
        self.assertEqual(Order.objects.get(pk=order_id).status, "CANCELLED")
        self.assertEqual(self.add_medicine(order_id, 1).status_code, 400)
        # cancelling twice must not refund twice
        self.assertEqual(self.client.post(f"/inventory/order/{order_id}/cancel_order/").status_code, 400)
        self.assertEqual(self.qty(self.batch_soon), 10)

    def test_disposed_batches_do_not_count_as_available_stock(self):
        self.assertEqual(self.medicine.total_available_stock, 60)
        Batch.objects.filter(pk=self.batch_late.pk).update(inventory_status="DISPOSED")
        self.assertEqual(self.medicine.total_available_stock, 10)

    def test_stock_status_labels(self):
        self.assertIn("In Stock", self.medicine.stock_status())
        self.medicine.low_stock_threshold = 100
        self.assertIn("Low Stock", self.medicine.stock_status())
        Batch.objects.update(current_quantity=0)
        self.assertIn("Out of Stock", self.medicine.stock_status())

    def test_database_refuses_negative_stock(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Batch.objects.filter(pk=self.batch_soon.pk).update(
                current_quantity=F("current_quantity") - 999
            )


class OrderIntegrityTests(PharmacyAPITestCase):
    """These were exploitable before: the API trusted client-supplied values."""

    def test_new_order_must_start_as_draft(self):
        self.as_seller()
        response = self.client.post(
            "/inventory/order/",
            {"customer_name": "Hack", "status": "COMPLETED", "total_amount": "1.00"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)

    def test_total_amount_cannot_be_set_by_client(self):
        self.as_seller()
        order_id = self.new_order()
        self.add_medicine(order_id, 25)

        response = self.client.patch(f"/inventory/order/{order_id}/", {"total_amount": "1.00"}, format="json")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.order_total(order_id), 280)

    def test_price_at_sale_cannot_be_set_by_client(self):
        self.as_seller()
        order_id = self.new_order()

        response = self.client.post(
            "/inventory/SalesOrderItem/",
            {"order": order_id, "batch": self.batch_late.id, "quantity": 4, "price_at_sale": "0.01"},
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(str(response.data["price_at_sale"]), "12.00")  # server-side MRP
        self.assertEqual(self.order_total(order_id), 48)

    def test_expired_batch_blocked_on_item_endpoint_too(self):
        self.as_seller()
        order_id = self.new_order()

        response = self.client.post(
            "/inventory/SalesOrderItem/",
            {"order": order_id, "batch": self.batch_expired.id, "quantity": 2},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.qty(self.batch_expired), 30)

    def test_disposed_batch_blocked_on_item_endpoint(self):
        Batch.objects.filter(pk=self.batch_late.pk).update(inventory_status="DISPOSED")
        self.as_seller()
        order_id = self.new_order()

        response = self.client.post(
            "/inventory/SalesOrderItem/",
            {"order": order_id, "batch": self.batch_late.id, "quantity": 2},
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    def test_empty_order_cannot_be_completed(self):
        self.as_seller()
        order_id = self.new_order()

        response = self.client.patch(f"/inventory/order/{order_id}/", {"status": "COMPLETED"}, format="json")

        self.assertEqual(response.status_code, 400)

    def test_completed_order_is_frozen(self):
        self.as_seller()
        order_id = self.new_order()
        self.add_medicine(order_id, 5)
        stock_after_sale = self.qty(self.batch_soon)

        done = self.client.patch(f"/inventory/order/{order_id}/", {"status": "COMPLETED"}, format="json")
        self.assertEqual(done.status_code, 200, done.data)

        # every way of changing it must now fail, and stock must not move
        self.assertEqual(self.add_medicine(order_id, 1).status_code, 400)
        direct = self.client.post(
            "/inventory/SalesOrderItem/",
            {"order": order_id, "batch": self.batch_late.id, "quantity": 3},
            format="json",
        )
        self.assertEqual(direct.status_code, 400)
        self.assertEqual(self.client.post(f"/inventory/order/{order_id}/cancel_order/").status_code, 400)
        self.assertEqual(
            self.client.patch(f"/inventory/order/{order_id}/", {"status": "COMPLETED"}, format="json").status_code, 400
        )
        self.assertEqual(self.qty(self.batch_soon), stock_after_sale)
        self.assertEqual(self.qty(self.batch_late), 50)

    def test_customer_details_cannot_change_after_creation(self):
        self.as_seller()
        order_id = self.new_order()
        response = self.client.patch(f"/inventory/order/{order_id}/", {"customer_name": "Other"}, format="json")
        self.assertEqual(response.status_code, 400)

    def test_cancelling_through_patch_is_refused(self):
        self.as_seller()
        order_id = self.new_order()
        response = self.client.patch(f"/inventory/order/{order_id}/", {"status": "CANCELLED"}, format="json")
        self.assertEqual(response.status_code, 400)


class OrderItemEditingTests(PharmacyAPITestCase):
    def setUp(self):
        self.as_seller()
        self.order_id = self.new_order()
        response = self.add_medicine(self.order_id, 25)
        self.item_soon, self.item_late = [i["item_id"] for i in response.data["allocated_items"]]

    def test_reducing_quantity_returns_stock_and_updates_bill(self):
        response = self.client.patch(f"/inventory/SalesOrderItem/{self.item_soon}/", {"quantity": 4}, format="json")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.qty(self.batch_soon), 6)
        self.assertEqual(self.order_total(self.order_id), 4 * 10 + 15 * 12)

    def test_cannot_raise_quantity_beyond_batch_stock(self):
        response = self.client.patch(f"/inventory/SalesOrderItem/{self.item_late}/", {"quantity": 999}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.qty(self.batch_late), 35)

    def test_deleting_an_item_restores_stock_and_bill(self):
        response = self.client.delete(f"/inventory/SalesOrderItem/{self.item_late}/")

        self.assertEqual(response.status_code, 204)
        self.assertEqual(self.qty(self.batch_late), 50)
        self.assertEqual(self.order_total(self.order_id), 100)

    def test_items_of_a_completed_order_cannot_be_deleted(self):
        self.client.patch(f"/inventory/order/{self.order_id}/", {"status": "COMPLETED"}, format="json")

        response = self.client.delete(f"/inventory/SalesOrderItem/{self.item_late}/")

        self.assertIn(response.status_code, (400, 403))
        self.assertEqual(self.qty(self.batch_late), 35)

    def test_items_of_a_cancelled_order_cannot_be_deleted_again(self):
        """Regression: deleting after cancel used to refund the stock twice."""
        self.client.post(f"/inventory/order/{self.order_id}/cancel_order/")

        self.client.delete(f"/inventory/SalesOrderItem/{self.item_late}/")

        self.assertEqual(self.qty(self.batch_late), 50)  # not 65
        # same rule enforced at model level (admin / shell), not only in the API
        item = SalesOrderItem.objects.get(pk=self.item_late)
        with self.assertRaises(Exception):
            item.delete()
        self.assertEqual(self.qty(self.batch_late), 50)


class PermissionTests(PharmacyAPITestCase):
    def test_anonymous_users_are_rejected(self):
        self.assertEqual(self.client.get("/inventory/medicine/").status_code, 401)

    def test_user_without_a_role_is_rejected(self):
        self.client.force_authenticate(self.nobody)
        self.assertEqual(self.client.get("/inventory/medicine/").status_code, 403)

    def test_seller_can_read_but_not_write_master_data(self):
        self.as_seller()
        self.assertEqual(self.client.get("/inventory/medicine/").status_code, 200)
        response = self.client.post("/inventory/category/", {"category_name": "X"}, format="json")
        self.assertEqual(response.status_code, 403)

    def test_seller_cannot_use_supplier_or_purchase_apis(self):
        self.as_seller()
        self.assertEqual(self.client.get("/inventory/supplier/").status_code, 403)
        self.assertEqual(self.client.get("/inventory/purchaseOrder/").status_code, 403)

    def test_only_admin_can_dispose_expired_batches(self):
        self.as_seller()
        self.assertEqual(self.client.post(f"/inventory/batch/{self.batch_expired.id}/dispose/").status_code, 403)

        self.as_admin()
        response = self.client.post(f"/inventory/batch/{self.batch_expired.id}/dispose/")
        self.assertEqual(response.status_code, 200, response.data)
        self.batch_expired.refresh_from_db()
        self.assertEqual(self.batch_expired.inventory_status, "DISPOSED")

    def test_unexpired_batch_cannot_be_disposed(self):
        self.as_admin()
        response = self.client.post(f"/inventory/batch/{self.batch_late.id}/dispose/")
        self.assertEqual(response.status_code, 400)


class ReportEndpointTests(PharmacyAPITestCase):
    def test_expiry_reports(self):
        self.as_admin()

        expiring = self.client.get("/inventory/batch/expiring_soon/").data["results"]
        expired = self.client.get("/inventory/batch/expired/").data["results"]

        self.assertEqual([b["batch_no"] for b in expiring], ["B-SOON"])
        self.assertEqual(expiring[0]["medicine_name"], "Paracetamol 500")
        self.assertEqual([b["batch_no"] for b in expired], ["B-EXPIRED"])

    def test_out_of_stock_report(self):
        self.as_admin()
        self.assertEqual(self.client.get("/inventory/batch/out_of_stock/").data["count"], 0)

        Batch.objects.update(current_quantity=0)

        data = self.client.get("/inventory/batch/out_of_stock/").data
        self.assertEqual(data["count"], 1)
        self.assertEqual(data["results"][0]["medicine_name"], "Paracetamol 500")

    def test_batch_lookup_for_a_medicine_returns_only_sellable_batches_in_fefo_order(self):
        self.as_seller()
        response = self.client.get(f"/inventory/batch/?medicine={self.medicine.id}")
        self.assertEqual([b["batch_no"] for b in response.data["results"]], ["B-SOON", "B-LATE"])


class BatchValidationTests(PharmacyAPITestCase):
    def payload(self, **overrides):
        today = timezone.localdate()
        data = {
            "batch_no": "B-NEW",
            "manufacture_date": str(today - timedelta(days=10)),
            "expiry_date": str(today + timedelta(days=200)),
            "initial_quantity": 100,
            "current_quantity": 100,
            "purchase_price": "4.00",
            "mrp": "9.00",
            "medicine": self.medicine.id,
            "purchaseOrder": self.invoice.id,
        }
        data.update(overrides)
        return data

    def test_valid_batch_is_created(self):
        self.as_admin()
        response = self.client.post("/inventory/batch/", self.payload(), format="json")
        self.assertEqual(response.status_code, 201, response.data)

    def test_expiry_must_be_after_manufacture(self):
        self.as_admin()
        today = timezone.localdate()
        response = self.client.post(
            "/inventory/batch/", self.payload(expiry_date=str(today - timedelta(days=30))), format="json"
        )
        self.assertEqual(response.status_code, 400)

    def test_current_quantity_cannot_exceed_initial_quantity(self):
        self.as_admin()
        response = self.client.post("/inventory/batch/", self.payload(current_quantity=101), format="json")
        self.assertEqual(response.status_code, 400)


class DeleteSafetyTests(PharmacyAPITestCase):
    def test_supplier_with_purchase_history_is_not_deletable(self):
        """The schema cascades Supplier -> ... -> Batch; deleting would erase stock."""
        self.as_admin()
        supplier_id = PurchaseOrder.objects.first().supplier_id

        response = self.client.delete(f"/inventory/supplier/{supplier_id}/")

        self.assertEqual(response.status_code, 409)
        self.assertEqual(Batch.objects.count(), 3)

    def test_category_with_medicines_is_not_deletable(self):
        self.as_admin()
        response = self.client.delete(f"/inventory/category/{self.category.id}/")
        self.assertEqual(response.status_code, 409)

    def test_medicine_with_batches_returns_409_not_500(self):
        self.as_admin()
        response = self.client.delete(f"/inventory/medicine/{self.medicine.id}/")
        self.assertEqual(response.status_code, 409)


class AuthTests(PharmacyAPITestCase):
    def login(self, username):
        response = self.client.post("/api/token/", {"username": username, "password": PASSWORD}, format="json")
        self.assertEqual(response.status_code, 200)
        return AccessToken(response.data["access"])

    def test_token_carries_role_claim_for_the_frontend(self):
        self.assertEqual(self.login("admin_user")["role"], "ADMIN")
        self.assertEqual(self.login("seller_user")["role"], "SELLER")
        self.assertEqual(self.login("nobody")["role"], "UNKNOWN")

    def test_superuser_is_treated_as_admin(self):
        User.objects.create_superuser("root", password=PASSWORD)
        self.assertEqual(self.login("root")["role"], "ADMIN")

    def test_wrong_password_is_rejected(self):
        response = self.client.post("/api/token/", {"username": "admin_user", "password": "nope"}, format="json")
        self.assertEqual(response.status_code, 401)

    def preflight(self, origin):
        return self.client.options(
            "/api/token/",
            HTTP_ORIGIN=origin,
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS="content-type",
        )

    def test_cors_allows_the_hosted_frontend_and_blocks_other_sites(self):
        vercel = "https://medi-stoch-pharmacy-management-syst.vercel.app"
        self.assertEqual(self.preflight(vercel)["Access-Control-Allow-Origin"], vercel)
        self.assertEqual(self.preflight("http://localhost:5173")["Access-Control-Allow-Origin"], "http://localhost:5173")
        self.assertNotIn("Access-Control-Allow-Origin", self.preflight("https://evil.example.com"))
        self.assertNotIn("Access-Control-Allow-Origin", self.preflight("http://foo.vercel.app"))  # not https

    def test_default_roles_exist_after_migration(self):
        self.assertTrue(Group.objects.filter(name="ADMIN").exists())
        self.assertTrue(Group.objects.filter(name="SELLER").exists())


class PurchaseAndSupplierTests(PharmacyAPITestCase):
    def test_purchase_orders_include_supplier_name_for_the_ui(self):
        self.as_admin()
        row = self.client.get("/inventory/purchaseOrder/").data["results"][0]
        self.assertEqual(row["supplier_name"], "MediSupply")

    def test_supplier_form_uses_model_field_names(self):
        self.as_admin()
        payload = {"sup_name": "ACME", "contact_person": "Raj", "phone_no": "999", "email": "", "address": "Delhi"}
        self.assertEqual(self.client.post("/inventory/supplier/", payload, format="json").status_code, 201)
        # the names the old Suppliers page sent are not valid fields
        old = {"supplier_name": "X", "contact_person": "Raj", "phone": "999", "email": "", "address": "Delhi"}
        self.assertEqual(self.client.post("/inventory/supplier/", old, format="json").status_code, 400)

    def test_status_cannot_be_forced_through_the_api(self):
        self.as_admin()
        po = PurchaseOrder.objects.first()
        self.client.patch(f"/inventory/purchaseOrder/{po.id}/", {"status": "COMPLETED"}, format="json")
        po.refresh_from_db()
        self.assertEqual(po.status, "Pending")


class StockInTests(PharmacyAPITestCase):
    """Purchase order -> receive stock -> sellable batch."""

    def setUp(self):
        self.as_admin()
        self.supplier_id = Supplier.objects.first().id

    def new_po(self, name="Paracetamol 500", quantity=100):
        return self.client.post(
            "/inventory/purchaseOrder/",
            {"supplier": self.supplier_id, "medicine_name": name, "quantity_ordered": quantity},
            format="json",
        )

    def delivery(self, **overrides):
        today = timezone.localdate()
        data = {
            "invoice_no": "INV-NEW-1", "received_date": str(today), "total_amount": "500.00",
            "batch_no": "B-NEW-1", "manufacture_date": str(today - timedelta(days=30)),
            "expiry_date": str(today + timedelta(days=365)), "quantity": 100,
            "purchase_price": "4.50", "mrp": "9.00",
        }
        data.update(overrides)
        return data

    def test_new_purchase_order_starts_pending(self):
        response = self.new_po()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["status"], "Pending")

    def test_purchase_order_needs_an_existing_medicine(self):
        self.assertEqual(self.new_po(name="Nope 500").status_code, 400)
        self.assertEqual(self.new_po(quantity=0).status_code, 400)

    def test_receiving_creates_invoice_and_sellable_stock(self):
        po_id = self.new_po().data["id"]
        before = self.medicine.total_available_stock

        response = self.client.post(f"/inventory/purchaseOrder/{po_id}/receive/", self.delivery(), format="json")

        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.medicine.total_available_stock, before + 100)
        self.assertEqual(PurchaseOrder.objects.get(pk=po_id).status, "COMPLETED")
        batch = Batch.objects.get(batch_no="B-NEW-1")
        self.assertEqual((batch.initial_quantity, batch.current_quantity), (100, 100))
        self.assertEqual(batch.purchaseOrder.invoice_no, "INV-NEW-1")

    def test_cannot_receive_the_same_order_twice(self):
        po_id = self.new_po().data["id"]
        self.client.post(f"/inventory/purchaseOrder/{po_id}/receive/", self.delivery(), format="json")
        again = self.client.post(
            f"/inventory/purchaseOrder/{po_id}/receive/",
            self.delivery(invoice_no="INV-NEW-2", batch_no="B-NEW-2"), format="json",
        )
        self.assertEqual(again.status_code, 400)
        self.assertEqual(Batch.objects.filter(batch_no="B-NEW-2").count(), 0)

    def test_bad_deliveries_are_rejected_and_create_nothing(self):
        po_id = self.new_po().data["id"]
        today = timezone.localdate()
        cases = [
            self.delivery(batch_no="B-SOON"),                                   # batch number already used
            self.delivery(invoice_no="INV-001"),                                # invoice number already used
            self.delivery(expiry_date=str(today - timedelta(days=1))),          # already expired
            self.delivery(manufacture_date=str(today + timedelta(days=1))),     # expiry before manufacture
            self.delivery(quantity=0),
        ]
        for payload in cases:
            response = self.client.post(f"/inventory/purchaseOrder/{po_id}/receive/", payload, format="json")
            self.assertEqual(response.status_code, 400, payload)
        self.assertEqual(PurchaseOrder.objects.get(pk=po_id).status, "Pending")
        self.assertFalse(Batch.objects.filter(batch_no="B-NEW-1").exists())

    def test_sellers_cannot_receive_stock(self):
        po_id = self.new_po().data["id"]
        self.as_seller()
        response = self.client.post(f"/inventory/purchaseOrder/{po_id}/receive/", self.delivery(), format="json")
        self.assertEqual(response.status_code, 403)

    def test_received_stock_can_be_sold(self):
        Batch.objects.update(current_quantity=0)
        po_id = self.new_po().data["id"]
        self.client.post(f"/inventory/purchaseOrder/{po_id}/receive/", self.delivery(), format="json")
        self.as_seller()
        order_id = self.new_order()
        new_batch = Batch.objects.get(batch_no="B-NEW-1")
        response = self.add_medicine(order_id, 10, batch=new_batch)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(self.qty(new_batch), 90)


class SeedDemoTests(TestCase):
    """The seed command must produce consistent stock and bills, and be safe to rerun."""

    def run_seed(self):
        out = StringIO()
        call_command("seed_demo", password="Demo-Pass-123", stdout=out)
        return out.getvalue()

    def test_demo_data_is_consistent(self):
        self.run_seed()

        self.assertEqual(Medicine.objects.count(), 8)
        self.assertEqual(Batch.objects.count(), 9)

        for batch in Batch.objects.all():
            sold = sum(i.quantity for i in batch.salesorderitem_set.exclude(order__status="CANCELLED"))
            self.assertEqual(batch.current_quantity, batch.initial_quantity - sold, batch.batch_no)

        for order in Order.objects.all():
            expected = sum(i.quantity * i.price_at_sale for i in order.items.all())
            self.assertEqual(order.total_amount, expected, order.customer_name)

        statuses = sorted(Order.objects.values_list("status", flat=True))
        self.assertEqual(statuses, ["CANCELLED", "COMPLETED", "COMPLETED"])

    def test_demo_data_shows_up_on_the_dashboard_lists(self):
        self.run_seed()
        admin = User.objects.get(username="demo_admin")
        client = APIClient()
        client.force_authenticate(admin)
        with override_settings(SECURE_SSL_REDIRECT=False):
            out = client.get("/inventory/batch/out_of_stock/").data
            soon = client.get("/inventory/batch/expiring_soon/").data
            expired = client.get("/inventory/batch/expired/").data

        # Metformin has no batch at all; Azithromycin only has an expired one, which is not sellable.
        self.assertEqual(sorted(m["medicine_name"] for m in out["results"]), ["Azithromycin 500 mg", "Metformin 500 mg"])
        self.assertGreaterEqual(soon["count"], 2)
        self.assertEqual([b["batch_no"] for b in expired["results"]], ["AZI-2604"])

    def test_running_it_twice_does_not_duplicate_anything(self):
        self.run_seed()
        counts = (Medicine.objects.count(), Batch.objects.count(), Order.objects.count(), User.objects.count())
        self.assertIn("already exist", self.run_seed())
        self.assertEqual(counts, (Medicine.objects.count(), Batch.objects.count(), Order.objects.count(), User.objects.count()))

    def test_demo_users_have_the_right_roles(self):
        self.run_seed()
        seller = User.objects.get(username="demo_seller")
        admin = User.objects.get(username="demo_admin")
        self.assertEqual(list(seller.groups.values_list("name", flat=True)), ["SELLER"])
        self.assertEqual(list(admin.groups.values_list("name", flat=True)), ["ADMIN"])
        self.assertFalse(seller.is_staff or admin.is_staff)   # no Django admin access

    def test_no_password_means_no_users(self):
        out = StringIO()
        # The command also reads DEMO_PASSWORD from the environment (the Docker setup sets it),
        # so make sure it is absent for this test.
        with mock.patch.dict(os.environ):
            os.environ.pop("DEMO_PASSWORD", None)
            call_command("seed_demo", stdout=out)
        self.assertFalse(User.objects.filter(username__startswith="demo_").exists())
