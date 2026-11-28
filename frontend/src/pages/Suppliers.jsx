
import { useEffect, useState } from "react";
import api from "../services/api";

function Suppliers() {
  const [suppliers, setSuppliers] = useState([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [form, setForm] = useState({
    sup_name: "",
    contact_person: "",
    phone_no: "",
    email: "",
    address: "",
  });

  const loadSuppliers = async () => {
    try {
      setLoading(true);
      setError("");
      const response = await api.get("/inventory/supplier/");
      const data = response.data;
      setSuppliers(Array.isArray(data) ? data : data.results || []);
    } catch (err) {
      console.error(err);
      setError("Could not load suppliers. Check your API endpoint and permissions.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSuppliers();
  }, []);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    try {
      await api.post("/inventory/supplier/", form);
      setSuccess("Supplier added successfully.");
      setForm({
        sup_name: "",
        contact_person: "",
        phone_no: "",
        email: "",
        address: "",
      });
      setShowForm(false);
      await loadSuppliers();
    } catch (err) {
      console.error(err.response?.data || err);
      setError(
        err.response?.data
          ? JSON.stringify(err.response.data)
          : "Could not add supplier."
      );
    }
  };

  const filteredSuppliers = suppliers.filter((supplier) =>
    [
      supplier.sup_name,
      supplier.contact_person,
      supplier.phone_no,
      supplier.email,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#F3F7F6] p-5 sm:p-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#246B62]">
              SUPPLIER MANAGEMENT
            </p>
            <h1 className="mt-1 text-3xl font-bold text-slate-800">
              Suppliers
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Manage your medicine suppliers and contact details.
            </p>
          </div>

          <button
            onClick={() => setShowForm(!showForm)}
            className="rounded-xl bg-[#246B62] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1B554E]"
          >
            {showForm ? "Cancel" : "+ Add Supplier"}
          </button>
        </div>

        {success && (
          <div className="mb-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">
            {success}
          </div>
        )}

        {error && (
          <div className="mb-5 break-words rounded-xl bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {showForm && (
          <form
            onSubmit={handleSubmit}
            className="mb-6 rounded-2xl border border-[#E0EBE7] bg-white p-6"
          >
            <h2 className="mb-5 text-lg font-bold text-slate-800">
              Add new supplier
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              {[
                ["sup_name", "Supplier name", "text"],
                ["contact_person", "Contact person", "text"],
                ["phone_no", "Phone", "tel"],
                ["email", "Email", "email"],
              ].map(([name, label, type]) => (
                <div key={name}>
                  <label className="mb-2 block text-sm font-medium text-slate-700">
                    {label}
                  </label>
                  <input
                    name={name}
                    type={type}
                    value={form[name]}
                    onChange={handleChange}
                    required={["sup_name", "contact_person", "phone_no", "address"].includes(name)}
                    className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#246B62]"
                  />
                </div>
              ))}

              <div className="sm:col-span-2">
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Address
                </label>
                <textarea
                  name="address"
                  rows="3"
                  value={form.address}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#246B62]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="mt-5 rounded-xl bg-[#246B62] px-5 py-3 font-semibold text-white hover:bg-[#1B554E]"
            >
              Save Supplier
            </button>
          </form>
        )}

        <div className="rounded-2xl border border-[#E0EBE7] bg-white p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-800">
              Supplier directory
            </h2>

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search suppliers..."
              className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-[#246B62] sm:max-w-xs"
            />
          </div>

          {loading ? (
            <p className="py-10 text-center text-slate-500">
              Loading suppliers...
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="px-4 py-3 font-medium">Supplier</th>
                    <th className="px-4 py-3 font-medium">Contact person</th>
                    <th className="px-4 py-3 font-medium">Phone</th>
                    <th className="px-4 py-3 font-medium">Email</th>
                    <th className="px-4 py-3 font-medium">Address</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredSuppliers.map((supplier) => (
                    <tr
                      key={supplier.id}
                      className="border-b border-slate-50 hover:bg-[#F8FBFA]"
                    >
                      <td className="px-4 py-4 font-semibold text-slate-800">
                        {supplier.sup_name || "—"}
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        {supplier.contact_person || "—"}
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        {supplier.phone_no || "—"}
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        {supplier.email || "—"}
                      </td>
                      <td className="px-4 py-4 text-slate-600">
                        {supplier.address || "—"}
                      </td>
                    </tr>
                  ))}

                  {!filteredSuppliers.length && (
                    <tr>
                      <td
                        colSpan="5"
                        className="px-4 py-10 text-center text-slate-500"
                      >
                        No suppliers found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default Suppliers;