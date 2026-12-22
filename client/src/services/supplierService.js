import api from "./api";

const root = "/supplier";
const unwrap = response => response.data?.data ?? response.data;

export async function getSupplierProfile({ signal } = {}) {
  try { return unwrap(await api.get(`${root}/profile`, { signal })); }
  catch (error) { if (error.response?.status === 404) return null; throw error; }
}

export async function saveSupplierProfile(values, exists) {
  const { companyName, tinNumber, discountRate, bankAccountNumber, address, contactPerson } = values;
  return unwrap(await api[exists ? "patch" : "post"](`${root}/profile`, { companyName, tinNumber, discountRate, bankAccountNumber, address, contactPerson }));
}

export async function getSupplierProducts(params, { signal } = {}) {
  const response = await api.get(`${root}/products`, { params, signal });
  return { data: unwrap(response), meta: response.data.meta };
}

export async function saveSupplierProduct(values, id) {
  const { name, description, unitPrice, stockQuantity, isActive } = values;
  return unwrap(await api[id ? "patch" : "post"](`${root}/products${id ? `/${encodeURIComponent(id)}` : ""}`, { name, description, unitPrice, stockQuantity, isActive }));
}
