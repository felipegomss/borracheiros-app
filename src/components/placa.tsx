/** Cabeçalho das telas de entrada e aviso: o nome pintado na faixa. */
export function Placa({ children }: { children?: React.ReactNode }) {
  return (
    <header className="bg-secao pt-[env(safe-area-inset-top)] text-white">
      <div className="mx-auto max-w-lg px-5 pt-14 pb-6">
        <p className="letreiro text-[clamp(2.25rem,12.5vw,3.5rem)]">BORRACHEIROS</p>
        {children && <div className="mt-3 text-lg font-semibold">{children}</div>}
      </div>
      <div className="h-1.5 bg-etiqueta" />
    </header>
  );
}
