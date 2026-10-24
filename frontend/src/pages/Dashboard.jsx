
import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  AlertCircle,
  Clock3,
  PackageCheck,
  ArrowUpRight,
  Boxes,
  Leaf,
  RefreshCw,
} from "lucide-react";
import api from "../services/api";

const cardStyles = {
  outOfStock: {
    border: "border-l-red-500",
    iconBg: "bg-red-50",
    iconColor: "text-red-600",
    icon: AlertCircle,
    label: "Needs attention",
  },
  expiringSoon: {
    border: "border-l-orange-500",
    iconBg: "bg-orange-50",
    iconColor: "text-orange-600",
    icon: Clock3,
    label: "Expiry approaching",
  },
  expired: {
    border: "border-l-[#287451]",
    iconBg: "bg-[#E7F5E9]",
    iconColor: "text-[#287451]",
    icon: PackageCheck,
    label: "Requires review",
  },
};

function SummaryCard({ title, value, description, styles }) {
  const Icon = styles.icon;

  return (
    <div
      className={`group rounded-2xl border border-[#E8E8DF] border-l-4 ${styles.border} bg-white p-5 shadow-[0_3px_12px_rgba(23,61,45,0.04)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_10px_25px_rgba(23,61,45,0.08)] sm:p-6`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{title}</p>

          <p className="mt-3 text-3xl font-bold tracking-tight text-[#173D2D]">
            {value}
          </p>

          <p className="mt-2 text-sm leading-5 text-slate-500">
            {description}
          </p>
        </div>

        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${styles.iconBg} ${styles.iconColor}`}
        >
          <Icon size={23} strokeWidth={1.8} />
        </div>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-3">
        <span className={`text-xs font-semibold ${styles.iconColor}`}>
          {styles.label}
        </span>
      </div>
    </div>
  );
}

function Dashboard() {
  const [outOfStock, setOutOfStock] = useState(0);
  const [expiringSoon, setExpiringSoon] = useState(0);
  const [expiredBatches, setExpiredBatches] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const role = (localStorage.getItem("role") || "UNKNOWN").toUpperCase();

  const quickActions = [
    { label: "Manage Categories", path: "/categories", icon: Boxes },
    { label: "View Medicines", path: "/medicines", icon: PackageCheck },
    { label: "View Batches", path: "/batches", icon: PackageCheck },
    { label: "Create New Sale", path: "/sales/new", icon: ArrowUpRight },
    { label: "View Orders", path: "/orders", icon: Boxes },
    ...(role === "ADMIN"
      ? [
          { label: "Manage Suppliers", path: "/suppliers", icon: Boxes },
          { label: "Manage Purchases", path: "/purchases", icon: ArrowUpRight },
        ]
      : []),
  ];

  useEffect(() => {
    let active = true;

    async function fetchDashboardData() {
      setLoading(true);
      setError("");

      try {
        const [
          outOfStockResponse,
          expiringSoonResponse,
          expiredResponse,
        ] = await Promise.all([
          api.get("/inventory/batch/out_of_stock/"),
          api.get("/inventory/batch/expiring_soon/"),
          api.get("/inventory/batch/expired/"),
        ]);

        if (!active) return;

        setOutOfStock(outOfStockResponse.data.count ?? 0);
        setExpiringSoon(expiringSoonResponse.data.count ?? 0);
        setExpiredBatches(expiredResponse.data.count ?? 0);
      } catch (err) {
        console.error("Failed to load dashboard data:", err);

        if (active) {
          setError(
            "Dashboard data could not be loaded. Check your connection and login."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchDashboardData();

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#FAF8F1]">
      <main className="space-y-7 px-5 pb-8 pt-4 sm:px-8 sm:pb-10 sm:pt-5 lg:px-10">

        {/* Welcome Banner */}
        <section className="relative isolate overflow-hidden rounded-2xl bg-white shadow-[0_5px_24px_rgba(23,61,45,0.06)]">
          <div className="absolute inset-y-0 left-0 w-1.5 bg-[#287451]" />
          <div className="absolute -right-12 -top-16 -z-10 h-48 w-48 rounded-full bg-[#E7F5E9] sm:h-64 sm:w-64" />
          <div className="absolute right-28 top-24 -z-10 h-16 w-16 rounded-full bg-[#F5E8C8]/70" />

          <div className="relative flex flex-col justify-between gap-6 p-6 sm:flex-row sm:items-center sm:p-8 lg:p-9">
            <div className="max-w-2xl">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#D5E9D8] bg-[#F0F8F0] px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-[#287451]">
                <Leaf size={14} />
                Pharmacy overview
              </div>

              <h1 className="text-2xl font-bold tracking-tight text-[#173D2D] sm:text-3xl lg:text-4xl">
                Welcome to MediStock
              </h1>

              <p className="mt-3 max-w-xl text-sm leading-6 text-slate-500 sm:text-base">
                Monitor stock availability, upcoming expiries, and expired
                medicine batches from one place.
              </p>

              <NavLink
                to="/categories"
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#287451] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#205B40] focus:outline-none focus:ring-4 focus:ring-[#287451]/20"
              >
                Manage Categories
                <ArrowUpRight size={17} />
              </NavLink>
            </div>

            <div className="hidden shrink-0 sm:flex sm:h-32 sm:w-32 lg:h-40 lg:w-40">
              <div className="flex h-full w-full items-center justify-center rounded-full border-[10px] border-[#E7F5E9] bg-[#173D2D] shadow-lg">
                <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-white/10 text-4xl font-bold text-[#D6A84F] lg:h-24 lg:w-24 lg:text-5xl">
                  +
                </div>
              </div>
            </div>
          </div>

          <div className="h-1 w-full bg-gradient-to-r from-[#173D2D] via-[#287451] to-[#D6A84F]" />
        </section>

        {/* Error Message */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <AlertCircle size={19} className="mt-0.5 shrink-0" />
            <div className="flex-1">{error}</div>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex shrink-0 items-center gap-1 font-semibold hover:underline"
            >
              <RefreshCw size={14} />
              Retry
            </button>
          </div>
        )}

        {/* Inventory Summary */}
        <section>
          <div className="mb-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#287451]">
                Stock monitoring
              </p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-[#173D2D] sm:text-2xl">
                Inventory Summary
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Important stock information for your pharmacy.
              </p>
            </div>

            <NavLink
              to="/batches"
              className="inline-flex items-center gap-1 self-start text-sm font-semibold text-[#287451] hover:text-[#173D2D] sm:self-auto"
            >
              View all batches
              <ArrowUpRight size={16} />
            </NavLink>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <SummaryCard
              title="Out of Stock"
              value={loading ? "—" : outOfStock}
              description="Batches with no available stock"
              styles={cardStyles.outOfStock}
            />

            <SummaryCard
              title="Expiring Soon"
              value={loading ? "—" : expiringSoon}
              description="Batches approaching expiry"
              styles={cardStyles.expiringSoon}
            />

            <SummaryCard
              title="Expired Batches"
              value={loading ? "—" : expiredBatches}
              description="Batches that have expired"
              styles={cardStyles.expired}
            />
          </div>
        </section>

        {/* Quick Actions */}
        <section className="rounded-2xl border border-[#E8E8DF] bg-white p-5 shadow-[0_3px_12px_rgba(23,61,45,0.04)] sm:p-7">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#287451]">
                Shortcuts
              </p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-[#173D2D]">
                Quick Actions
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Jump directly to the sections you use most.
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {quickActions.map((item) => {
              const Icon = item.icon;

              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-[#E8E8DF] bg-[#FCFCF8] px-4 py-4 transition duration-200 hover:border-[#B8D8BE] hover:bg-[#F0F8F0] hover:shadow-sm"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F5E9] text-[#287451] transition group-hover:bg-[#287451] group-hover:text-white">
                      <Icon size={19} />
                    </span>

                    <span className="text-sm font-semibold text-slate-700 transition group-hover:text-[#173D2D]">
                      {item.label}
                    </span>
                  </span>

                  <ArrowUpRight
                    size={17}
                    className="shrink-0 text-slate-400 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#287451]"
                  />
                </NavLink>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}

export default Dashboard;
