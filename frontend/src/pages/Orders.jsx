
import { useEffect, useState } from "react";
import api from "../services/api";

function Orders() {
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [page, setPage] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [nextPage, setNextPage] = useState(null);
  const [previousPage, setPreviousPage] = useState(null);

  const loadOrders = async (pageNumber = 1) => {
    try {
      setLoading(true);
      setError("");

      const response = await api.get(
        `/inventory/order/?page=${pageNumber}`
      );

      const data = response.data;

      const orderList = Array.isArray(data)
        ? data
        : Array.isArray(data.results)
          ? data.results
          : [];

      setOrders(orderList);
      setTotalOrders(data.count ?? orderList.length);
      setNextPage(data.next);
      setPreviousPage(data.previous);
      setPage(pageNumber);

      console.log("Orders loaded:", orderList);
      console.log("Total orders:", data.count);
    } catch (err) {
      console.error("Orders API error:", err);

      setError(
        err.response?.status === 403
          ? "You do not have permission to view orders."
          : err.response?.status === 401
            ? "Authentication failed. Please login again."
            : "Could not load orders. Check the order API endpoint."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders(1);
  }, []);

  const filteredOrders = orders.filter((order) => {
    const text = [
      order.id,
      order.customer_name,
      order.phone_no,
      order.status,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return text.includes(search.toLowerCase());
  });

  const formatDate = (value) => {
    if (!value) return "—";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString();
  };

  const formatAmount = (value) => {
    const amount = Number(value);

    return Number.isFinite(amount)
      ? `₹${amount.toFixed(2)}`
      : "—";
  };

  return (
    <div className="min-h-screen bg-[#F3F7F6] p-5 sm:p-8">
      <div className="mx-auto max-w-7xl">

        {/* Header */}
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#246B62]">
              SALES MANAGEMENT
            </p>

            <h1 className="mt-1 text-3xl font-bold text-slate-800">
              Orders
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Review customer sales and order records.
            </p>
          </div>

          <button
            onClick={() => loadOrders(page)}
            disabled={loading}
            className="rounded-xl border border-[#D7E7E2] bg-white px-4 py-2.5 text-sm font-semibold text-[#246B62] hover:bg-[#EAF4F1] disabled:opacity-50"
          >
            {loading ? "Loading..." : "Refresh"}
          </button>
        </div>

        {/* Statistics */}
        <div className="mb-6 grid gap-4 sm:grid-cols-2">

          <div className="rounded-2xl border border-[#E0EBE7] bg-white p-5">
            <p className="text-sm text-slate-500">
              Total orders
            </p>

            <p className="mt-2 text-3xl font-bold text-slate-800">
              {totalOrders}
            </p>
          </div>

          <div className="rounded-2xl border border-[#E0EBE7] bg-white p-5">
            <p className="text-sm text-slate-500">
              Orders shown
            </p>

            <p className="mt-2 text-3xl font-bold text-[#246B62]">
              {filteredOrders.length}
            </p>
          </div>

        </div>

        {/* Order history */}
        <div className="rounded-2xl border border-[#E0EBE7] bg-white p-5 sm:p-6">

          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">

            <h2 className="text-lg font-bold text-slate-800">
              Order history
            </h2>

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order or customer..."
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-[#246B62] sm:max-w-xs"
            />

          </div>

          {/* Loading */}
          {loading ? (
            <p className="py-10 text-center text-slate-500">
              Loading orders...
            </p>

          ) : error ? (

            /* Error */
            <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
              {error}

              <button
                onClick={() => loadOrders(page)}
                className="ml-3 font-semibold underline"
              >
                Try again
              </button>
            </div>

          ) : (

            /* Table */
            <div className="overflow-x-auto">

              <table className="w-full min-w-[650px] text-left text-sm">

                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">

                    <th className="px-4 py-3 font-medium">
                      Order ID
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Customer
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Phone
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Date
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Total
                    </th>

                    <th className="px-4 py-3 font-medium">
                      Status
                    </th>

                  </tr>
                </thead>

                <tbody>

                  {filteredOrders.map((order) => (

                    <tr
                      key={order.id}
                      className="border-b border-slate-50 hover:bg-[#F8FBFA]"
                    >

                      <td className="px-4 py-4 font-semibold text-slate-800">
                        #{order.id}
                      </td>

                      <td className="px-4 py-4 text-slate-700">
                        {order.customer_name || "—"}
                      </td>

                      <td className="px-4 py-4 text-slate-600">
                        {order.phone_no || "—"}
                      </td>

                      <td className="px-4 py-4 text-slate-600">
                        {formatDate(order.timestamp)}
                      </td>

                      <td className="px-4 py-4 font-medium text-slate-800">
                        {formatAmount(order.total_amount)}
                      </td>

                      <td className="px-4 py-4">

                        <span className="rounded-full bg-[#EAF4F1] px-3 py-1 text-xs font-semibold text-[#246B62]">
                          {order.status || "Recorded"}
                        </span>

                      </td>

                    </tr>

                  ))}

                  {filteredOrders.length === 0 && (

                    <tr>
                      <td
                        colSpan="6"
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        No orders found.
                      </td>
                    </tr>

                  )}

                </tbody>

              </table>

            </div>

          )}

          {/* Pagination */}
          {!loading && !error && (

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">

              <p className="text-sm text-slate-500">
                Page {page}
                {" "}·{" "}
                {totalOrders} total orders
              </p>

              <div className="flex gap-3">

                <button
                  onClick={() => loadOrders(page - 1)}
                  disabled={!previousPage || loading}
                  className="rounded-xl border border-[#D7E7E2] bg-white px-4 py-2 text-sm font-semibold text-[#246B62] hover:bg-[#EAF4F1] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                <button
                  onClick={() => loadOrders(page + 1)}
                  disabled={!nextPage || loading}
                  className="rounded-xl border border-[#D7E7E2] bg-white px-4 py-2 text-sm font-semibold text-[#246B62] hover:bg-[#EAF4F1] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>

              </div>

            </div>

          )}

        </div>

      </div>
    </div>
  );
}

export default Orders;
