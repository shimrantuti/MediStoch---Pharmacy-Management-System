from datetime import timedelta

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import F, ProtectedError, Q, RestrictedError, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers as drf_serializers
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.filters import SearchFilter
from rest_framework.response import Response
from rest_framework_simplejwt.views import TokenObtainPairView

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
from inventory.permissions import (
    IsAdmin,
    IsAdminBatchDispose,
    IsAdminOrSellerOrder,
    IsAdminOrSellerOrderItem,
    IsAdminOrSellerReadOnly,
)
from inventory.serializer import (
    BatchSerializer,
    CategorySerializer,
    CustomTokenObtainPairSerializer,
    MedicineSerializer,
    OrderItemSerializer,
    OrderSerializer,
    PurchaseInvoiceSerializer,
    PurchaseOrderSerializer,
    ReceiveStockSerializer,
    SupplierSerializer,
)


# =========================================
# HELPERS
# =========================================
def _to_drf_error(exc):
    """Turn a model-level ValidationError into a proper HTTP 400."""
    if hasattr(exc, "error_dict"):
        return drf_serializers.ValidationError(exc.message_dict)
    return drf_serializers.ValidationError(exc.messages)


def _conflict(message):
    return Response({"error": message}, status=status.HTTP_409_CONFLICT)


class ConflictOnProtectedDeleteMixin:
    """Return 409 instead of a 500 when a row is still referenced elsewhere."""

    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except (ProtectedError, RestrictedError):
            return _conflict(
                "This record is referenced by other records and cannot be deleted."
            )


# =========================================
# AUTH
# =========================================
class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer


# =========================================
# MASTER DATA
# =========================================
class CategoryView(ConflictOnProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = Category.objects.all().order_by("id")
    serializer_class = CategorySerializer
    permission_classes = [IsAdminOrSellerReadOnly]

    def destroy(self, request, *args, **kwargs):
        if self.get_object().medicine_set.exists():
            return _conflict("Category still has medicines and cannot be deleted.")
        return super().destroy(request, *args, **kwargs)


class MedicineView(ConflictOnProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = Medicine.objects.all().order_by("id")
    serializer_class = MedicineSerializer
    permission_classes = [IsAdminOrSellerReadOnly]

    filter_backends = [SearchFilter]
    search_fields = ["medicine_name"]


class SupplierView(ConflictOnProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = Supplier.objects.all().order_by("id")
    serializer_class = SupplierSerializer
    permission_classes = [IsAdmin]

    def destroy(self, request, *args, **kwargs):
        # The schema cascades Supplier -> PurchaseOrder -> Invoice -> Batch,
        # so deleting a supplier with history would silently wipe stock.
        if self.get_object().purchaseorder_set.exists():
            return _conflict("Supplier has purchase history and cannot be deleted.")
        return super().destroy(request, *args, **kwargs)


class PurchaseOrderView(ConflictOnProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = PurchaseOrder.objects.all().order_by("id")
    serializer_class = PurchaseOrderSerializer
    permission_classes = [IsAdmin]

    def destroy(self, request, *args, **kwargs):
        if self.get_object().purchaseinvoice_set.exists():
            return _conflict("Purchase order already has invoices and cannot be deleted.")
        return super().destroy(request, *args, **kwargs)

    # =========================================
    # RECEIVE STOCK  (purchase order -> invoice + batch)
    # =========================================
    @action(detail=True, methods=["post"])
    def receive(self, request, pk=None):
        serializer = ReceiveStockSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            with transaction.atomic():
                order = get_object_or_404(
                    PurchaseOrder.objects.select_for_update(), pk=pk
                )

                if order.status.upper() == "COMPLETED":
                    return Response(
                        {"error": "This purchase order has already been received."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                medicine = Medicine.objects.filter(
                    medicine_name=order.medicine_name
                ).first()

                if medicine is None:
                    return Response(
                        {"error": f'Medicine "{order.medicine_name}" does not exist. '
                                  "Add it under Medicines first."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                invoice = PurchaseInvoice.objects.create(
                    purchase_order_item=order,
                    invoice_no=data["invoice_no"],
                    received_date=data["received_date"],
                    total_amount=data["total_amount"],
                )

                batch = Batch.objects.create(
                    batch_no=data["batch_no"],
                    manufacture_date=data["manufacture_date"],
                    expiry_date=data["expiry_date"],
                    initial_quantity=data["quantity"],
                    current_quantity=data["quantity"],
                    purchase_price=data["purchase_price"],
                    mrp=data["mrp"],
                    medicine=medicine,
                    purchaseOrder=invoice,
                )

                order.status = "COMPLETED"
                order.save(update_fields=["status"])

        except IntegrityError:
            # e.g. two people used the same batch/invoice number at once
            return Response(
                {"error": "Invoice number or batch number already exists."},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            {
                "message": "Stock received.",
                "purchase_order": order.id,
                "invoice_id": invoice.id,
                "batch_id": batch.id,
                "batch_no": batch.batch_no,
                "medicine": medicine.medicine_name,
                "quantity": batch.current_quantity,
            },
            status=status.HTTP_201_CREATED
        )


class PurchaseInvoiceView(ConflictOnProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = PurchaseInvoice.objects.all().order_by("id")
    serializer_class = PurchaseInvoiceSerializer
    permission_classes = [IsAdmin]

    def destroy(self, request, *args, **kwargs):
        if self.get_object().batch_set.exists():
            return _conflict("Invoice has stock batches and cannot be deleted.")
        return super().destroy(request, *args, **kwargs)


# =========================================
# BATCHES
# =========================================
class BatchView(ConflictOnProtectedDeleteMixin, viewsets.ModelViewSet):
    queryset = Batch.objects.select_related("medicine")
    serializer_class = BatchSerializer
    permission_classes = [IsAdminOrSellerReadOnly]

    def get_permissions(self):
        if self.action == "dispose":
            return [IsAdminBatchDispose()]

        return super().get_permissions()

    def get_queryset(self):
        queryset = super().get_queryset()

        medicine_id = self.request.query_params.get("medicine")

        if medicine_id:
            queryset = queryset.filter(
                medicine_id=medicine_id,
                current_quantity__gt=0,
                expiry_date__gt=timezone.localdate(),
                inventory_status="ACTIVE",
            ).order_by("expiry_date", "id")

        return queryset

    @action(detail=False, methods=["get"])
    def out_of_stock(self, request):
        today = timezone.localdate()

        medicines = (
            Medicine.objects
            .annotate(
                available_stock=Sum(
                    "batch__current_quantity",
                    filter=Q(
                        batch__current_quantity__gt=0,
                        batch__expiry_date__gt=today,
                        batch__inventory_status="ACTIVE",
                    )
                )
            )
            .filter(
                Q(available_stock=0) |
                Q(available_stock__isnull=True)
            )
            .order_by("medicine_name")
        )

        page = self.paginate_queryset(medicines)

        data = [
            {
                "medicine_id": medicine.id,
                "medicine_name": medicine.medicine_name,
                "available_stock": medicine.available_stock or 0
            }
            for medicine in page
        ]

        return self.get_paginated_response(data)

    @action(detail=False, methods=["get"])
    def expiring_soon(self, request):
        today = timezone.localdate()
        expiry_limit = today + timedelta(days=30)

        batches = (
            Batch.objects
            .filter(
                current_quantity__gt=0,
                expiry_date__gt=today,
                expiry_date__lte=expiry_limit,
                inventory_status="ACTIVE",
            )
            .select_related("medicine")
            .order_by("expiry_date", "id")
        )

        page = self.paginate_queryset(batches)

        serializer = self.get_serializer(page, many=True)

        return self.get_paginated_response(serializer.data)

    @action(detail=False, methods=["get"])
    def expired(self, request):
        today = timezone.localdate()

        batches = (
            Batch.objects
            .filter(
                current_quantity__gt=0,
                expiry_date__lt=today,
                inventory_status="ACTIVE"
            )
            .select_related("medicine")
            .order_by("expiry_date", "id")
        )

        page = self.paginate_queryset(batches)

        serializer = self.get_serializer(page, many=True)

        return self.get_paginated_response(serializer.data)

    @action(detail=True, methods=["post"])
    def dispose(self, request, pk=None):
        with transaction.atomic():
            batch = get_object_or_404(Batch.objects.select_for_update(), pk=pk)

            today = timezone.localdate()

            if batch.expiry_date >= today:
                return Response(
                    {"error": "Only expired batches can be removed from inventory."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if batch.current_quantity <= 0:
                return Response(
                    {"error": "This batch has no remaining stock."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if batch.inventory_status == "DISPOSED":
                return Response(
                    {"error": "This batch has already been removed from inventory."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            batch.inventory_status = "DISPOSED"
            batch.save(update_fields=["inventory_status"])

        return Response(
            {
                "message": "Batch removed from inventory successfully.",
                "batch_id": batch.id,
                "batch_no": batch.batch_no,
                "inventory_status": batch.inventory_status
            },
            status=status.HTTP_200_OK
        )


# =========================================
# ORDERS
# =========================================
class OrderView(viewsets.ModelViewSet):

    queryset = Order.objects.all().order_by("id")
    serializer_class = OrderSerializer
    permission_classes = [IsAdminOrSellerOrder]

    # =========================================
    # ADD MEDICINE  (FEFO allocation)
    # =========================================
    @action(detail=True, methods=["post"])
    def add_medicine(self, request, pk=None):

        medicine_id = request.data.get("medicine")
        starting_batch_id = request.data.get("starting_batch")
        quantity = request.data.get("quantity")

        if not medicine_id or not starting_batch_id or quantity is None:
            return Response(
                {"error": "medicine, starting_batch and quantity are required."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            medicine_id = int(medicine_id)
            starting_batch_id = int(starting_batch_id)
            quantity = int(quantity)
        except (TypeError, ValueError):
            return Response(
                {"error": "medicine, starting_batch and quantity must be valid numbers."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if quantity <= 0:
            return Response(
                {"error": "Quantity must be greater than 0."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            with transaction.atomic():

                order = get_object_or_404(
                    Order.objects.select_for_update(),
                    pk=pk
                )

                if order.status != "DRAFT":
                    return Response(
                        {"error": "Medicine can only be added to a DRAFT order."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                today = timezone.localdate()

                # Lock every batch of this medicine in ascending-id order.
                # (One consistent lock order across the app => no deadlocks.)
                medicine_batches = list(
                    Batch.objects
                    .select_for_update()
                    .filter(medicine_id=medicine_id)
                    .order_by("id")
                )

                starting_batch = next(
                    (b for b in medicine_batches if b.pk == starting_batch_id),
                    None
                )

                if starting_batch is None:
                    return Response(
                        {"error": "Selected batch does not belong to this medicine."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                if starting_batch.inventory_status != "ACTIVE":
                    return Response(
                        {"error": "This batch has been removed from inventory."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                if starting_batch.expiry_date <= today:
                    return Response(
                        {"error": "This batch has already expired."},
                        status=status.HTTP_400_BAD_REQUEST
                    )

                # Selected batch + later valid batches, earliest expiry first
                batches = sorted(
                    (
                        b for b in medicine_batches
                        if b.inventory_status == "ACTIVE"
                        and b.current_quantity > 0
                        and b.expiry_date > today
                        and b.expiry_date >= starting_batch.expiry_date
                    ),
                    key=lambda b: (b.expiry_date, b.pk)
                )

                available_stock = sum(b.current_quantity for b in batches)

                if available_stock < quantity:
                    return Response(
                        {
                            "error": (
                                f"Only {available_stock} items available "
                                "from the selected batch onward."
                            ),
                            "available_quantity": available_stock,
                            "requested_quantity": quantity
                        },
                        status=status.HTTP_400_BAD_REQUEST
                    )

                remaining = quantity
                allocated_items = []

                # FEFO allocation
                for batch in batches:

                    if remaining == 0:
                        break

                    quantity_from_batch = min(remaining, batch.current_quantity)

                    item = SalesOrderItem(
                        order=order,
                        batch=batch,
                        quantity=quantity_from_batch,
                        price_at_sale=batch.mrp
                    )

                    # Model save() re-validates and deducts stock atomically
                    item.save()

                    allocated_items.append({
                        "item_id": item.id,
                        "batch_id": batch.id,
                        "batch_no": batch.batch_no,
                        "quantity": quantity_from_batch,
                        "expiry_date": batch.expiry_date,
                        "price_at_sale": item.price_at_sale
                    })

                    remaining -= quantity_from_batch

        except DjangoValidationError as exc:
            # Raised inside atomic(): everything allocated so far is rolled back.
            return Response(
                {"error": " ".join(exc.messages)},
                status=status.HTTP_400_BAD_REQUEST
            )

        return Response(
            {
                "message": "Medicine added successfully.",
                "medicine": medicine_id,
                "requested_quantity": quantity,
                "allocated_items": allocated_items
            },
            status=status.HTTP_201_CREATED
        )

    # =========================================
    # CANCEL ORDER
    # =========================================
    @action(detail=True, methods=["post"])
    def cancel_order(self, request, pk=None):

        with transaction.atomic():

            order = get_object_or_404(
                Order.objects.select_for_update(),
                pk=pk
            )

            if order.status != "DRAFT":
                return Response(
                    {"error": "Only DRAFT orders can be cancelled."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Lock order items
            items = list(
                SalesOrderItem.objects
                .select_for_update()
                .filter(order=order)
            )

            # Lock related batches in consistent (ascending id) order
            batch_ids = sorted({item.batch_id for item in items})

            list(
                Batch.objects
                .select_for_update()
                .filter(pk__in=batch_ids)
                .order_by("id")
            )

            # Restore stock WITHOUT deleting order items (keeps the audit trail)
            for item in items:

                Batch.objects.filter(
                    pk=item.batch_id
                ).update(
                    current_quantity=F("current_quantity") + item.quantity
                )

            order.status = "CANCELLED"
            order.save(update_fields=["status"])

        return Response(
            {
                "message": "Order cancelled and stock restored.",
                "order_id": order.id,
                "status": order.status,
                "restored_items": [
                    {
                        "item_id": item.id,
                        "batch_id": item.batch_id,
                        "quantity_restored": item.quantity
                    }
                    for item in items
                ]
            },
            status=status.HTTP_200_OK
        )

    # =========================================
    # UPDATE (PUT / PATCH)
    # =========================================
    # DRF's partial_update() calls update(), so overriding update() covers both.
    def update(self, request, *args, **kwargs):

        if request.data.get("status") == "CANCELLED":
            return Response(
                {
                    "error": (
                        "Use cancel_order endpoint to cancel "
                        "and restore stock."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        # Lock the row first so completing an order cannot race with a
        # simultaneous cancel_order / add_medicine on the same order.
        with transaction.atomic():
            get_object_or_404(
                Order.objects.select_for_update(),
                pk=kwargs["pk"]
            )

            return super().update(request, *args, **kwargs)


class SalesOrderItemView(viewsets.ModelViewSet):
    queryset = SalesOrderItem.objects.all().order_by("id")
    serializer_class = OrderItemSerializer
    permission_classes = [IsAdminOrSellerOrderItem]

    def partial_update(self, request, *args, **kwargs):
        item = self.get_object()

        if item.order.status != "DRAFT":
            return Response(
                {"error": "Cannot update items of a completed or cancelled order."},
                status=status.HTTP_400_BAD_REQUEST
            )

        return super().partial_update(request, *args, **kwargs)

    # Business rules live on the model; surface them as HTTP 400, not 500.
    def perform_create(self, serializer):
        try:
            serializer.save()
        except DjangoValidationError as exc:
            raise _to_drf_error(exc)

    def perform_update(self, serializer):
        try:
            serializer.save()
        except DjangoValidationError as exc:
            raise _to_drf_error(exc)

    def perform_destroy(self, instance):
        try:
            instance.delete()
        except DjangoValidationError as exc:
            raise _to_drf_error(exc)
