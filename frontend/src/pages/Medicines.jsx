
import { useEffect, useState } from "react";
import api from "../services/api";

const emptyForm = {
  medicine_name: "",
  generic_name: "",
  description: "",
  category: "",
};

export default function Medicines() {
  const [medicines, setMedicines] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadData() {
    setLoading(true);
    setError("");

    try {
      const [medicineRes, categoryRes] = await Promise.all([
        api.get("/inventory/medicine/"),
        api.get("/inventory/category/"),
      ]);

      setMedicines(
        Array.isArray(medicineRes.data)
          ? medicineRes.data
          : medicineRes.data.results || []
      );

      setCategories(
        Array.isArray(categoryRes.data)
          ? categoryRes.data
          : categoryRes.data.results || []
      );
    } catch (err) {
      setError("Could not load medicines. Check the API and login.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      await api.post("/inventory/medicine/", {
        ...form,
        category: Number(form.category),
      });

      setForm(emptyForm);
      setShowForm(false);
      setMessage("Medicine added successfully.");
      await loadData();
    } catch (err) {
      const data = err.response?.data;
      setError(
        typeof data === "object"
          ? Object.entries(data)
              .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : value}`)
              .join(" | ")
          : "Could not add medicine. Check your permissions and required fields."
      );
    } finally {
      setSaving(false);
    }
  }

  const filteredMedicines = medicines.filter((medicine) =>
    `${medicine.medicine_name || ""} ${medicine.generic_name || ""}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#F3F7F6]">
      <header className="flex flex-col gap-4 border-b border-slate-200 bg-white px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div>
          <p className="text-sm text-slate-500">MediStock / Inventory</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-800 sm:text-3xl">
            Medicines
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Manage your medicine catalogue in one place.
          </p>
        </div>

        <button
          onClick={() => {
            setShowForm(!showForm);
            setError("");
            setMessage("");
          }}
          className="rounded-xl bg-[#246B62] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1B554E]"
        >
          {showForm ? "Close Form" : "+ Add Medicine"}
        </button>
      </header>

      <main className="space-y-6 p-5 sm:p-8">
        {message && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            {message}
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {error}
          </div>
        )}

        {showForm && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-slate-800">
              Add New Medicine
            </h2>

            <form onSubmit={handleSubmit} className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                Medicine Name *
                <input
                  required
                  value={form.medicine_name}
                  onChange={(e) => setForm({ ...form, medicine_name: e.target.value })}
                  placeholder="e.g. Paracetamol"
                  className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#438B7C] focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <label className="text-sm font-medium text-slate-700">
                Generic Name
                <input
                  value={form.generic_name}
                  onChange={(e) => setForm({ ...form, generic_name: e.target.value })}
                  placeholder="e.g. Acetaminophen"
                  className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#438B7C] focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <label className="text-sm font-medium text-slate-700">
                Category *
                <select
                  required
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-[#438B7C] focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="">Select category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.category_name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-sm font-medium text-slate-700">
                Description
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Brief description"
                  className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#438B7C] focus:ring-2 focus:ring-emerald-100"
                />
              </label>

              <div className="flex gap-3 sm:col-span-2">
                <button
                  disabled={saving}
                  className="rounded-xl bg-[#246B62] px-5 py-3 text-sm font-semibold text-white hover:bg-[#1B554E] disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Medicine"}
                </button>

                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Medicines</p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {loading ? "—" : medicines.length}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:col-span-2">
            <label className="text-sm font-medium text-slate-700">
              Search catalogue
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by medicine or generic name..."
                className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-[#438B7C] focus:ring-2 focus:ring-emerald-100"
              />
            </label>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-5">
            <h2 className="font-bold text-slate-800">Medicine Catalogue</h2>
            <p className="mt-1 text-sm text-slate-500">
              {filteredMedicines.length} medicine(s) found
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#EAF4F1] text-slate-600">
                <tr>
                  <th className="px-6 py-4 font-semibold">Medicine</th>
                  <th className="px-6 py-4 font-semibold">Generic Name</th>
                  <th className="px-6 py-4 font-semibold">Category</th>
                  <th className="px-6 py-4 font-semibold">Description</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan="4" className="px-6 py-10 text-center text-slate-500">
                      Loading medicines...
                    </td>
                  </tr>
                ) : filteredMedicines.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="px-6 py-10 text-center text-slate-500">
                      No medicines found.
                    </td>
                  </tr>
                ) : (
                  filteredMedicines.map((medicine) => (
                    <tr key={medicine.id} className="transition hover:bg-[#F7FAF9]">
                      <td className="px-6 py-4 font-semibold text-slate-800">
                        {medicine.medicine_name}
                      </td>
                      <td className="px-6 py-4 text-slate-600">
                        {medicine.generic_name || "—"}
                      </td>
                      <td className="px-6 py-4">
                        <span className="rounded-full bg-[#EAF4F1] px-3 py-1 text-xs font-medium text-[#246B62]">
                          {medicine.category_name ||
                            medicine.category?.category_name ||
                            categories.find((c) => c.id === medicine.category)?.category_name ||
                            "—"}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-slate-600">
                        {medicine.description || "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
