
import { useEffect, useState } from "react";
import api from "../services/api";
import { NewPurchaseModal, ReceiveStockModal } from "./PurchaseForms";

function Purchases() {
  const [purchases, setPurchases] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [processingId, setProcessingId] = useState(null);
  const [message, setMessage] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [receiving, setReceiving] = useState(null);

  const loadPurchases = async () => {
    try {
      setLoading(true);
      setError("");

      const response = await api.get(
        "/inventory/purchaseOrder/"
      );

      const data = response.data;

      setPurchases(
        Array.isArray(data) ? data : data.results || []
      );
    } catch (err) {
      console.error(err.response?.data || err);

      setError(
        "Could not load purchases. Verify the purchase-order endpoint and your permissions."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPurchases();
  }, []);

  const filteredPurchases = purchases.filter((purchase) =>
    [
      purchase.id,
      purchase.supplier_name,
      purchase.supplier?.supplier_name,
      purchase.status,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const formatDate = (value) => {
    if (!value) return "—";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString();
  };

  const getStatusStyle = (status) => {
    switch (status) {
      case "COMPLETED":
        return "bg-emerald-50 text-emerald-700";

      case "CANCELLED":
        return "bg-red-50 text-red-600";

      case "PENDING":
        return "bg-orange-50 text-orange-600";

      default:
        return "bg-[#EAF4F1] text-[#246B62]";
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F7F6] p-5 sm:p-8">
      <div className="mx-auto max-w-7xl">

        {/* Header */}
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#246B62]">
              PROCUREMENT MANAGEMENT
            </p>

            <h1 className="mt-1 text-3xl font-bold text-slate-800">
              Purchases
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Track purchase orders and supplier deliveries.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="rounded-xl bg-[#246B62] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#173D2D]"
          >
            + New Purchase Order
          </button>
          <button
            type="button"
            onClick={loadPurchases}
            disabled={loading}
            className="rounded-xl border border-[#D7E7E2] bg-white px-4 py-2.5 text-sm font-semibold text-[#246B62] hover:bg-[#EAF4F1] disabled:opacity-60"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
          </div>
        </div>

        {/* Summary */}
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#E0EBE7] bg-white p-5">
            <p className="text-sm text-slate-500">
              Total purchase orders loaded
            </p>

            <p className="mt-2 text-3xl font-bold text-slate-800">
              {purchases.length}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E0EBE7] bg-white p-5">
            <p className="text-sm text-slate-500">
              Orders shown
            </p>

            <p className="mt-2 text-3xl font-bold text-[#246B62]">
              {filteredPurchases.length}
            </p>
          </div>
        </div>

        {/* Messages */}
        {message && (
          <div className="mb-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">
            {message}
          </div>
        )}

        {error && (
          <div className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Purchase history */}
        <div className="rounded-2xl border border-[#E0EBE7] bg-white p-5 sm:p-6">

          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-800">
              Purchase order history
            </h2>

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order or supplier..."
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-[#246B62] sm:max-w-xs"
            />
          </div>

          {loading ? (
            <p className="py-10 text-center text-slate-500">
              Loading purchase orders...
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">

                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="px-4 py-3 font-medium">
                      Order ID
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Supplier
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Order date
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Expected delivery
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Status
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Action
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {filteredPurchases.map((purchase) => {
                    const status = String(
                      purchase.status || "PENDING"
                    ).toUpperCase();

                    const isPending =
                      status === "PENDING" ||
                      status === "DRAFT";

                    const isProcessing =
                      processingId === purchase.id;

                    return (
                      <tr
                        key={purchase.id}
                        className="border-b border-slate-50 hover:bg-[#F8FBFA]"
                      >
                        <td className="px-4 py-4 font-semibold text-slate-800">
                          #{purchase.id}
                        </td>

                        <td className="px-4 py-4 text-slate-700">
                          {purchase.supplier_name ||
                            purchase.supplier?.supplier_name ||
                            purchase.supplier ||
                            "—"}
                        </td>

                        <td className="px-4 py-4 text-slate-600">
                          {formatDate(
                            purchase.order_date ||
                              purchase.created_at
                          )}
                        </td>

                        <td className="px-4 py-4 text-slate-600">
                          {formatDate(
                            purchase.expected_delivery_date
                          )}
                        </td>

                        <td className="px-4 py-4">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${getStatusStyle(status)}`}
                          >
                            {status}
                          </span>
                        </td>

                        <td className="px-4 py-4">
                          {isPending ? (
                            <button
                              type="button"
                              onClick={() => setReceiving(purchase)}
                              disabled={
                                loading ||
                                processingId !== null
                              }
                              className="rounded-lg bg-[#246B62] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173D2D] disabled:opacity-60"
                            >
                              {isProcessing
                                ? "Saving..."
                                : "Receive Stock"}
                            </button>
                          ) : status === "COMPLETED" ? (
                            <span className="text-xs font-medium text-emerald-700">
                              Completed
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {filteredPurchases.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        No purchase orders found.
                      </td>
                    </tr>
                  )}
                </tbody>

              </table>
            </div>
          )}
        </div>
      </div>

      {showNew && (
        <NewPurchaseModal
          onClose={() => setShowNew(false)}
          onDone={() => {
            setShowNew(false);
            setMessage("Purchase order created.");
            loadPurchases();
          }}
        />
      )}

      {receiving && (
        <ReceiveStockModal
          purchase={receiving}
          onClose={() => setReceiving(null)}
          onDone={() => {
            setMessage(`Stock received for order #${receiving.id}. The new batch is now in Batches.`);
            setReceiving(null);
            loadPurchases();
          }}
        />
      )}
    </div>
  );
}

export default Purchases;
