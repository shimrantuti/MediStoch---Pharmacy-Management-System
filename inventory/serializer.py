from django.utils import timezone
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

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
from inventory.permissions import get_user_role


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    """Adds the user's role to the JWT so the React app can tailor its UI.

    The claim is only a UI hint. Every API call is still authorised on the
    server through the permission classes in permissions.py.
    """

    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["role"] = get_user_role(user)
        token["username"] = user.get_username()
        return token


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = "__all__"


class MedicineSerializer(serializers.ModelSerializer):
    class Meta:
        model = Medicine
        fields = "__all__"


class SupplierSerializer(serializers.ModelSerializer):
    class Meta:
        model = Supplier
        fields = "__all__"


class PurchaseOrderSerializer(serializers.ModelSerializer):
    # Lets the Purchases page show the supplier's name instead of its id.
    supplier_name = serializers.CharField(source="supplier.sup_name", read_only=True)

    class Meta:
        model = PurchaseOrder
        fields = "__all__"
        # An order only becomes COMPLETED through the receive-stock action,
        # which is what actually creates the invoice and the stock batch.
        read_only_fields = ["status", "order_date"]

    def validate_medicine_name(self, value):
        if not Medicine.objects.filter(medicine_name=value).exists():
            raise serializers.ValidationError(
                "No medicine with this name exists. Add it under Medicines first."
            )
        return value

    def validate_quantity_ordered(self, value):
        if value < 1:
            raise serializers.ValidationError("Quantity must be at least 1.")
        return value


class PurchaseInvoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = PurchaseInvoice
        fields = "__all__"


class BatchSerializer(serializers.ModelSerializer):
    # Read-only convenience so the UI can show names without extra requests.
    medicine_name = serializers.CharField(source="medicine.medicine_name", read_only=True)

    class Meta:
        model = Batch
        fields = "__all__"

    def validate(self, attrs):
        # PATCH sends only some fields, so fall back to the stored values.
        def value(name):
            if name in attrs:
                return attrs[name]
            return getattr(self.instance, name, None)

        manufacture = value("manufacture_date")
        expiry = value("expiry_date")
        initial = value("initial_quantity")
        current = value("current_quantity")

        if manufacture and expiry and expiry <= manufacture:
            raise serializers.ValidationError(
                {"expiry_date": "Expiry date must be after the manufacture date."}
            )

        if initial is not None and current is not None and current > initial:
            raise serializers.ValidationError(
                {"current_quantity": "Current quantity cannot exceed the initial quantity."}
            )

        return attrs


class OrderSerializer(serializers.ModelSerializer):
    class Meta:
        model = Order
        fields = "__all__"
        # The bill is always computed from the order items, never client-supplied.
        read_only_fields = ["total_amount", "timestamp"]

    def validate(self, attrs):
        # ---- creating an order ----
        if self.instance is None:
            if attrs.get("status", "DRAFT") != "DRAFT":
                raise serializers.ValidationError(
                    {"status": "A new order must start as DRAFT."}
                )
            return attrs

        # ---- updating an order ----
        if "customer_name" in attrs or "phone_no" in attrs:
            raise serializers.ValidationError(
                "Customer name and phone number cannot be changed after order creation."
            )

        if "status" in attrs:
            new_status = attrs["status"]

            if self.instance.status == "COMPLETED":
                raise serializers.ValidationError("Completed order cannot be changed.")

            if self.instance.status == "CANCELLED":
                raise serializers.ValidationError("Cancelled order cannot be changed.")

            if new_status not in ["COMPLETED", "CANCELLED"]:
                raise serializers.ValidationError("Invalid order status.")

            if new_status == "COMPLETED" and not self.instance.items.exists():
                raise serializers.ValidationError(
                    "An order with no items cannot be completed."
                )

        return attrs


class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = SalesOrderItem
        fields = "__all__"
        # Price is a snapshot of the batch MRP taken by the server.
        read_only_fields = ["price_at_sale"]

    def validate(self, attrs):
        if self.instance and "order" in attrs and attrs["order"].pk != self.instance.order_id:
            raise serializers.ValidationError(
                {"order": "An item cannot be moved to another order."}
            )
        return attrs


class ReceiveStockSerializer(serializers.Serializer):
    """Delivery details entered when a purchase order arrives."""

    invoice_no = serializers.CharField(max_length=100)
    received_date = serializers.DateField()
    total_amount = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0)
    batch_no = serializers.CharField(max_length=50)
    manufacture_date = serializers.DateField()
    expiry_date = serializers.DateField()
    quantity = serializers.IntegerField(min_value=1)
    purchase_price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0)
    mrp = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0)

    def validate_invoice_no(self, value):
        if PurchaseInvoice.objects.filter(invoice_no=value).exists():
            raise serializers.ValidationError("This invoice number is already recorded.")
        return value

    def validate_batch_no(self, value):
        if Batch.objects.filter(batch_no=value).exists():
            raise serializers.ValidationError("This batch number already exists.")
        return value

    def validate(self, attrs):
        if attrs["manufacture_date"] > timezone.localdate():
            raise serializers.ValidationError(
                {"manufacture_date": "Manufacture date cannot be in the future."}
            )
        if attrs["expiry_date"] <= attrs["manufacture_date"]:
            raise serializers.ValidationError(
                {"expiry_date": "Expiry date must be after the manufacture date."}
            )
        if attrs["expiry_date"] <= timezone.localdate():
            raise serializers.ValidationError(
                {"expiry_date": "This stock has already expired and cannot be received."}
            )
        return attrs
