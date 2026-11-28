import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  ArrowRight,
  Boxes,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  Clock3,
  PackagePlus,
  PackageX,
  Pill,
  RefreshCw,
  ShoppingCart,
  Tags,
  Truck,
} from "lucide-react";
import api from "../services/api";

const daysUntil = (dateString) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${dateString}T00:00:00`) - today) / 86400000);
};

const formatDate = (dateString) =>
  new Date(`${dateString}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const TONES = {
  red: { bar: "bg-red-500", soft: "bg-red-50 text-red-600", chip: "bg-red-100 text-red-700" },
  orange: { bar: "bg-orange-500", soft: "bg-orange-50 text-orange-600", chip: "bg-orange-100 text-orange-700" },
  slate: { bar: "bg-slate-500", soft: "bg-slate-100 text-slate-600", chip: "bg-slate-200 text-slate-700" },
};

function AlertPanel({ title, subtitle, icon: Icon, tone, count, loading, rows, emptyText }) {
  const colors = TONES[tone];

  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-[#E3E8DD] bg-white shadow-sm">
      <div className={`h-1 ${colors.bar}`} />

      <div className="flex items-start justify-between gap-3 p-5 pb-3">
        <div className="flex items-center gap-3">
          <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${colors.soft}`}>
            <Icon size={21} />
          </span>
          <div>
            <h3 className="font-bold text-[#173D2D]">{title}</h3>
            <p className="text-xs text-slate-500">{subtitle}</p>
          </div>
        </div>

        <span className="text-3xl font-bold tracking-tight text-[#173D2D]">
          {loading ? <span className="inline-block h-8 w-8 animate-pulse rounded bg-slate-200" /> : count}
        </span>
      </div>

      <div className="flex-1 px-5 pb-2">
        {loading ? (
          <div className="space-y-3 py-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <div className="flex items-center gap-2 py-6 text-sm text-emerald-700">
            <CircleCheck size={18} />
            {emptyText}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((row) => (
              <li key={row.key} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800">{row.primary}</p>
                  <p className="truncate text-xs text-slate-500">{row.secondary}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${colors.chip}`}>
                  {row.badge}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <NavLink
        to="/batches"
        className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm font-semibold text-[#287451] transition hover:bg-[#F0F8F0]"
      >
        View all
        <ArrowRight size={16} />
      </NavLink>
    </section>
  );
}

function Dashboard() {
  const [data, setData] = useState({ out: null, soon: null, expired: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const role = (localStorage.getItem("role") || "UNKNOWN").toUpperCase();

  const quickActions = [
    { label: "New Sale", hint: "Bill a customer", path: "/sales/new", icon: ShoppingCart, primary: true },
    { label: "Orders", hint: "Sales history", path: "/orders", icon: ClipboardList },
    { label: "Medicines", hint: "Browse and add", path: "/medicines", icon: Pill },
    { label: "Batches", hint: "Stock and expiry", path: "/batches", icon: Boxes },
    { label: "Categories", hint: "Organise medicines", path: "/categories", icon: Tags },
    ...(role === "ADMIN"
      ? [
          { label: "Suppliers", hint: "Who you buy from", path: "/suppliers", icon: Truck },
          { label: "Purchases", hint: "Stock coming in", path: "/purchases", icon: PackagePlus },
        ]
      : []),
  ];

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const [out, soon, expired] = await Promise.all([
          api.get("/inventory/batch/out_of_stock/"),
          api.get("/inventory/batch/expiring_soon/"),
          api.get("/inventory/batch/expired/"),
        ]);

        if (active) setData({ out: out.data, soon: soon.data, expired: expired.data });
      } catch (err) {
        console.error("Failed to load dashboard data:", err);
        if (active) setError("Dashboard data could not be loaded. Check your connection and login.");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const top = (payload) => (payload?.results || []).slice(0, 5);

  const outRows = top(data.out).map((m) => ({
    key: m.medicine_id,
    primary: m.medicine_name,
    secondary: "No sellable stock available",
    badge: "0 left",
  }));

  const soonRows = top(data.soon).map((b) => {
    const days = daysUntil(b.expiry_date);
    return {
      key: b.id,
      primary: b.medicine_name || `Batch ${b.batch_no}`,
      secondary: `Batch ${b.batch_no} · ${b.current_quantity} in stock · ${formatDate(b.expiry_date)}`,
      badge: days <= 0 ? "Today" : `${days} day${days === 1 ? "" : "s"}`,
    };
  });

  const expiredRows = top(data.expired).map((b) => ({
    key: b.id,
    primary: b.medicine_name || `Batch ${b.batch_no}`,
    secondary: `Batch ${b.batch_no} · expired ${formatDate(b.expiry_date)}`,
    badge: `${b.current_quantity} units`,
  }));

  return (
    <div className="space-y-7 px-5 pb-10 pt-6 sm:px-8 lg:px-10">
      {/* Welcome banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#173D2D] via-[#1D5039] to-[#287451] p-7 text-white shadow-lg sm:p-9">
        <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10" />
        <div className="absolute -bottom-24 right-24 h-48 w-48 rounded-full bg-[#D6A84F]/20" />

        <div className="relative max-w-2xl">
          <p className="text-sm font-medium text-green-100/80">{greeting()} 👋</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            {role === "ADMIN" ? "Here is your pharmacy today" : "Ready to serve customers"}
          </h1>
          <p className="mt-3 max-w-xl text-green-50/75">
            Keep an eye on stock that needs attention, then jump straight into billing.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <NavLink
              to="/sales/new"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-[#173D2D] shadow transition hover:bg-green-50"
            >
              <ShoppingCart size={17} />
              Start a new sale
            </NavLink>
            <NavLink
              to="/batches"
              className="inline-flex items-center gap-2 rounded-xl border border-white/30 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              Check stock
              <ArrowRight size={16} />
            </NavLink>
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <CircleAlert size={19} className="mt-0.5 shrink-0" />
          <div className="flex-1">{error}</div>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="inline-flex shrink-0 items-center gap-1 font-semibold hover:underline"
          >
            <RefreshCw size={14} />
            Retry
          </button>
        </div>
      )}

      {/* Attention panels */}
      <section>
        <div className="mb-4">
          <h2 className="text-xl font-bold text-[#173D2D]">Needs your attention</h2>
          <p className="text-sm text-slate-500">The five most urgent items in each group.</p>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <AlertPanel
            title="Out of stock"
            subtitle="Medicines you can't sell right now"
            icon={PackageX}
            tone="red"
            count={data.out?.count ?? 0}
            loading={loading}
            rows={outRows}
            emptyText="Every medicine is in stock."
          />
          <AlertPanel
            title="Expiring soon"
            subtitle="Within the next 30 days"
            icon={Clock3}
            tone="orange"
            count={data.soon?.count ?? 0}
            loading={loading}
            rows={soonRows}
            emptyText="Nothing is about to expire."
          />
          <AlertPanel
            title="Expired batches"
            subtitle="Still on the shelf, remove them"
            icon={CircleAlert}
            tone="slate"
            count={data.expired?.count ?? 0}
            loading={loading}
            rows={expiredRows}
            emptyText="No expired stock on the shelf."
          />
        </div>
      </section>

      {/* Quick actions */}
      <section>
        <h2 className="mb-4 text-xl font-bold text-[#173D2D]">Quick actions</h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {quickActions.map(({ label, hint, path, icon: Icon, primary }) => (
            <NavLink
              key={path}
              to={path}
              className={`group flex items-center gap-4 rounded-2xl border p-4 transition duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                primary
                  ? "border-[#287451] bg-[#287451] text-white"
                  : "border-[#E3E8DD] bg-white text-[#173D2D]"
              }`}
            >
              <span
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  primary ? "bg-white/15" : "bg-[#E7F5E9] text-[#287451]"
                }`}
              >
                <Icon size={20} />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold">{label}</span>
                <span className={`block text-xs ${primary ? "text-green-100/80" : "text-slate-500"}`}>{hint}</span>
              </span>
              <ArrowRight
                size={17}
                className={`ml-auto shrink-0 transition group-hover:translate-x-0.5 ${primary ? "text-white" : "text-slate-400"}`}
              />
            </NavLink>
          ))}
        </div>
      </section>
    </div>
  );
}

export default Dashboard;
