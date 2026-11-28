
import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../services/api";

export default function Categories() {
  const [categories, setCategories] = useState([]);
  const [categoryName, setCategoryName] = useState("");
  const [description, setDescription] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchCategories = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await api.get("/inventory/category/");
      const data = response.data;
      const items = Array.isArray(data) ? data : data.results;

      if (!Array.isArray(items)) {
        throw new Error("Unexpected category response format.");
      }

      setCategories(items);
    } catch (err) {
      console.error("Failed to load categories:", err);
      setError(
        err.response?.data?.detail ||
          "Unable to load categories. Check your backend and API endpoint."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const filteredCategories = useMemo(() => {
    const query = search.trim().toLowerCase();

    return categories.filter((category) =>
      (category.category_name || "").toLowerCase().includes(query)
    );
  }, [categories, search]);

  async function handleAddCategory(event) {
    event.preventDefault();

    const name = categoryName.trim();

    if (!name) {
      setError("Please enter a category name.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await api.post("/inventory/category/", {
        category_name: name,
        description: description.trim(),
      });

      setCategories((previous) => [...previous, response.data]);
      setCategoryName("");
      setDescription("");
      setSuccess("Category added successfully.");
    } catch (err) {
      console.error("Failed to add category:", err);

      const data = err.response?.data;
      const message =
        data?.category_name?.[0] ||
        data?.description?.[0] ||
        data?.detail ||
        data?.non_field_errors?.[0] ||
        "Unable to add category. Check your permissions and backend.";

      setError(
        typeof message === "string" ? message : "Unable to add category."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCategory(category) {
    if (category.id == null) {
      setError("Category ID is missing.");
      return;
    }

    if (
      !window.confirm(
        `Are you sure you want to delete "${category.category_name}"?`
      )
    ) {
      return;
    }

    setDeletingId(category.id);
    setError("");
    setSuccess("");

    try {
      await api.delete(`/inventory/category/${category.id}/`);

      setCategories((previous) =>
        previous.filter((item) => item.id !== category.id)
      );

      setSuccess("Category deleted successfully.");
    } catch (err) {
      console.error("Failed to delete category:", err);

      setError(
        err.response?.data?.error ||
          err.response?.data?.detail ||
          "Unable to delete category. It may be in use or you may not have permission."
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Page Header */}
      <header className="border-b border-slate-200 bg-white px-5 py-6 sm:px-8">
        <p className="text-sm text-slate-500">
          Pharmacy Management / Inventory
        </p>

        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Categories
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          Manage and organize your medicine categories.
        </p>
      </header>

      <main className="space-y-6 p-5 sm:p-8">
        {/* Feedback Messages */}
        {error && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError("")}
              className="font-bold"
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"
          >
            {success}
          </div>
        )}

        {/* Add Category Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <h2 className="text-lg font-semibold text-slate-900">
            Add Category
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Enter a category name and optional description.
          </p>

          <form onSubmit={handleAddCategory} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="categoryName"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Category Name <span className="text-rose-500">*</span>
              </label>

              <input
                id="categoryName"
                type="text"
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                placeholder="e.g. Antibiotics"
                maxLength={100}
                required
                className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
              />
            </div>

            <div>
              <label
                htmlFor="categoryDescription"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Description <span className="text-slate-400">(Optional)</span>
              </label>

              <textarea
                id="categoryDescription"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Describe this category..."
                rows={3}
                className="w-full resize-y rounded-xl border border-slate-300 px-4 py-3 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-emerald-600 px-6 py-3 font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? "Adding..." : "+ Add Category"}
              </button>
            </div>
          </form>
        </section>

        {/* Categories Table */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                All Categories
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                {loading
                  ? "Loading categories..."
                  : `${filteredCategories.length} categories found`}
              </p>
            </div>

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search categories..."
              aria-label="Search categories"
              className="w-full rounded-xl border border-slate-300 px-4 py-2.5 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100 sm:max-w-xs"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-6 py-4 font-semibold">ID</th>
                  <th className="px-6 py-4 font-semibold">
                    Category Name
                  </th>
                  <th className="px-6 py-4 font-semibold">
                    Description
                  </th>
                  <th className="px-6 py-4 text-right font-semibold">
                    Action
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-6 py-12 text-center text-slate-500"
                    >
                      Loading categories...
                    </td>
                  </tr>
                ) : filteredCategories.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-6 py-12 text-center text-slate-500"
                    >
                      {search
                        ? "No matching categories found."
                        : "No categories yet. Add your first category above."}
                    </td>
                  </tr>
                ) : (
                  filteredCategories.map((category) => (
                    <tr
                      key={category.id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="whitespace-nowrap px-6 py-4 text-slate-500">
                        #{category.id}
                      </td>

                      <td className="px-6 py-4 font-semibold text-slate-800">
                        {category.category_name}
                      </td>

                      <td className="px-6 py-4 text-slate-600">
                        {category.description || "—"}
                      </td>

                      <td className="whitespace-nowrap px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(category)}
                          disabled={deletingId === category.id}
                          className="rounded-lg px-3 py-2 font-medium text-rose-600 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {deletingId === category.id
                            ? "Deleting..."
                            : "Delete"}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end border-t border-slate-200 px-5 py-4">
            <button
              type="button"
              onClick={fetchCategories}
              disabled={loading}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Refresh
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
