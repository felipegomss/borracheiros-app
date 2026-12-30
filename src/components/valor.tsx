import { formatReais, signedReais, type Cents } from "@/lib/split";

/** Largura do preço em "em", com folga pequena: serve pra ele encolher antes de passar da borda. */
const width = (reais: string) => 1.09 + [...reais].reduce((sum, c) => sum + (c === "." ? 0.25 : 0.54), 0);

type Props = {
  cents: Cents;
  className?: string;
  /** Tamanho em rem no melhor caso. Em tela estreita, com letra grande ou valor alto, encolhe pra caber na linha. */
  fit?: number;
  /** Saldo: escreve o "+" ou o "-" na frente. */
  signed?: boolean;
};

/** Valor escrito como preço: reais grandes, centavos pequenos no alto. Sem `fit`, o tamanho vem do `text-*` de quem usa. */
export function Valor({ cents, className = "", fit, signed = false }: Props) {
  const sign = signed && cents !== 0 ? (cents > 0 ? "+" : "-") : "";
  const [reais, centavos] = formatReais(signed ? Math.abs(cents) : cents).replace("R$ ", "").split(",");
  return (
    <span
      className={`letreiro inline-flex items-start whitespace-nowrap ${className}`}
      style={fit ? { fontSize: `min(${fit}rem, calc((100vw - 2.5rem) / ${(width(reais!) + (sign ? 0.8 : 0)).toFixed(2)}))` } : undefined}
    >
      <span className="sr-only">{signed ? signedReais(cents) : formatReais(cents)}</span>
      {sign && <span aria-hidden="true" className="mr-[0.12em] leading-[0.9]">{sign}</span>}
      <span aria-hidden="true" className="mt-[0.3em] mr-[0.22em] text-[0.3em]">R$</span>
      <span aria-hidden="true" className="leading-[0.9]">{reais}</span>
      <span aria-hidden="true" className="ml-[0.1em] text-[0.46em] leading-[1.05]">,{centavos}</span>
    </span>
  );
}
