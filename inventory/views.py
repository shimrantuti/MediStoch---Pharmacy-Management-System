from django.shortcuts import render
from django.http import JsonResponse
from rest_framework import viewsets
from inventory import serializer
from inventory.serializer import CategorySerializer
from inventory.serializer import MedicineSerializer
from inventory.serializer import SupplierSerializer,PurchaseOrderSerializer,PurchaseInvoiceSerializer
from inventory.serializer import BatchSerializer,OrderSerializer,OrderItemSerializer
from inventory.models import Category
from  inventory.models import Medicine
from  inventory.models import Supplier,PurchaseOrder,PurchaseInvoice
from  inventory.models import Batch,Order,SalesOrderItem,PurchaseInvoice
from rest_framework.permissions import IsAuthenticated
from inventory.permissions import (
    IsAdmin,
    IsAdminOrSellerReadOnly,
    IsAdminOrSellerOrder,
    IsAdminOrSellerOrderItem,
    IsAdminBatchDispose,
)
from django.db.models import F
from django.db import transaction
from rest_framework.response import Response
from rest_framework import status, viewsets
from rest_framework.filters import SearchFilter
from django.utils import timezone
from rest_framework.decorators import action
from django.db.models import Sum , Q
from datetime import timedelta
from django.db import transaction
from rest_framework.response import Response
from rest_framework import status

# Create your views here.
class CategoryView(viewsets.ModelViewSet):
    queryset=Category.objects.all()
    serializer_class=CategorySerializer
    permission_classes = [IsAdminOrSellerReadOnly]
     
class MedicineView(viewsets.ModelViewSet):
    queryset=Medicine.objects.all()
    serializer_class=MedicineSerializer
    permission_classes = [IsAdminOrSellerReadOnly]

    filter_backends = [SearchFilter]
    search_fields = ["medicine_name"]

class SupplierView(viewsets.ModelViewSet):
    queryset=Supplier.objects.all()
    serializer_class=SupplierSerializer
    permission_classes = [IsAdmin]


class PurchaseOrderView(viewsets.ModelViewSet) :
      queryset=PurchaseOrder.objects.all()
      serializer_class=PurchaseOrderSerializer
      permission_classes = [IsAdmin]


class PurchaseInvoiceView(viewsets.ModelViewSet) :
      queryset=PurchaseInvoice.objects.all()
      serializer_class=PurchaseInvoiceSerializer
      permission_classes = [IsAdmin]


class BatchView(viewsets.ModelViewSet):
    queryset=Batch.objects.all()
    serializer_class=BatchSerializer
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
                expiry_date__gt=timezone.now().date(),
                
            ).order_by("expiry_date")

        return queryset
    @action(detail=False, methods=["get"])
    def out_of_stock(self, request):
        today = timezone.now().date()

        medicines = (
            Medicine.objects
            .annotate(
                available_stock=Sum(
                    "batch__current_quantity",
                    filter=Q(
                        batch__current_quantity__gt=0,
                        batch__expiry_date__gt=today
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
        today = timezone.now().date()
        expiry_limit = today + timedelta(days=30)

        batches = (
            Batch.objects
            .filter(
                current_quantity__gt=0,
                expiry_date__gt=today,
                expiry_date__lte=expiry_limit
            )
            .select_related("medicine")
            .order_by("expiry_date", "id")
        )

        page = self.paginate_queryset(batches)

        serializer = self.get_serializer(page, many=True)

        return self.get_paginated_response(serializer.data)


    @action(detail=False, methods=["get"])
    def expired(self, request):
        today = timezone.now().date()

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
        batch = self.get_object()

        today = timezone.now().date()

        if batch.expiry_date >= today:
            return Response(
                {
                    "error": "Only expired batches can be removed from inventory."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        if batch.current_quantity <= 0:
            return Response(
                {
                    "error": "This batch has no remaining stock."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        if batch.inventory_status == "DISPOSED":
            return Response(
                {
                    "error": "This batch has already been removed from inventory."
                },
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
    

class OrderView(viewsets.ModelViewSet):

    queryset = Order.objects.all()
    serializer_class = OrderSerializer
    permission_classes = [IsAdminOrSellerOrder]

    # =========================================
    # ADD MEDICINE
    # =========================================
    @action(detail=True, methods=["post"])
    def add_medicine(self, request, pk=None):

        medicine_id = request.data.get("medicine")
        starting_batch_id = request.data.get("starting_batch")
        quantity = request.data.get("quantity")

        with transaction.atomic():

            order = (
                Order.objects
                .select_for_update()
                .get(pk=pk)
            )

            if order.status != "DRAFT":
                return Response(
                    {"error": "Medicine can only be added to a DRAFT order."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if not medicine_id or not starting_batch_id or quantity is None:
                return Response(
                    {
                        "error": "medicine, starting_batch and quantity are required."
                    },
                    status=status.HTTP_400_BAD_REQUEST
                )

            try:
                quantity = int(quantity)
            except (TypeError, ValueError):
                return Response(
                    {"error": "Quantity must be a valid number."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if quantity <= 0:
                return Response(
                    {"error": "Quantity must be greater than 0."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            today = timezone.now().date()

            # Selected batch
            try:
                starting_batch = (
                    Batch.objects
                    .select_for_update()
                    .get(
                        pk=starting_batch_id,
                        medicine_id=medicine_id
                    )
                )

            except Batch.DoesNotExist:
                return Response(
                    {
                        "error": "Selected batch does not belong to this medicine."
                    },
                    status=status.HTTP_400_BAD_REQUEST
                )

            if starting_batch.expiry_date <= today:
                return Response(
                    {"error": "This batch has already expired."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Selected batch + later valid batches
            batches = list(
                Batch.objects
                .select_for_update()
                .filter(
                    medicine_id=medicine_id,
                    expiry_date__gt=today,
                    current_quantity__gt=0,
                    expiry_date__gte=starting_batch.expiry_date,
                    inventory_status="ACTIVE"
                )
                .order_by("expiry_date", "id")
            )

            available_stock = sum(
                batch.current_quantity
                for batch in batches
            )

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

                quantity_from_batch = min(
                    remaining,
                    batch.current_quantity
                )

                item = SalesOrderItem(
                    order=order,
                    batch=batch,
                    quantity=quantity_from_batch,
                    price_at_sale=batch.mrp
                )

                # Existing model save deducts stock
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

            order = (
                Order.objects
                .select_for_update()
                .get(pk=pk)
            )

            if order.status != "DRAFT":
                return Response(
                    {
                        "error": "Only DRAFT orders can be cancelled."
                    },
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Lock order items
            items = list(
                SalesOrderItem.objects
                .select_for_update()
                .filter(order=order)
            )

            # Lock related batches in consistent order
            batch_ids = sorted({
                item.batch_id
                for item in items
            })

            batches = {
                batch.id: batch
                for batch in (
                    Batch.objects
                    .select_for_update()
                    .filter(pk__in=batch_ids)
                    .order_by("id")
                )
            }

            # Restore stock WITHOUT deleting order items
            for item in items:

                Batch.objects.filter(
                    pk=item.batch_id
                ).update(
                    current_quantity=F("current_quantity") + item.quantity
                )

            # Update order status
            order.status = "CANCELLED"

            order.save(
                update_fields=["status"]
            )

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
    # PREVENT PATCH/PUT CANCELLATION
    # =========================================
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

        return super().update(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):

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

        return super().partial_update(request, *args, **kwargs)


class SalesOrderItemView(viewsets.ModelViewSet):
    queryset = SalesOrderItem.objects.all()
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