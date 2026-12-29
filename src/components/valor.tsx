import { formatReais, type Cents } from "@/lib/split";

/** Largura do preço em "em", com folga pequena: serve pra ele encolher antes de passar da borda. */
const width = (reais: string) => 1.09 + [...reais].reduce((sum, c) => sum + (c === "." ? 0.25 : 0.54), 0);

type Props = {
  cents: Cents;
  className?: string;
  /** Tamanho em rem no melhor caso. Em tela estreita, com letra grande ou valor alto, encolhe pra caber na linha. */
  fit?: number;
};

/** Valor escrito como preço: reais grandes, centavos pequenos no alto. Sem `fit`, o tamanho vem do `text-*` de quem usa. */
export function Valor({ cents, className = "", fit }: Props) {
  const [reais, centavos] = formatReais(cents).replace("R$ ", "").split(",");
  return (
    <span
      className={`letreiro inline-flex items-start whitespace-nowrap ${className}`}
      style={fit ? { fontSize: `min(${fit}rem, calc((100vw - 2.5rem) / ${width(reais!).toFixed(2)}))` } : undefined}
    >
      <span className="sr-only">{formatReais(cents)}</span>
      <span aria-hidden="true" className="mt-[0.3em] mr-[0.22em] text-[0.3em]">R$</span>
      <span aria-hidden="true" className="leading-[0.9]">{reais}</span>
      <span aria-hidden="true" className="ml-[0.1em] text-[0.46em] leading-[1.05]">,{centavos}</span>
    </span>
  );
}
