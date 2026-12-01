
import { useState } from "react";
import { Eye, EyeOff, Lock, Pill, ShieldCheck, TimerReset, User, Layers } from "lucide-react";
import { useNavigate } from "react-router-dom";
import api from "../services/api";

function getRoleFromToken(token) {
  try {
    const payload = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))
    );

    const roles = [
      payload.role,
      payload.groups,
      payload.group_names,
      payload.user_role,
    ]
      .flat()
      .filter(Boolean)
      .map((value) => String(value).toUpperCase());

    if (roles.some((role) => role.includes("ADMIN") || role === "SUPERUSER")) {
      return "ADMIN";
    }
    if (roles.some((role) => role.includes("SELLER"))) {
      return "SELLER";
    }
  } catch (error) {
    console.error("Could not read role claim:", error);
  }

  return "UNKNOWN";
}

// Optional "Try the demo" button. It only appears when both variables are set in the
// hosting dashboard. They end up in the public JavaScript, so they must belong to a
// demo account whose password is meant to be shared.
const demoUsername = import.meta.env.VITE_DEMO_USERNAME;
const demoPassword = import.meta.env.VITE_DEMO_PASSWORD;
const hasDemo = Boolean(demoUsername && demoPassword);

export default function Login() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const signIn = async (user, pass) => {
    setError("");
    setLoading(true);

    try {
      const response = await api.post("/api/token/", { username: user, password: pass });

      localStorage.setItem("access", response.data.access);
      localStorage.setItem("refresh", response.data.refresh);
      localStorage.setItem("role", getRoleFromToken(response.data.access));

      navigate("/dashboard", { replace: true });
    } catch (err) {
      console.error("Login failed:", err);
      setError(
        err.response?.status === 401
          ? "Invalid username or password."
          : "Unable to connect to the server. If it has been idle it can take up to a minute to wake up, so please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = (event) => {
    event.preventDefault();
    signIn(username, password);
  };

  const features = [
    { icon: TimerReset, title: "Expiry-first selling", text: "Stock is sold earliest-expiry first, automatically." },
    { icon: Layers, title: "Batch-level tracking", text: "Every strip tracked by batch, MRP and expiry date." },
    { icon: ShieldCheck, title: "Role-based access", text: "Separate permissions for admins and sellers." },
  ];

  const inputClass =
    "w-full rounded-xl border border-slate-200 bg-slate-50/60 py-3 pl-11 pr-4 outline-none transition focus:border-[#287451] focus:bg-white focus:ring-4 focus:ring-[#DCEFE3]";

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-2">
      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-[#173D2D] via-[#1D5039] to-[#0E2A1E] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#3FB27F]/20 blur-3xl" />
        <div className="absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-[#D6A84F]/15 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#3FB27F] to-[#287451] shadow-lg">
            <Pill size={24} />
          </div>
          <span className="text-xl font-bold tracking-wide">MediStock</span>
        </div>

        <div className="relative">
          <h2 className="max-w-md text-4xl font-bold leading-tight">
            Run your pharmacy with <span className="text-[#D6A84F]">zero guesswork.</span>
          </h2>
          <p className="mt-4 max-w-md text-green-50/70">
            Inventory, batches, billing and expiry alerts in one place.
          </p>

          <ul className="mt-10 space-y-5">
            {features.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10">
                  <Icon size={20} className="text-[#7FE0AE]" />
                </span>
                <span>
                  <span className="block font-semibold">{title}</span>
                  <span className="text-sm text-green-50/60">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-green-100/40">Pharmacy Management System</p>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center bg-[#F4F6F1] p-6 sm:p-10">
        <div className="w-full max-w-md rounded-3xl border border-[#E3E8DD] bg-white p-8 shadow-xl shadow-[#173D2D]/5 sm:p-10">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#3FB27F] to-[#287451] text-white lg:hidden">
            <Pill size={24} />
          </div>

          <h1 className="mt-5 text-2xl font-bold text-[#173D2D] lg:mt-0">Welcome back</h1>
          <p className="mt-1.5 text-sm text-slate-500">Sign in to continue to MediStock.</p>

          <form onSubmit={handleLogin} className="mt-8 space-y-5">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Username</label>
              <div className="relative">
                <User size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Password</label>
              <div className="relative">
                <Lock size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className={`${inputClass} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:text-slate-600"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-700">
                {error}
              </p>
            )}

            <button
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#287451] to-[#1D5A3F] py-3 font-semibold text-white shadow-lg shadow-[#287451]/25 transition hover:brightness-110 disabled:opacity-60"
            >
              {loading && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              )}
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          {hasDemo && (
            <div className="mt-6 border-t border-slate-100 pt-6">
              <button
                type="button"
                disabled={loading}
                onClick={() => signIn(demoUsername, demoPassword)}
                className="w-full rounded-xl border border-[#287451] py-3 font-semibold text-[#287451] transition hover:bg-[#F0F8F0] disabled:opacity-60"
              >
                Try the demo (seller account)
              </button>
              <p className="mt-2 text-center text-xs text-slate-500">
                No sign-up needed. If the server has been idle, the first load can take up to a minute.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
