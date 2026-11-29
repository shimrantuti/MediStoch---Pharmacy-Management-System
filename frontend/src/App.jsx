
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Categories from "./pages/Categories";
import Medicines from "./pages/Medicines";
import Batches from "./pages/Batches";
import NewSale from "./pages/NewSale";
import Orders from "./pages/Orders";
import Suppliers from "./pages/Suppliers";
import Purchases from "./pages/Purchases";
import Layout from "./components/Layout";

function ProtectedLayout() {
  const access = localStorage.getItem("access");

  if (!access) {
    return <Navigate to="/" replace />;
  }

  return <Layout />;
}

function AdminOnly({ children }) {
  const role = (localStorage.getItem("role") || "").toUpperCase();

  return role === "ADMIN" ? children : <Navigate to="/dashboard" replace />;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Login />} />

        {/* All protected pages use the shared sidebar layout */}
        <Route element={<ProtectedLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/categories" element={<Categories />} />
          <Route path="/medicines" element={<Medicines />} />
          <Route path="/batches" element={<Batches />} />
          <Route path="/sales/new" element={<NewSale />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/suppliers" element={<AdminOnly><Suppliers /></AdminOnly>} />
          <Route path="/purchases" element={<AdminOnly><Purchases /></AdminOnly>} />
        </Route>

        <Route
          path="*"
          element={<Navigate to="/dashboard" replace />}
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
