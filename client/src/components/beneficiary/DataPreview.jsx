import { Info, RotateCcw } from "lucide-react";
import { useBeneficiaryData } from "../../context/BeneficiaryDataContext";

export default function DataPreview() {
  const { isDemo, setDemo, resetDemo } = useBeneficiaryData();
  if (!import.meta.env.DEV) return null;
  return (
    <aside className={`w2-data-preview ${isDemo ? "w2-data-preview--active" : ""}`} aria-label="Profile and voucher data source">
      <Info aria-hidden="true" />
      <div>
        <p className="w2-data-preview-title">{isDemo ? "Demo preview" : "Try the profile and voucher demo"}</p>
        <p>{isDemo ? "Profile changes stay in this tab. All vouchers shown here are sample data." : "Explore profile creation, editing, and voucher states with sample data."}</p>
      </div>
      <div className="w2-data-preview-actions">
        {isDemo && <button type="button" className="w2-button w2-button--secondary" onClick={resetDemo}><RotateCcw aria-hidden="true" /> Reset demo</button>}
        <button type="button" className="w2-button w2-button--secondary" onClick={() => setDemo(!isDemo)}>{isDemo ? "Use connected data" : "Try demo data"}</button>
      </div>
    </aside>
  );
}
