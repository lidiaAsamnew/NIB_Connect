import { Link } from "react-router-dom";
import { WifiOff } from "lucide-react";

export default function Offline() {
  return <main className="grid min-h-screen place-items-center bg-mint/60 p-5 text-forest"><section className="w-full max-w-md rounded-2xl border border-mint-deep bg-white p-8 text-center shadow-sm"><WifiOff aria-hidden="true" className="mx-auto size-12 text-brand" /><h1 className="mt-4 text-2xl font-bold">You&rsquo;re offline</h1><p className="mt-3 text-sm leading-6 text-slate-700">You appear to be offline. Please check your connection and retry. Your account data will be available when you reconnect.</p><button type="button" className="mt-5 min-h-11 rounded-lg bg-brand px-5 text-sm font-semibold text-white" onClick={() => window.location.reload()}>Try again</button><Link to="/login" className="ml-4 inline-flex min-h-11 items-center text-sm font-semibold text-brand underline">Sign in</Link></section></main>;
}
