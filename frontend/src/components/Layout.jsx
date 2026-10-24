
import { NavLink, Outlet, useNavigate } from "react-router-dom";

const sections = [
  {
    heading: "Overview",
    items: [{ label: "Dashboard", path: "/dashboard", icon: "▦" }],
  },
  {
    heading: "Inventory",
    items: [
      { label: "Categories", path: "/categories", icon: "▤" },
      { label: "Medicines", path: "/medicines", icon: "✚" },
      { label: "Batches", path: "/batches", icon: "▣" },
    ],
  },
  {
    heading: "Sales",
    items: [
      { label: "New Sale", path: "/sales/new", icon: "+" },
      { label: "Orders", path: "/orders", icon: "☷" },
    ],
  },
  {
    heading: "Management",
    items: [
      { label: "Suppliers", path: "/suppliers", icon: "♧" },
      { label: "Purchases", path: "/purchases", icon: "⇩" },
    ],
  },
];

export default function Layout() {
  const navigate = useNavigate();
  const role = (localStorage.getItem("role") || "UNKNOWN").toUpperCase();

  const logout = () => {
    localStorage.removeItem("access");
    localStorage.removeItem("refresh");
    localStorage.removeItem("role");
    navigate("/", { replace: true });
  };

  const today = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="min-h-screen bg-[#FAF8F1] text-[#173D2D] md:flex">
      {/* Sidebar */}
      <aside className="flex w-full shrink-0 flex-col bg-[#173D2D] text-white md:sticky md:top-0 md:h-screen md:w-64">
        <div className="border-b border-white/10 px-6 py-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E7F5E9] text-2xl font-bold text-[#173D2D]">
              +
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-wide">MediStock</h1>
              <p className="text-xs text-green-100/70">
                Pharmacy management
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
          {sections.map((section) => (
            <div key={section.heading}>
              <p className="mb-2 px-3 text-xs font-bold uppercase tracking-wider text-green-100/60">
                {section.heading}
              </p>

              <div className="space-y-1">
                {section.items.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition duration-200 ${
                        isActive
                          ? "bg-[#287451] text-white shadow-md"
                          : "text-green-50/80 hover:bg-white/10 hover:text-white"
                      }`
                    }
                  >
                    <span className="w-5 text-center text-base">
                      {item.icon}
                    </span>
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-5">
          <p className="text-sm font-semibold">
            {role === "UNKNOWN"
              ? "Pharmacy Workspace"
              : `${role} Workspace`}
          </p>

          <button
            type="button"
            onClick={logout}
            className="mt-3 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-left text-sm font-medium text-green-50/80 transition hover:border-red-500 hover:bg-red-600 hover:text-white"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="min-w-0 flex-1">
        {/* Premium top bar */}
        <header className="sticky top-0 z-20 flex min-h-[76px] items-center justify-between gap-4 border-b border-[#E5E7DD] bg-white/95 px-5 backdrop-blur-md sm:px-8 lg:px-10">
          <div>
            <p className="text-xs font-medium text-slate-500">
              MediStock <span className="mx-1 text-[#D6A84F]">/</span>
              <span className="text-[#287451]">Workspace</span>
            </p>
            <p className="mt-1 text-sm font-semibold text-[#173D2D]">
              Pharmacy management
            </p>
          </div>

          <div className="flex items-center gap-3 sm:gap-5">
            <div className="hidden text-right sm:block">
              <p className="text-xs text-slate-500">Today</p>
              <p className="text-sm font-semibold text-[#173D2D]">
                {today}
              </p>
            </div>

            <div
              title="MediStock workspace"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[#DCE8DC] bg-[#E7F5E9] font-bold text-[#287451]"
            >
              {role === "UNKNOWN" ? "M" : role.charAt(0)}
            </div>
          </div>
        </header>

        <main className="min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
