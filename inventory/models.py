from django.db import models 
from django.core.exceptions import ValidationError
from django.db.models import Sum , F
from django.utils import timezone
from django.db import transaction
import logging


class Category(models.Model):
    category_name=models.CharField(max_length=100)
    description=models.TextField(blank=True)

    class Meta:
        verbose_name_plural = "Categories"

    def __str__(self):
        return self.category_name
    

class Medicine(models.Model):
    medicine_name=models.CharField(max_length=200,unique=True)
    generic_name=models.CharField(max_length=200)
    description=models.TextField()
    low_stock_threshold=models.PositiveIntegerField(default = 0)
    category=models.ForeignKey("inventory.Category", on_delete=models.CASCADE)


    @property
    def total_available_stock(self):
        today = timezone.localdate()
        valid_batches = self.batch_set.filter(
            expiry_date__gt=today,
            inventory_status="ACTIVE",
        )
        total=valid_batches.aggregate(Sum("current_quantity"))["current_quantity__sum"]
        return total or 0
    
    def stock_status(self):
        total=self.total_available_stock
        if total == 0:
            return "❌ Out of Stock"
        
        elif total < self.low_stock_threshold:
            return f"⚠️ Low Stock!! "
        
        return "✅ In Stock"
    
    class Meta:
        verbose_name_plural="Medicines"

    def __str__(self):
        return self.medicine_name

class Supplier(models.Model):
    sup_name=models.CharField(max_length=100,unique=True)
    contact_person=models.CharField(max_length=100)
    phone_no=models.CharField(max_length=15)
    email=models.EmailField(blank=True)
    address=models.TextField()
    gst_number=models.CharField(max_length=15,blank=True)

    class Meta:
        verbose_name_plural = "Suppliers"


    def __str__(self):
        return self.sup_name


class PurchaseOrder(models.Model):
    medicine_name = models.CharField(max_length=255)
    quantity_ordered = models.PositiveIntegerField()
    supplier = models.ForeignKey(Supplier, on_delete=models.CASCADE)
    order_date = models.DateField(auto_now_add=True)
    status = models.CharField(max_length=20, default='Pending') # e.g., Pending, Received

    def __str__(self):
        return f"Order: {self.medicine_name} from {self.supplier.sup_name}"

  #Purchase Detail with Legal Document (Invoice)
class PurchaseInvoice(models.Model):
   
    purchase_order_item = models.ForeignKey(PurchaseOrder, on_delete=models.CASCADE)
    
    invoice_no = models.CharField(max_length=100, unique=True) # The ID from the paper bill
    received_date = models.DateField()
    total_amount = models.DecimalField(max_digits=10, decimal_places=2)

    def __str__(self):
        return f"Invoice {self.invoice_no}"


class Batch(models.Model):
    batch_no = models.CharField(max_length=50, unique=True)
    manufacture_date = models.DateField()  
    expiry_date = models.DateField()  
    initial_quantity = models.PositiveIntegerField()
    current_quantity = models.PositiveIntegerField()
    purchase_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    mrp = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    medicine = models.ForeignKey("Medicine", on_delete=models.PROTECT) 
    purchaseOrder = models.ForeignKey("PurchaseInvoice", on_delete=models.CASCADE)

    class Meta:

        constraints = [
            models.CheckConstraint(
                condition = models.Q(current_quantity__gte = 0),
                name = "batch_current_quantity_not_negative"
            )
        ]
        ordering = ['expiry_date','batch_no'] # Fixes the Autocomplete requirement
        verbose_name_plural="Batches"


    def __str__(self):
       
        return f"{self.medicine.medicine_name} - {self.batch_no}"

    INVENTORY_STATUS_CHOICES = [
    ("ACTIVE", "Active"),
    ("DISPOSED", "Disposed"),
]

    inventory_status = models.CharField(
    max_length=20,
    choices=INVENTORY_STATUS_CHOICES,
    default="ACTIVE"
)
    

class Order(models.Model):
    customer_name=models.CharField(max_length=100,null=False)
    phone_no=models.CharField(max_length=15,blank=True)
    timestamp=models.DateTimeField(auto_now_add=True)
    total_amount=models.DecimalField(max_digits=10, decimal_places=2,default=0.00)


    STATUS_CHOICES = [
    ("DRAFT", "Draft"),
    ("COMPLETED", "Completed"),
    ("CANCELLED", "Cancelled"),
    ]

    status = models.CharField(
    max_length=20,
    choices=STATUS_CHOICES,
    default="DRAFT"
    )
     

    def update_total_bill(self):
        items=self.items.all()
        bill = sum(item.quantity * item.price_at_sale for item in items)
        self.total_amount = bill
        self.save(update_fields=["total_amount"])
    def __str__(self):
        return self.customer_name
    


logger = logging.getLogger(__name__)


class SalesOrderItem(models.Model):

    order = models.ForeignKey(
        'Order',
        on_delete=models.CASCADE,
        related_name='items'
    )

    batch = models.ForeignKey(
        'Batch',
        on_delete=models.PROTECT
    )

    quantity = models.PositiveIntegerField()

    price_at_sale = models.DecimalField(
        max_digits=15,
        decimal_places=2,
        null=True,
        blank=True
    )

    # =========================================
    # VALIDATION
    # =========================================
    def clean(self):

        errors = {}

        if not self.order_id:
            errors["order"] = "Order is required."

        if not self.batch_id:
            errors["batch"] = "Batch is required."

        if self.quantity is None or self.quantity <= 0:
            errors["quantity"] = (
                "Quantity must be greater than 0."
            )

        if errors:
            raise ValidationError(errors)

    # =========================================
    # STOCK HELPERS
    # =========================================
    @staticmethod
    def increase_stock(batch_id, qty):

        if qty > 0:
            Batch.objects.filter(
                pk=batch_id
            ).update(
                current_quantity=F("current_quantity") + qty
            )


    @staticmethod
    def decrease_stock(batch_id, qty):

        if qty > 0:
            Batch.objects.filter(
                pk=batch_id
            ).update(
                current_quantity=F("current_quantity") - qty
            )

    # =========================================
    # BUSINESS RULES
    # =========================================
    # Lock order used everywhere in the app:  Order -> Batches (ascending id).
    # Taking locks in one consistent order is what prevents deadlocks when two
    # requests touch the same rows at the same time (effective on PostgreSQL).
    @staticmethod
    def _lock_draft_order(order_id):
        order = Order.objects.select_for_update().get(pk=order_id)

        if order.status != "DRAFT":
            raise ValidationError({
                "order": "Items can only be changed while the order is in DRAFT status."
            })

        return order

    @staticmethod
    def _assert_batch_sellable(batch):
        if batch.inventory_status != "ACTIVE":
            raise ValidationError({
                "batch": "This batch has been removed from inventory."
            })

        if batch.expiry_date <= timezone.localdate():
            raise ValidationError({
                "batch": "This batch has expired."
            })

    # =========================================
    # SAVE
    # =========================================
    def save(self, *args, **kwargs):

        try:

            self.full_clean()

            with transaction.atomic():

                order = self._lock_draft_order(self.order_id)

                is_update = self.pk is not None

                old_batch_id = None
                old_quantity = 0

                # =============================
                # UPDATE CASE
                # =============================
                if is_update:

                    old_item = (
                        SalesOrderItem.objects
                        .select_for_update()
                        .get(pk=self.pk)
                    )

                    if old_item.order_id != self.order_id:
                        raise ValidationError({
                            "order": "An item cannot be moved to another order."
                        })

                    old_batch_id = old_item.batch_id
                    old_quantity = old_item.quantity

                    # Deadlock-safe lock ordering (ascending id)
                    batch_ids = sorted({old_batch_id, self.batch_id})

                    locked_batches = (
                        Batch.objects
                        .select_for_update()
                        .filter(pk__in=batch_ids)
                        .order_by("id")
                    )

                    batch_map = {
                        batch.pk: batch
                        for batch in locked_batches
                    }

                    current_batch = batch_map[self.batch_id]

                    # Same batch update
                    if old_batch_id == self.batch_id:

                        available_stock = (
                            current_batch.current_quantity
                            + old_quantity
                        )

                        if self.quantity > available_stock:
                            raise ValidationError({
                                "quantity":
                                f"Only {available_stock} items available."
                            })

                        # Selling MORE from a batch re-checks that it is still sellable
                        if self.quantity > old_quantity:
                            self._assert_batch_sellable(current_batch)

                    # Batch changed
                    else:

                        self._assert_batch_sellable(current_batch)

                        if self.quantity > current_batch.current_quantity:
                            raise ValidationError({
                                "quantity":
                                f"Only {current_batch.current_quantity} items available in new batch."
                            })

                        # A different batch may have a different MRP
                        self.price_at_sale = current_batch.mrp

                # =============================
                # CREATE CASE
                # =============================
                else:

                    current_batch = (
                        Batch.objects
                        .select_for_update()
                        .get(pk=self.batch_id)
                    )

                    self._assert_batch_sellable(current_batch)

                    if self.quantity > current_batch.current_quantity:
                        raise ValidationError({
                            "quantity":
                            f"Only {current_batch.current_quantity} items available."
                        })

                # =============================
                # HISTORICAL PRICING
                # =============================
                if self.price_at_sale is None:
                    self.price_at_sale = current_batch.mrp

                # =============================
                # SAVE MAIN OBJECT FIRST
                # =============================
                super().save(*args, **kwargs)

                # =============================
                # STOCK UPDATE
                # =============================
                if is_update:

                    # SAME BATCH
                    if old_batch_id == self.batch_id:

                        delta = self.quantity - old_quantity

                        if delta > 0:
                            self.decrease_stock(current_batch.pk, delta)

                        elif delta < 0:
                            self.increase_stock(current_batch.pk, abs(delta))

                    # BATCH CHANGED
                    else:
                        self.increase_stock(old_batch_id, old_quantity)
                        self.decrease_stock(current_batch.pk, self.quantity)

                # CREATE
                else:
                    self.decrease_stock(current_batch.pk, self.quantity)

                # =============================
                # UPDATE ORDER TOTAL
                # =============================
                order.update_total_bill()

        except ValidationError:
            raise

        except Exception:

            logger.exception(
                f"Error saving SalesOrderItem "
                f"(PK={self.pk})"
            )

            raise

    # =========================================
    # DELETE
    # =========================================
    def delete(self, *args, **kwargs):

        try:

            with transaction.atomic():

                # Only DRAFT orders may lose items. This also prevents a
                # double refund: cancel_order already restores stock for
                # every item of a CANCELLED order.
                order = self._lock_draft_order(self.order_id)

                batch = (
                    Batch.objects
                    .select_for_update()
                    .get(pk=self.batch_id)
                )

                # Restore stock
                self.increase_stock(batch.pk, self.quantity)

                # Delete row
                result = super().delete(*args, **kwargs)

                # Update bill
                order.update_total_bill()

                return result

        except ValidationError:
            raise

        except Exception:

            logger.exception(
                f"Error deleting SalesOrderItem "
                f"(PK={self.pk})"
            )

            raise
