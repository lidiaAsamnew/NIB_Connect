import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Outlet } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { createDemoBeneficiaryService } from "../services/beneficiaryDemoService.js";
import { createStartupProfile, getStartupProfile, updateStartupProfile } from "../services/startupProfileService.js";
import { getMyVouchers } from "../services/voucherService.js";

const Context = createContext(null);
const connectedService = { createStartupProfile, getStartupProfile, updateStartupProfile, getMyVouchers };

function OwnerDataProvider({ ownerId }) {
  const modeStorageKey = `nib_beneficiary_preview:${encodeURIComponent(ownerId)}`;
  const [isDemo, setIsDemo] = useState(() => {
    if (!import.meta.env.DEV) return false;
    try { return sessionStorage.getItem(modeStorageKey) === "demo"; } catch { return false; }
  });
  const [revision, setRevision] = useState(0);
  const demoService = useMemo(() => createDemoBeneficiaryService(ownerId), [ownerId]);
  const setDemo = useCallback((enabled) => {
    if (!import.meta.env.DEV) return;
    try {
      if (enabled) sessionStorage.setItem(modeStorageKey, "demo");
      else sessionStorage.removeItem(modeStorageKey);
    } catch { /* The selected mode can remain in memory for this visit. */ }
    setIsDemo(enabled);
  }, [modeStorageKey]);
  const resetDemo = useCallback(() => {
    demoService.reset();
    setRevision((previous) => previous + 1);
  }, [demoService]);
  const value = useMemo(() => ({
    service: isDemo ? demoService : connectedService,
    isDemo,
    modeKey: isDemo ? `demo-${revision}` : "connected",
    setDemo,
    resetDemo,
  }), [demoService, isDemo, revision, setDemo, resetDemo]);

  return <Context.Provider value={value}><Outlet /></Context.Provider>;
}

export default function BeneficiaryDataProvider() {
  const { user } = useAuth();
  return <OwnerDataProvider key={user.id} ownerId={user.id} />;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useBeneficiaryData() {
  const value = useContext(Context);
  if (!value) throw new Error("Beneficiary pages must use their existing protected route.");
  return value;
}
