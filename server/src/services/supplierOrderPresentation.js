const { supplierOrderQuery } = require("../validation/supplierOrderQuery");

// Query options for the shared Order model. The caller supplies the collection
// of orders available to the current supplier when integrating this helper.
function orderListOptions(input) {
  const { page, limit, search, status } = supplierOrderQuery.parse(input);
  const where = {};
  if (status) where.status = status;
  if (search) where.OR = [
    { id: { contains: search } },
    { waybillCode: { contains: search } },
    { startup: { businessName: { contains: search } } },
  ];
  return {
    page, limit, where, skip: (page - 1) * limit, take: limit,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    include: {
      startup: { select: { businessName: true, region: true } },
      supplier: { select: { companyName: true, tinNumber: true } },
      items: { include: { product: { select: { name: true } } } },
    },
  };
}

function amount(value) { return value == null ? null : String(value); }
function presentOrder(order) {
  return {
    id: order.id, status: order.status, waybillCode: order.waybillCode,
    createdAt: order.createdAt, dispatchedAt: order.dispatchedAt, arrivedAt: order.arrivedAt,
    grossAmount: amount(order.grossAmount), discountApplied: amount(order.discountApplied), netAmountToPay: amount(order.netAmountToPay),
    startup: order.startup ? { businessName: order.startup.businessName, region: order.startup.region } : null,
    supplier: order.supplier ? { companyName: order.supplier.companyName, tinNumber: order.supplier.tinNumber } : null,
    items: (order.items || []).map(item => ({
      id: item.id, name: item.product?.name, quantity: item.quantity, unitPrice: amount(item.unitPrice), lineTotal: amount(item.lineTotal),
    })),
  };
}

function presentOrderPage(orders, total, page, limit) {
  return { data: orders.map(presentOrder), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

module.exports = { orderListOptions, presentOrder, presentOrderPage };
