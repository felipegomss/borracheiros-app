/** Cabeçalho amarelo com o letreiro e o pneu pendurado, como na porta da borracharia. */
export function Placa({ children }: { children?: React.ReactNode }) {
  return (
    <header className="relative overflow-hidden bg-placa pt-[env(safe-area-inset-top)]">
      <Pneu className="absolute -top-20 -right-10 size-48 sm:right-[max(-2.5rem,calc(50%-18rem))]" />
      <div className="relative mx-auto max-w-lg px-5 pt-30 pb-7">
        <p className="font-letreiro text-[clamp(1.75rem,9.2vw,2.75rem)] leading-none uppercase">Borracheiros</p>
        {children && <div className="mt-3 text-lg font-medium">{children}</div>}
      </div>
    </header>
  );
}

export function Pneu({ className }: { className?: string }) {
  return (
    <svg viewBox="-50 -50 100 100" aria-hidden="true" className={className}>
      {Array.from({ length: 20 }, (_, i) => (
        <rect key={i} x="-3.8" y="-46" width="7.6" height="9" rx="1.4" transform={`rotate(${i * 18})`} fill="#17150f" />
      ))}
      <circle r="41" fill="#17150f" />
      <circle r="32.5" fill="none" stroke="#ffc700" strokeWidth="1.4" strokeDasharray="10 5.5" />
      <circle r="22" fill="#ffc700" />
      {Array.from({ length: 5 }, (_, i) => (
        <circle key={i} cy="-12" r="2.6" transform={`rotate(${i * 72})`} fill="#17150f" />
      ))}
      <circle r="4.5" fill="#17150f" />
    </svg>
  );
}
