
import { useEffect, useState } from "react";
import api from "../services/api";

function NewSale() {
  const [medicines, setMedicines] = useState([]);
  const [batches, setBatches] = useState([]);
  const [allocatedItems, setAllocatedItems] = useState([]);

  const [orderId, setOrderId] = useState(null);
  const [saleTotal, setSaleTotal] = useState(0);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [medicineId, setMedicineId] = useState("");
  const [batchId, setBatchId] = useState("");
  const [quantity, setQuantity] = useState("");

  const [loadingMedicines, setLoadingMedicines] = useState(true);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [loading, setLoading] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadMedicines() {
      try {
        const response = await api.get("/inventory/medicine/");
        const data = response.data;
        const list = Array.isArray(data) ? data : data.results || [];

        if (active) setMedicines(list);
      } catch (err) {
        console.error(err.response?.data || err);
        if (active) setError("Could not load medicines.");
      } finally {
        if (active) setLoadingMedicines(false);
      }
    }

    loadMedicines();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadBatches() {
      setBatches([]);
      setBatchId("");
      setQuantity("");

      if (!medicineId) {
        setLoadingBatches(false);
        return;
      }

      setLoadingBatches(true);

      try {
        const response = await api.get(
          `/inventory/batch/?medicine=${medicineId}`
        );

        const data = response.data;
        const list = Array.isArray(data) ? data : data.results || [];

        if (active) {
          const today = new Date();
          today.setHours(0, 0, 0, 0);

          const validBatches = list
            .filter((batch) => {
              const expiry = new Date(
                `${batch.expiry_date}T00:00:00`
              );

              return (
                Number(batch.current_quantity) > 0 &&
                expiry > today &&
                batch.inventory_status !== "DISPOSED"
              );
            })
            .sort(
              (a, b) =>
                new Date(a.expiry_date) -
                new Date(b.expiry_date)
            );

          setBatches(validBatches);
        }
      } catch (err) {
        console.error(err.response?.data || err);
        if (active) setError("Could not load batches.");
      } finally {
        if (active) setLoadingBatches(false);
      }
    }

    loadBatches();

    return () => {
      active = false;
    };
  }, [medicineId]);

  const selectedBatch = batches.find(
    (batch) => String(batch.id) === String(batchId)
  );

  const eligibleBatches = selectedBatch
    ? batches.filter(
        (batch) =>
          new Date(`${batch.expiry_date}T00:00:00`) >=
          new Date(`${selectedBatch.expiry_date}T00:00:00`)
      )
    : [];

  const totalAvailableStock = eligibleBatches.reduce(
    (sum, batch) =>
      sum + Number(batch.current_quantity || 0),
    0
  );

  const price = selectedBatch
    ? Number(selectedBatch.mrp)
    : 0;

  const estimatedTotal = price * Number(quantity || 0);

  const handleMedicineChange = (event) => {
    setMedicineId(event.target.value);
    setBatchId("");
    setQuantity("");
    setMessage("");
    setError("");
  };

  const handleBatchChange = (event) => {
    setBatchId(event.target.value);
    setQuantity("");
    setMessage("");
    setError("");
  };

  const refreshBatches = async (medicine) => {
    const response = await api.get(
      `/inventory/batch/?medicine=${medicine}`
    );

    const data = response.data;
    const list = Array.isArray(data) ? data : data.results || [];

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const validBatches = list
      .filter(
        (batch) =>
          Number(batch.current_quantity) > 0 &&
          new Date(`${batch.expiry_date}T00:00:00`) > today &&
          batch.inventory_status !== "DISPOSED"
      )
      .sort(
        (a, b) =>
          new Date(a.expiry_date) -
          new Date(b.expiry_date)
      );

    setBatches(validBatches);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    setMessage("");
    setError("");

    if (!customerName.trim()) {
      setError("Enter the customer name.");
      return;
    }

    if (!medicineId || !batchId || !selectedBatch) {
      setError("Select a medicine and starting batch.");
      return;
    }

    const requestedQuantity = Number(quantity);

    if (
      !Number.isInteger(requestedQuantity) ||
      requestedQuantity < 1
    ) {
      setError("Enter a valid whole-number quantity.");
      return;
    }

    if (requestedQuantity > totalAvailableStock) {
      setError(
        `Only ${totalAvailableStock} units are available.`
      );
      return;
    }

    setLoading(true);

    try {
      let currentOrderId = orderId;

      // Create order only once.
      if (!currentOrderId) {
        const orderResponse = await api.post(
          "/inventory/order/",
          {
            customer_name: customerName.trim(),
            phone_no: customerPhone.trim(),
          }
        );

        currentOrderId = orderResponse.data.id;

        if (!currentOrderId) {
          throw new Error(
            "Order API did not return an order ID."
          );
        }

        setOrderId(currentOrderId);
      }

      // Add medicine to the existing draft order.
      const allocationResponse = await api.post(
        `/inventory/order/${currentOrderId}/add_medicine/`,
        {
          medicine: Number(medicineId),
          starting_batch: Number(batchId),
          quantity: requestedQuantity,
        }
      );

      const allocated =
        allocationResponse.data.allocated_items || [];

      setAllocatedItems((previous) => [
        ...previous,
        ...allocated,
      ]);

      // Exact total from what the server allocated: each batch has its own MRP.
      setSaleTotal(
        (previous) =>
          previous +
          allocated.reduce(
            (sum, item) =>
              sum +
              Number(item.quantity) *
                Number(item.price_at_sale ?? price),
            0
          )
      );

      await refreshBatches(medicineId);

      setMessage("Medicine added to draft sale.");

      setMedicineId("");
      setBatchId("");
      setQuantity("");
    } catch (err) {
      console.error(err.response?.data || err);

      const data = err.response?.data;

      setError(
        typeof data === "string"
          ? data
          : data
            ? JSON.stringify(data)
            : err.message || "Could not add medicine."
      );
    } finally {
      setLoading(false);
    }
  };

  // Cancel draft and restore stock.
  const handleCancelSale = async () => {
    if (!orderId) {
      setError("Add a medicine before cancelling the sale.");
      return;
    }

    if (
      !window.confirm(
        "Cancel this sale? All allocated stock will be restored."
      )
    ) {
      return;
    }

    setLoading(true);
    setMessage("");
    setError("");

    try {
      await api.post(
        `/inventory/order/${orderId}/cancel_order/`
      );

      setMessage("Sale cancelled. Stock restored successfully.");

      // Clear draft UI after successful cancellation.
      setOrderId(null);
      setAllocatedItems([]);
      setSaleTotal(0);

      setCustomerName("");
      setCustomerPhone("");
      setMedicineId("");
      setBatchId("");
      setQuantity("");

      await refreshBatches(medicineId);
    } catch (err) {
      console.error(err.response?.data || err);

      setError(
        err.response?.data
          ? JSON.stringify(err.response.data)
          : "Could not cancel sale."
      );
    } finally {
      setLoading(false);
    }
  };

  // Complete draft sale.
  const handleCompleteSale = async () => {
    if (!orderId || allocatedItems.length === 0) {
      setError("Add at least one medicine before completing.");
      return;
    }

    if (
      !window.confirm(
        "Complete this sale? The order cannot be edited afterward."
      )
    ) {
      return;
    }

    setLoading(true);
    setMessage("");
    setError("");

    try {
      await api.patch(
        `/inventory/order/${orderId}/`,
        {
          status: "COMPLETED",
        }
      );

      setMessage("Sale completed successfully.");

      setOrderId(null);
      setAllocatedItems([]);
      setSaleTotal(0);

      setCustomerName("");
      setCustomerPhone("");
      setMedicineId("");
      setBatchId("");
      setQuantity("");
    } catch (err) {
      console.error(err.response?.data || err);

      setError(
        err.response?.data
          ? JSON.stringify(err.response.data)
          : "Could not complete sale."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F1] p-5 sm:p-8">
      <div className="mx-auto max-w-5xl">
        <p className="text-sm font-bold tracking-wider text-[#6B1F32]">
          SALES MANAGEMENT
        </p>

        <h1 className="mt-1 text-3xl font-bold text-[#173D2D]">
          New Sale
        </h1>

        <p className="mt-2 text-sm text-slate-600">
          Select medicine and starting batch. Eligible later
          batches can supply the remaining quantity.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-7 space-y-7 rounded-2xl border border-[#E0EBE7] bg-white p-6 shadow-sm sm:p-8"
        >
          {/* Customer details */}
          <section>
            <h2 className="text-lg font-bold text-[#173D2D]">
              Customer details
            </h2>

            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Customer name
                </label>

                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  required
                  disabled={Boolean(orderId)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 disabled:bg-slate-100"
                  placeholder="Enter customer name"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Customer phone
                </label>

                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  disabled={Boolean(orderId)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 disabled:bg-slate-100"
                  placeholder="Enter phone number"
                />
              </div>
            </div>
          </section>

          {/* Medicine selection */}
          <section className="border-t border-slate-100 pt-6">
            <h2 className="text-lg font-bold text-[#173D2D]">
              Sale item
            </h2>

            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Medicine name
                </label>

                <select
                  value={medicineId}
                  onChange={handleMedicineChange}
                  required
                  disabled={
                    loadingMedicines ||
                    medicines.length === 0 ||
                    loading
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3"
                >
                  <option value="">
                    {loadingMedicines
                      ? "Loading medicines..."
                      : medicines.length
                        ? "Select a medicine"
                        : "No medicines found"}
                  </option>

                  {medicines.map((medicine) => (
                    <option
                      key={medicine.id}
                      value={medicine.id}
                    >
                      {medicine.medicine_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Starting batch
                </label>

                <select
                  value={batchId}
                  onChange={handleBatchChange}
                  required
                  disabled={
                    !medicineId ||
                    loadingBatches ||
                    batches.length === 0 ||
                    loading
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3"
                >
                  <option value="">
                    {!medicineId
                      ? "Select medicine first"
                      : loadingBatches
                        ? "Loading batches..."
                        : batches.length
                          ? "Select a batch"
                          : "No valid batches available"}
                  </option>

                  {batches.map((batch) => (
                    <option
                      key={batch.id}
                      value={batch.id}
                    >
                      {batch.batch_no} — Stock:{" "}
                      {batch.current_quantity}
                      {" — Exp: "}
                      {batch.expiry_date}
                      {" — ₹"}
                      {batch.mrp}
                    </option>
                  ))}
                </select>

                <p className="mt-2 text-xs text-slate-500">
                  Batches are ordered by expiry date (FEFO).
                </p>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Quantity
                </label>

                <input
                  type="number"
                  min="1"
                  max={totalAvailableStock || undefined}
                  step="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                  disabled={!selectedBatch || loading}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3"
                  placeholder="Enter quantity"
                />

                {selectedBatch && (
                  <p className="mt-2 text-xs text-slate-500">
                    Selected batch:{" "}
                    {selectedBatch.current_quantity} units.
                    {" "}Total available from this batch onward:{" "}
                    {totalAvailableStock} units.
                  </p>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Estimated total
                </label>

                <div className="rounded-xl border border-[#DCEBDD] bg-[#E7F5E9] px-4 py-3">
                  <p className="text-xl font-bold text-[#287451]">
                    {quantity !== "" && Number(quantity) > 0
                      ? `₹${estimatedTotal.toFixed(2)}`
                      : "—"}
                  </p>

                  <p className="mt-1 text-xs text-slate-600">
                    Estimate based on the starting batch price.
                    Actual total may differ if other batches
                    have different prices.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Allocated items */}
          {allocatedItems.length > 0 && (
            <section className="rounded-xl border border-green-200 p-4">
              <h2 className="mb-3 text-lg font-bold text-[#173D2D]">
                Added medicines
              </h2>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="p-2">Batch</th>
                      <th className="p-2">Expiry</th>
                      <th className="p-2">Quantity</th>
                    </tr>
                  </thead>

                  <tbody>
                    {allocatedItems.map((item, index) => (
                      <tr
                        key={item.id ?? index}
                        className="border-b last:border-0"
                      >
                        <td className="p-2">
                          {item.batch_no ??
                            item.batch_number ??
                            item.batch?.batch_no ??
                            `Batch ${item.batch}`}
                        </td>

                        <td className="p-2">
                          {item.expiry_date ??
                            item.batch?.expiry_date ??
                            "—"}
                        </td>

                        <td className="p-2">
                          {item.quantity}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex justify-between border-t pt-4">
                <span className="font-semibold">
                  Estimated sale total
                </span>

                <span className="font-bold text-[#287451]">
                  ₹{saleTotal.toFixed(2)}
                </span>
              </div>
            </section>
          )}

          {message && (
            <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">
              {message}
            </p>
          )}

          {error && (
            <p className="break-words rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          {/* Add medicine */}
          <button
            type="submit"
            disabled={
              loading ||
              loadingMedicines ||
              loadingBatches
            }
            className="rounded-xl bg-[#287451] px-6 py-3 font-semibold text-white hover:bg-[#173D2D] disabled:opacity-60"
          >
            {loading ? "Processing..." : "Add Medicine"}
          </button>

          {/* Sale actions */}
          {orderId && (
            <div className="flex flex-col gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={handleCancelSale}
                disabled={loading}
                className="rounded-xl border border-red-300 px-6 py-3 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
              >
                Cancel Sale
              </button>

              <button
                type="button"
                onClick={handleCompleteSale}
                disabled={
                  loading || allocatedItems.length === 0
                }
                className="rounded-xl bg-[#173D2D] px-6 py-3 font-semibold text-white hover:bg-[#287451] disabled:opacity-60"
              >
                {loading ? "Processing..." : "Complete Sale"}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

export default NewSale;
