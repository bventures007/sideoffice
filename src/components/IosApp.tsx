import { Smartphone } from "lucide-react";
import { APP_STORE_URL } from "@/core/mobile-apps";

/** The quiet way to the iPhone app for someone signed in: straight to the App Store. */
export function IosApp({ label, className, textClass }: { label: string; className: string; /** For a rail that shows only the icon. */ textClass?: string }) {
  return <a href={APP_STORE_URL} target="_blank" rel="noreferrer" className={className}><Smartphone size={16} className="shrink-0" aria-hidden /> <span className={textClass}>{label}</span></a>;
}
