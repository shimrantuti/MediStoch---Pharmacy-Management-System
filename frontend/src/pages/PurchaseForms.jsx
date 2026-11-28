import { useEffect, useState } from "react";
import { X } from "lucide-react";
import api from "../services/api";

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-[#246B62] focus:ring-4 focus:ring-[#E4F1EC]";

// The API is paginated, so follow "next" until every row is loaded.
async function fetchAll(path) {
  const rows = [];
  let url = path;

  for (let i = 0; i < 50 && url; i++) {
    const { data } = await api.get(url);
    if (Array.isArray(data)) return data;
    rows.push(...(data.results || []));
    url = data.next ? data.next.replace(/^https?:\/\/[^/]+/, "") : null;
  }

  return rows;
}

function errorText(err, fallback) {
  const data = err.response?.data;
  if (!data) return fallback;
  if (typeof data === "string") return data;
  if (data.error) return data.error;
  return Object.entries(data)
    .map(([field, msg]) => `${field.replace(/_/g, " ")}: ${[].concat(msg).join(" ")}`)
    .join(" · ");
}

const todayLocal = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);

function Modal({ title, subtitle, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
      <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-800">{title}</h2>
            {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  );
}

function Actions({ onClose, busy, label }) {
  return (
    <div className="mt-6 flex justify-end gap-3">
      <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
        Cancel
      </button>
      <button disabled={busy} className="rounded-xl bg-[#246B62] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#173D2D] disabled:opacity-60">
        {busy ? "Saving..." : label}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1) Place a purchase order with a supplier
// ---------------------------------------------------------------------------
export function NewPurchaseModal({ onClose, onDone }) {
  const [suppliers, setSuppliers] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [form, setForm] = useState({ supplier: "", medicine_name: "", quantity_ordered: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([fetchAll("/inventory/supplier/"), fetchAll("/inventory/medicine/")])
      .then(([s, m]) => {
        setSuppliers(s);
        setMedicines(m);
      })
      .catch(() => setError("Could not load suppliers and medicines."));
  }, []);

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");

    try {
      await api.post("/inventory/purchaseOrder/", {
        supplier: Number(form.supplier),
        medicine_name: form.medicine_name,
        quantity_ordered: Number(form.quantity_ordered),
      });
      onDone();
    } catch (err) {
      setError(errorText(err, "Could not create the purchase order."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="New purchase order" subtitle="Order stock from a supplier. You'll enter the delivery details when it arrives." onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Supplier">
          <select required name="supplier" value={form.supplier} onChange={change} className={inputClass}>
            <option value="">Select a supplier</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.sup_name}</option>
            ))}
          </select>
        </Field>
        <Field label="Medicine">
          <select required name="medicine_name" value={form.medicine_name} onChange={change} className={inputClass}>
            <option value="">Select a medicine</option>
            {medicines.map((m) => (
              <option key={m.id} value={m.medicine_name}>{m.medicine_name}</option>
            ))}
          </select>
        </Field>
        <Field label="Quantity ordered">
          <input required type="number" min="1" name="quantity_ordered" value={form.quantity_ordered} onChange={change} className={inputClass} />
        </Field>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <Actions onClose={onClose} busy={busy} label="Create order" />
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 2) Stock arrived: record the invoice and the batch
// ---------------------------------------------------------------------------
export function ReceiveStockModal({ purchase, onClose, onDone }) {
  const [form, setForm] = useState({
    invoice_no: "",
    received_date: todayLocal(),
    total_amount: "",
    batch_no: "",
    manufacture_date: "",
    expiry_date: "",
    quantity: purchase.quantity_ordered ?? "",
    purchase_price: "",
    mrp: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");

    try {
      await api.post(`/inventory/purchaseOrder/${purchase.id}/receive/`, {
        ...form,
        quantity: Number(form.quantity),
      });
      onDone();
    } catch (err) {
      setError(errorText(err, "Could not receive this stock."));
    } finally {
      setBusy(false);
    }
  };

  const input = (name, type = "text", extra = {}) => (
    <input required type={type} name={name} value={form[name]} onChange={change} className={inputClass} {...extra} />
  );

  return (
    <Modal
      title={`Receive stock: order #${purchase.id}`}
      subtitle={`${purchase.medicine_name || "Medicine"} from ${purchase.supplier_name || "supplier"}. This adds a new batch to your inventory.`}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Invoice number">{input("invoice_no")}</Field>
          <Field label="Received date">{input("received_date", "date")}</Field>
          <Field label="Invoice total (₹)">{input("total_amount", "number", { min: "0", step: "0.01" })}</Field>
          <Field label="Quantity received">{input("quantity", "number", { min: "1" })}</Field>
          <Field label="Batch number">{input("batch_no")}</Field>
          <span />
          <Field label="Manufacture date">{input("manufacture_date", "date")}</Field>
          <Field label="Expiry date">{input("expiry_date", "date")}</Field>
          <Field label="Purchase price per unit (₹)">{input("purchase_price", "number", { min: "0", step: "0.01" })}</Field>
          <Field label="MRP per unit (₹)">{input("mrp", "number", { min: "0", step: "0.01" })}</Field>
        </div>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <Actions onClose={onClose} busy={busy} label="Receive stock" />
      </form>
    </Modal>
  );
}
