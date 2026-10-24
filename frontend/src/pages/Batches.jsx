
import { useEffect, useState } from "react";
import api from "../services/api";

function BatchInventory() {
  const [batches, setBatches] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [medicines, setMedicines] = useState([]);
 
  useEffect(() => {
  async function loadBatches() {
    try {
      const response = await api.get("/inventory/batch/");
      const data = response.data;

      setBatches(
        Array.isArray(data) ? data : data.results || []
      );
    } catch (err) {
      console.error(err);
      setError("Could not load batches.");
    } finally {
      setLoading(false);
    }
  }

  loadBatches();
}, []);
  useEffect(() => {
    async function loadMedicines() {
      try {
        const response = await api.get("/inventory/medicine/");
        const data = response.data;

        setMedicines(
          Array.isArray(data) ? data : data.results || []
        );
      } catch (error) {
        console.error(error);
      }
    }

    loadMedicines();
  }, []);

  // Group batches by medicine
  const groupedBatches = batches.reduce((groups, batch) => {
    const medicineId =
      batch.medicine?.id ??
      batch.medicine_id ??
      batch.medicine;
    const medicineName =
    batch.medicine_name ??
    batch.medicine?.medicine_name ??
    medicines.find(
      (medicine) =>
        String(medicine.id) === String(medicineId)
      )?.medicine_name ??
      "Unknown Medicine";

    if (!groups[medicineId]) {
      groups[medicineId] = {
        name: medicineName,
        batches: [],
      };
    }

    groups[medicineId].batches.push(batch);

    return groups;
  }, {});

  // Search medicine or batch
  const filteredGroups = Object.entries(groupedBatches)
    .map(([id, group]) => ({
      id,
      ...group,
      batches: group.batches.filter((batch) => {
        const batchName = String(
          batch.batch_no ?? batch.batch_number ?? ""
        ).toLowerCase();

        return (
          group.name.toLowerCase().includes(search.toLowerCase()) ||
          batchName.includes(search.toLowerCase())
        );
      }),
    }))
    .filter((group) => group.batches.length > 0);

  const getStatus = (batch) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const expiry = new Date(
      `${batch.expiry_date}T00:00:00`
    );

    if (expiry < today) {
      return {
        label: "Expired",
        className: "bg-red-50 text-red-600",
      };
    }

    if (batch.inventory_status === "DISPOSED") {
      return {
        label: "Disposed",
        className: "bg-slate-100 text-slate-600",
      };
    }

    if (Number(batch.current_quantity) <= 0) {
      return {
        label: "Out of stock",
        className: "bg-orange-50 text-orange-600",
      };
    }

    return {
      label: "Available",
      className: "bg-emerald-50 text-emerald-700",
    };
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500">
        Loading batches...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F8F6] p-5 sm:p-8">
      <div className="mx-auto max-w-7xl">

        <h1 className="text-3xl font-bold text-[#173D2D]">
          Batch Inventory
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          View medicines and their batches.
        </p>

        {/* Search */}
        <div className="mt-6">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search medicine or batch..."
            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none focus:border-[#287451] sm:max-w-md"
          />
        </div>

        {error && (
          <p className="mt-4 rounded-xl bg-red-50 p-3 text-red-600">
            {error}
          </p>
        )}

        {/* Medicine groups */}
        <div className="mt-6 space-y-6">

          {filteredGroups.map((group) => (
            <section
              key={group.id}
              className="overflow-hidden rounded-2xl border border-[#E0EBE7] bg-white shadow-sm"
            >
              {/* Medicine name appears once */}
              <div className="border-b border-[#E0EBE7] bg-[#E7F5E9] px-6 py-4">
                <h2 className="text-xl font-bold text-[#173D2D]">
                  {group.name}
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  {group.batches.length} batches
                </p>
              </div>

              {/* Batch table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">

                  <thead className="bg-white text-slate-500">
                    <tr>
                      <th className="px-6 py-4">Batch number</th>
                      <th className="px-6 py-4">Expiry date</th>
                      <th className="px-6 py-4">Quantity</th>
                      <th className="px-6 py-4">Status</th>
                    </tr>
                  </thead>

                  <tbody>
                    {group.batches.map((batch) => {
                      const status = getStatus(batch);

                      return (
                        <tr
                          key={batch.id}
                          className="border-t border-slate-100 hover:bg-slate-50"
                        >
                          <td className="px-6 py-4 font-medium text-slate-800">
                            {batch.batch_no ??
                              batch.batch_number ??
                              `Batch #${batch.id}`}
                          </td>

                          <td className="px-6 py-4 text-slate-600">
                            {batch.expiry_date}
                          </td>

                          <td className="px-6 py-4 font-semibold text-slate-800">
                            {batch.current_quantity}
                          </td>

                          <td className="px-6 py-4">
                            <span
                              className={`rounded-full px-3 py-1 text-xs font-semibold ${status.className}`}
                            >
                              {status.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>

                </table>
              </div>
            </section>
          ))}

          {filteredGroups.length === 0 && (
            <div className="rounded-xl bg-white p-8 text-center text-slate-500">
              No medicines or batches found.
            </div>
          )}

        </div>
      </div>
    </div>
  );
}

export default BatchInventory;
