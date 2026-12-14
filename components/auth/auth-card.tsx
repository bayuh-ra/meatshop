// Plain centred card for the staff (/internal) and rider (/rider) auth pages (no shop header).
export function AuthCard({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8 bg-[#f5f1ec]">
      <div className="w-full max-w-[420px] bg-white rounded-2xl border border-brand-ink/10 shadow-sm p-6 md:p-8">
        <h1 className="text-2xl font-bold uppercase tracking-wide text-brand-ink" style={{ fontFamily: 'var(--font-oswald)' }}>{title}</h1>
        {sub && <p className="text-sm text-[#5b5150] mt-1 mb-5">{sub}</p>}
        <div className={sub ? '' : 'mt-5'}>{children}</div>
      </div>
    </div>
  );
}
