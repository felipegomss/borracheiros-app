import { formatReais, type Cents } from "@/lib/split";

/** Valor escrito como preço: reais grandes, centavos pequenos no alto. O tamanho vem do `text-*` de quem usa. */
export function Valor({ cents, className = "" }: { cents: Cents; className?: string }) {
  const [reais, centavos] = formatReais(cents).replace("R$ ", "").split(",");
  return (
    <span className={`letreiro inline-flex items-start whitespace-nowrap ${className}`}>
      <span className="sr-only">{formatReais(cents)}</span>
      <span aria-hidden="true" className="mt-[0.3em] mr-[0.22em] text-[0.3em]">R$</span>
      <span aria-hidden="true" className="leading-[0.9]">{reais}</span>
      <span aria-hidden="true" className="ml-[0.1em] text-[0.46em] leading-[1.05]">,{centavos}</span>
    </span>
  );
}
