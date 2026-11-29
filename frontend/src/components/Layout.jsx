import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  CalendarDays,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Pill,
  PackagePlus,
  ShoppingCart,
  Tags,
  Boxes,
  Truck,
} from "lucide-react";

const sections = [
  {
    heading: "Overview",
    items: [{ label: "Dashboard", path: "/dashboard", icon: LayoutDashboard }],
  },
  {
    heading: "Inventory",
    items: [
      { label: "Categories", path: "/categories", icon: Tags },
      { label: "Medicines", path: "/medicines", icon: Pill },
      { label: "Batches", path: "/batches", icon: Boxes },
    ],
  },
  {
    heading: "Sales",
    items: [
      { label: "New Sale", path: "/sales/new", icon: ShoppingCart },
      { label: "Orders", path: "/orders", icon: ClipboardList },
    ],
  },
  {
    heading: "Management",
    adminOnly: true,
    items: [
      { label: "Suppliers", path: "/suppliers", icon: Truck },
      { label: "Purchases", path: "/purchases", icon: PackagePlus },
    ],
  },
];

const allItems = sections.flatMap((section) => section.items);

export default function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const role = (localStorage.getItem("role") || "UNKNOWN").toUpperCase();
  // Suppliers and Purchases are admin-only (the server enforces this too).
  const visibleSections = sections.filter(
    (section) => !section.adminOnly || role === "ADMIN"
  );

  const currentPage =
    allItems.find((item) => location.pathname.startsWith(item.path))?.label ||
    "Workspace";

  const logout = () => {
    localStorage.removeItem("access");
    localStorage.removeItem("refresh");
    localStorage.removeItem("role");
    navigate("/", { replace: true });
  };

  const today = new Date().toLocaleDateString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="min-h-screen bg-[#F4F6F1] text-[#173D2D] md:flex">
      {/* Sidebar */}
      <aside className="flex w-full shrink-0 flex-col bg-gradient-to-b from-[#173D2D] to-[#0E2A1E] text-white md:sticky md:top-0 md:h-screen md:w-64">
        <div className="px-6 py-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#3FB27F] to-[#287451] shadow-lg shadow-black/20">
              <Pill size={22} strokeWidth={2.2} />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-wide">MediStock</h1>
              <p className="text-xs text-green-100/60">Pharmacy management</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-4 pb-5">
          {visibleSections.map((section) => (
            <div key={section.heading}>
              <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-widest text-green-100/40">
                {section.heading}
              </p>

              <div className="space-y-1">
                {section.items.map(({ label, path, icon: Icon }) => (
                  <NavLink
                    key={path}
                    to={path}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition duration-200 ${
                        isActive
                          ? "bg-white/12 text-white shadow-inner"
                          : "text-green-50/70 hover:bg-white/8 hover:text-white"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span className="absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-[#D6A84F]" />
                        )}
                        <Icon
                          size={18}
                          className={isActive ? "text-[#7FE0AE]" : "text-green-100/60 group-hover:text-green-100"}
                        />
                        {label}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* User card */}
        <div className="m-4 rounded-2xl bg-white/8 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#D6A84F] font-bold text-[#173D2D]">
              {role === "UNKNOWN" ? "M" : role.charAt(0)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {role === "UNKNOWN" ? "Pharmacy Staff" : role === "ADMIN" ? "Administrator" : "Seller"}
              </p>
              <p className="text-xs text-green-100/60">Signed in</p>
            </div>
          </div>

          <button
            type="button"
            onClick={logout}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm font-medium text-green-50/80 transition hover:border-red-400 hover:bg-red-500/90 hover:text-white"
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex min-h-[72px] items-center justify-between gap-4 border-b border-[#E3E8DD] bg-white/85 px-5 backdrop-blur-md sm:px-8 lg:px-10">
          <div>
            <p className="text-xs font-medium text-slate-500">
              MediStock <span className="mx-1 text-[#D6A84F]">/</span>
              <span className="text-[#287451]">{currentPage}</span>
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-[#173D2D]">{currentPage}</h2>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-[#E3E8DD] bg-white px-4 py-2 text-sm font-medium text-slate-600 shadow-sm">
            <CalendarDays size={16} className="text-[#287451]" />
            <span className="hidden sm:inline">{today}</span>
          </div>
        </header>

        <main className="min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
