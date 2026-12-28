import Image from "next/image";
import { ShieldCheck } from "lucide-react";
import { careCopy } from "../model/copy";

// The default look is the one the admin screens use; the public customer page opts in with variant="public".
const looks = {
  default: {
    shell: "rounded-[28px] bg-[#021b40] shadow-xl",
    ring: "border-[#31b4dd]/20",
    badge: "bg-[#31b4dd] text-[#021b40]",
    icon: "text-[#31b4dd]",
    muted: "text-[#b9d1ef]",
    qr: "border-[#b9d1ef]/60",
  },
  public: {
    shell: "rounded-[var(--gs-radius-xl)] bg-[image:var(--gs-grad-night)] shadow-[var(--gs-shadow-3)]",
    ring: "border-gs-cyan/20",
    badge: "bg-gs-cyan text-gs-navy-deep",
    icon: "text-gs-cyan",
    muted: "text-[var(--gs-on-dark-muted)]",
    qr: "border-white/50",
  },
};

export function CareMemberCard({ name, memberNumber, sample = false, language = "en", variant = "default" }: { name: string; memberNumber: string; sample?: boolean; language?: "en" | "id"; variant?: "default" | "public" }) {
  const copy = careCopy[language];
  const look = looks[variant];
  return (
    <section aria-label={copy.card} className={`relative isolate min-w-0 overflow-hidden p-6 text-white sm:p-8 ${look.shell}`}>
      <div aria-hidden="true" className={`pointer-events-none absolute -right-20 -top-24 -z-10 size-72 rounded-full border-[40px] ${look.ring}`} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <Image src="/gascomp-logo.png" alt="Gascomp" width={1080} height={179} className="h-auto w-32 brightness-0 invert" />
        {sample ? <span className={`rounded-full px-3 py-1 text-xs font-bold ${look.badge}`}>{copy.sample}</span> : <ShieldCheck aria-hidden="true" className={`size-7 ${look.icon}`} />}
      </div>
      <p className="mt-8 text-2xl font-extrabold tracking-tight">GascompCare</p>
      <p className={`mt-1 text-xs font-medium ${look.muted}`}>{copy.card}</p>
      <p className="mt-8 break-words text-xl font-bold">{name}</p>
      <p className={`mt-2 break-all font-mono text-sm tracking-wider ${look.muted}`}>{memberNumber}</p>
      <div className="mt-6 border-t border-white/20 pt-5">
        {sample ? <div className="flex flex-wrap items-center justify-between gap-4"><p className="text-sm font-semibold">{copy.sampleYear}<span className={`mt-1 block text-xs ${look.muted}`}>{copy.sampleClaims}</span></p><div className={`flex size-16 items-center justify-center rounded-xl border-2 border-dashed p-2 text-center text-[10px] font-bold ${look.qr} ${look.muted}`}>{copy.qrPreview}</div></div> : <p className={`max-w-xs text-sm leading-6 ${look.muted}`}>{copy.purchaseUnavailable}</p>}
      </div>
    </section>
  );
}
