"""
Fill an empty database with realistic demo data and demo logins.

    python manage.py seed_demo --password <demo password>

The password can also come from the DEMO_PASSWORD environment variable.
Safe to run again: data is only created while there are no medicines yet,
and the demo users are simply updated.
"""
import os
from datetime import timedelta

from django.contrib.auth.models import Group, User
from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import F
from django.utils import timezone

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

CATEGORIES = ["Pain & Fever", "Antibiotics", "Allergy", "Digestive Health"]

# name, generic name, category, low-stock threshold
MEDICINES = [
    ("Paracetamol 500 mg", "Paracetamol", "Pain & Fever", 30),
    ("Ibuprofen 400 mg", "Ibuprofen", "Pain & Fever", 30),
    ("Amoxicillin 500 mg", "Amoxicillin", "Antibiotics", 20),
    ("Azithromycin 500 mg", "Azithromycin", "Antibiotics", 10),
    ("Cetirizine 10 mg", "Cetirizine", "Allergy", 20),
    ("Pantoprazole 40 mg", "Pantoprazole", "Digestive Health", 25),
    ("ORS Sachet", "Oral rehydration salts", "Digestive Health", 40),
    ("Metformin 500 mg", "Metformin", "Digestive Health", 20),  # no stock on purpose
]

SUPPLIERS = [
    ("MedLife Distributors", "Anil Sharma", "9810000001", "Karol Bagh, New Delhi"),
    ("Apex Pharma Supplies", "Neha Verma", "9810000002", "Sector 18, Noida"),
]

# medicine, batch no, days until expiry, quantity, purchase price, MRP
BATCHES = [
    ("Paracetamol 500 mg", "PCM-2601", 20, 40, "1.20", "2.00"),     # expiring soon
    ("Paracetamol 500 mg", "PCM-2605", 300, 200, "1.30", "2.20"),
    ("Ibuprofen 400 mg", "IBU-2602", 210, 120, "1.80", "3.00"),
    ("Amoxicillin 500 mg", "AMX-2603", 25, 30, "6.00", "10.00"),    # expiring soon
    ("Amoxicillin 500 mg", "AMX-2607", 400, 90, "6.20", "10.50"),
    ("Azithromycin 500 mg", "AZI-2604", -12, 25, "18.00", "30.00"), # expired, still on the shelf
    ("Cetirizine 10 mg", "CTZ-2606", 365, 8, "1.00", "2.50"),       # below its threshold
    ("Pantoprazole 40 mg", "PAN-2608", 500, 150, "3.50", "6.00"),
    ("ORS Sachet", "ORS-2609", 600, 300, "8.00", "14.00"),
]


class Command(BaseCommand):
    help = "Create demo data and demo logins (demo_admin, demo_seller)."

    def add_arguments(self, parser):
        parser.add_argument("--password", help="Password for the demo users (or set DEMO_PASSWORD).")

    def handle(self, *args, **options):
        password = options["password"] or os.environ.get("DEMO_PASSWORD")

        if Medicine.objects.exists():
            self.stdout.write("Medicines already exist, so demo data was not added.")
        else:
            with transaction.atomic():
                self.create_data()
            self.stdout.write(self.style.SUCCESS("Demo data created."))

        if password:
            self.create_users(password)
        else:
            self.stdout.write("No password given, so demo users were not created.")

    # ------------------------------------------------------------------
    def create_data(self):
        today = timezone.localdate()
        categories = {name: Category.objects.create(category_name=name) for name in CATEGORIES}

        medicines = {}
        for name, generic, category, threshold in MEDICINES:
            medicines[name] = Medicine.objects.create(
                medicine_name=name,
                generic_name=generic,
                description=f"{generic}, a commonly stocked medicine (demo data).",
                low_stock_threshold=threshold,
                category=categories[category],
            )

        suppliers = [
            Supplier.objects.create(sup_name=n, contact_person=c, phone_no=p, address=a)
            for n, c, p, a in SUPPLIERS
        ]

        batches = {}
        for index, (medicine, batch_no, days, quantity, buy, mrp) in enumerate(BATCHES, start=1):
            order = PurchaseOrder.objects.create(
                medicine_name=medicine,
                quantity_ordered=quantity,
                supplier=suppliers[index % len(suppliers)],
                status="COMPLETED",
            )
            invoice = PurchaseInvoice.objects.create(
                purchase_order_item=order,
                invoice_no=f"INV-DEMO-{index:03d}",
                received_date=today - timedelta(days=20),
                total_amount=round(float(buy) * quantity, 2),
            )
            expiry = today + timedelta(days=days)
            batches[batch_no] = Batch.objects.create(
                batch_no=batch_no,
                manufacture_date=expiry - timedelta(days=730),
                expiry_date=expiry,
                initial_quantity=quantity,
                current_quantity=quantity,
                purchase_price=buy,
                mrp=mrp,
                medicine=medicines[medicine],
                purchaseOrder=invoice,
            )

        # Sales go through the model, so stock and bills are calculated by the real rules.
        self.sale("Ravi Kumar", "9876500001", [("PCM-2601", 15), ("PCM-2605", 10)], batches, "COMPLETED")
        self.sale("Sita Devi", "9876500002", [("IBU-2602", 10), ("CTZ-2606", 2)], batches, "COMPLETED")
        self.sale("Mohan Lal", "9876500003", [("AMX-2603", 5)], batches, "CANCELLED")

    def sale(self, name, phone, lines, batches, final_status):
        order = Order.objects.create(customer_name=name, phone_no=phone)

        for batch_no, quantity in lines:
            SalesOrderItem(order=order, batch=batches[batch_no], quantity=quantity).save()

        if final_status == "CANCELLED":
            # same effect as the cancel_order endpoint: stock goes back, items stay for history
            for item in order.items.all():
                Batch.objects.filter(pk=item.batch_id).update(
                    current_quantity=F("current_quantity") + item.quantity
                )

        Order.objects.filter(pk=order.pk).update(status=final_status)

    def create_users(self, password):
        for username, group_name in (("demo_admin", "ADMIN"), ("demo_seller", "SELLER")):
            user, _ = User.objects.get_or_create(username=username)
            user.is_staff = False        # can use the app, not the Django admin site
            user.is_superuser = False
            user.is_active = True
            user.set_password(password)
            user.save()
            group, _ = Group.objects.get_or_create(name=group_name)
            user.groups.set([group])

        self.stdout.write(self.style.SUCCESS("Demo users ready: demo_admin (ADMIN), demo_seller (SELLER)."))
