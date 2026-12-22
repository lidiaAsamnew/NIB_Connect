import { useState } from "react";
import { AlertTriangle, Building2, Clock3, Pencil, ShieldCheck } from "lucide-react";
import { SupplierHeading, SupplierModal } from "../../components/supplier/SupplierUI";
import { useSupplierWorkspace } from "../../context/useSupplierWorkspace";

const fields = [
  ["companyName", "Company Name"], ["tinNumber", "TIN Number"], ["discountRate", "Discount Rate"],
  ["bankAccountNumber", "Bank Account Number"], ["contactPerson", "Contact Person"], ["address", "Address"],
];
const emptyProfile = Object.fromEntries(fields.map(([key]) => [key, ""]));

function ProfileEditor({ profile, onClose, onSave }) {
  const [values, setValues] = useState(profile || emptyProfile);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const next = {};
    fields.forEach(([key, label]) => { if (!["address", "contactPerson"].includes(key) && !values[key]?.toString().trim()) next[key] = `${label} is required.`; });
    if (values.discountRate !== "" && (!Number.isFinite(Number(values.discountRate)) || Number(values.discountRate) < 0 || Number(values.discountRate) > 100)) next.discountRate = "Enter a percentage between 0 and 100.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try { await onSave({ ...values, discountRate: Number(values.discountRate).toFixed(2), isVerified: profile?.isVerified || false }); }
    catch (error) { setErrors({ ...Object.fromEntries((error.response?.data?.errors || []).map(item => [item.field, item.message])), general: error.response?.data?.message || "Failed to save profile. Please try again." }); }
    finally { setSaving(false); }
  }
  return <SupplierModal title={profile ? "Edit Profile" : "Create Profile"} onClose={onClose}>
    <form onSubmit={submit} noValidate className="sp-form">
      <div className="sp-form-grid">{fields.map(([key, label]) => <label className="sp-field" key={key}>
        <span>{label}</span><input type={key === "discountRate" ? "number" : "text"} min={key === "discountRate" ? 0 : undefined} max={key === "discountRate" ? 100 : undefined} step={key === "discountRate" ? "0.01" : undefined} value={values[key] ?? ""} aria-invalid={!!errors[key]} onChange={event => setValues({ ...values, [key]: event.target.value })} />
        {errors[key] && <small className="sp-error">{errors[key]}</small>}
      </label>)}</div>
      {errors.general && <p className="sp-error" role="alert">{errors.general}</p>}
      <div className="sp-form-actions"><button type="button" className="sp-outline" onClick={onClose}>Cancel</button><button className="sp-primary" type="submit" disabled={saving}>{saving ? "Saving..." : "Save Profile"}</button></div>
    </form>
  </SupplierModal>;
}

export default function SupplierProfile() {
  const { profile, profileState, retryProfile, saveProfile, setNotice } = useSupplierWorkspace();
  const [editing, setEditing] = useState(false);
  return <div className="sp-page">
    <SupplierHeading title="Supplier Profile" description="Manage your company information and verification status." icon={Building2} />
    <div className="sp-content sp-profile-content">
      {profileState === "loading" ? <div className="sp-panel sp-skeleton" role="status">Loading supplier profile...</div> : profileState === "error" ? <div className="sp-panel sp-empty" role="alert">Failed to load supplier profile. <button className="sp-outline" onClick={retryProfile}>Retry</button></div> : <>
      <section className="sp-verification" aria-label="Verification status">
        <div className="sp-verification-icon"><ShieldCheck size={43} /></div>
        <div><h2>{profile?.isVerified ? "Verified" : "Pending verification"}</h2><p>{profile?.isVerified ? "Your supplier account is verified." : "Your supplier account is pending NIB verification."}</p></div>
        <div className="sp-verification-note"><Clock3 size={21} /><span>{profile?.isVerified ? "Verification complete" : "Awaiting NIB review"}</span></div>
      </section>
      <section className="sp-panel sp-company">
        <div className="sp-panel-title"><h2><Building2 size={23} />Company Information</h2><button className="sp-outline" onClick={() => setEditing(true)}><Pencil size={17} />{profile ? "Edit Profile" : "Create Profile"}</button></div>
        {profile ? <dl className="sp-company-details">{fields.map(([key, label]) => <div key={key}><dt>{label}:</dt><dd>{key === "discountRate" ? `${profile[key]}%` : profile[key] || "—"}</dd></div>)}</dl> : <p>Complete your company information to create a supplier profile.</p>}
      </section>
      {!profile?.isVerified && <section className="sp-warning" role="note"><AlertTriangle size={34} /><div><h2>Your Products Will Not Be Visible to Beneficiaries</h2><p>Your products will not be visible to beneficiaries until NIB verifies your supplier account.</p></div></section>}
      </>}
    </div>
    {editing && <ProfileEditor profile={profile} onClose={() => setEditing(false)} onSave={async value => { await saveProfile(value); setEditing(false); setNotice("Profile saved successfully."); }} />}
  </div>;
}
