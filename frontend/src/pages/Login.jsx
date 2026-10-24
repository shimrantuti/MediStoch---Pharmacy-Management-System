
import { useState } from "react";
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

export default function Login() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await api.post("/api/token/", { username, password });

      localStorage.setItem("access", response.data.access);
      localStorage.setItem("refresh", response.data.refresh);
      localStorage.setItem("role", getRoleFromToken(response.data.access));

      navigate("/dashboard", { replace: true });
    } catch (err) {
      console.error("Login failed:", err);
      setError(
        err.response?.status === 401
          ? "Invalid username or password."
          : "Unable to connect to the server. Check that Django is running."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F3F7F6] p-5">
      <div className="w-full max-w-md rounded-3xl border border-[#D7E8E2] bg-white p-8 shadow-sm sm:p-10">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#246B62] text-3xl font-bold text-white">
          +
        </div>
        <h1 className="mt-5 text-center text-2xl font-bold text-[#194D46]">
          MediStock
        </h1>
        <p className="mt-2 text-center text-sm text-slate-500">
          Pharmacy Management System
        </p>

        <form onSubmit={handleLogin} className="mt-8 space-y-5">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Username
            </label>
            <input
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#246B62] focus:ring-2 focus:ring-[#DCEFE8]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#246B62] focus:ring-2 focus:ring-[#DCEFE8]"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
              {error}
            </p>
          )}

          <button
            disabled={loading}
            className="w-full rounded-xl bg-[#246B62] py-3 font-semibold text-white transition hover:bg-[#194D46] disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
