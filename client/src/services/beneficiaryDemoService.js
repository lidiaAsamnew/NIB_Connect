import { validateStartupProfile, VOUCHER_STATUSES } from "../utils/beneficiary.js";

// Local frontend view models only. These are not backend response fixtures.
const memory = new Map();
const DAY = 24 * 60 * 60 * 1000;

function browserStorage() {
  try { return globalThis.sessionStorage; } catch { return undefined; }
}

function wait(milliseconds, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Preview cancelled", "AbortError"));
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException("Preview cancelled", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, milliseconds);
    signal?.addEventListener("abort", abort, { once: true });
  });
}

export function createDemoBeneficiaryService(ownerId, { storage = browserStorage(), delay = 180, now = Date.now } = {}) {
  if (!ownerId) throw new Error("A signed-in owner is required for the demo.");
  const key = `nib_beneficiary_demo_v1:${encodeURIComponent(ownerId)}`;

  const seed = () => {
    const timestamp = now();
    const allocationDate = new Date(timestamp - 7 * DAY).toISOString();
    return {
      profile: null,
      vouchers: [
        { id: "DEMO-VCH-001", amount: "50000.00", status: VOUCHER_STATUSES.ALLOCATED, allocationDate, expiryDate: new Date(timestamp + 30 * DAY).toISOString() },
        { id: "DEMO-VCH-002", amount: "25000.00", status: VOUCHER_STATUSES.COMMITTED, allocationDate, expiryDate: null },
        { id: "DEMO-VCH-003", amount: "12000.50", status: VOUCHER_STATUSES.SETTLED, allocationDate, expiryDate: null },
        { id: "DEMO-VCH-004", amount: "8000.00", status: VOUCHER_STATUSES.ALLOCATED, allocationDate, expiryDate: new Date(timestamp - DAY).toISOString() },
      ],
    };
  };

  const write = (data) => {
    const serialized = JSON.stringify(data);
    memory.set(key, serialized);
    try { storage?.setItem(key, serialized); } catch { /* Preview still works when browser storage is blocked. */ }
  };

  const read = () => {
    let serialized = memory.get(key);
    if (!serialized) {
      try { serialized = storage?.getItem(key); } catch { /* Use the in-memory preview. */ }
    }
    if (!serialized) {
      const data = seed();
      write(data);
      return data;
    }
    const data = JSON.parse(serialized);
    if (!Array.isArray(data.vouchers) || (data.profile !== null && typeof data.profile !== "object")) {
      throw new Error("Reset the demo to restore its sample data.");
    }
    return data;
  };

  const save = async (values, create, { signal } = {}) => {
    await wait(delay, signal);
    const data = read();
    if (create === Boolean(data.profile)) throw new Error("Reload the demo profile before saving.");
    if (Object.keys(validateStartupProfile(values)).length) throw new Error("Complete all three required profile fields.");
    data.profile = {
      id: data.profile?.id ?? `demo-profile-${encodeURIComponent(ownerId)}`,
      businessName: values.businessName.trim(),
      sector: values.sector.trim(),
      region: values.region.trim(),
      description: data.profile?.description ?? "",
    };
    write(data);
    return structuredClone(data.profile);
  };

  return {
    getStartupProfile: async ({ signal } = {}) => { await wait(delay, signal); return structuredClone(read().profile); },
    createStartupProfile: (values, options) => save(values, true, options),
    updateStartupProfile: (values, options) => save(values, false, options),
    getMyVouchers: async ({ signal } = {}) => { await wait(delay, signal); return structuredClone(read().vouchers); },
    reset: () => write(seed()),
  };
}
