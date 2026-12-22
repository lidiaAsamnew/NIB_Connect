import { createContext, useContext } from "react";

export const SupplierWorkspace = createContext(null);
export function useSupplierWorkspace() { return useContext(SupplierWorkspace); }
