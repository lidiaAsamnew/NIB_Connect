export function settlementPage(value) {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export function isClearedSettlement(record) {
  return record?.status === "VERIFIED_AND_CLEARED";
}
