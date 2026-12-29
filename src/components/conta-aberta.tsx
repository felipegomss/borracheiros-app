import type { Version } from "@/lib/audit";
import { leftover } from "@/lib/audit";
import { formatReais } from "@/lib/split";

type Names = { who: (id: string) => string };

/** O cálculo de um gasto, escrito de um jeito que dá pra refazer à mão. */
export function ContaAberta({ version, who }: Names & { version: Version & { kind: "gasto" } }) {
  const rest = leftover(version);
  const n = version.shares.length;
  return (
    <>
      <ul className="divide-y divide-linha border-y border-linha">
        {version.shares.map((s) => (
          <li key={s.memberId} className="flex min-h-12 items-center justify-between gap-3">
            <span className="min-w-0 font-semibold break-words first-letter:uppercase">{who(s.memberId)}</span>
            <span className="shrink-0 font-semibold tabular-nums">{formatReais(s.cents)}</span>
          </li>
        ))}
        <li className="flex min-h-12 items-center justify-between gap-3 font-bold">
          <span>Soma</span>
          <span className="tabular-nums">{formatReais(version.shares.reduce((sum, s) => sum + s.cents, 0))}</span>
        </li>
      </ul>
      <p className="pt-3">
        {!rest ? "Os valores de cada um foram digitados." : (
          <>
            {formatReais(version.cents)} dividido por {n} dá {formatReais(rest.base)} pra cada.{" "}
            {rest.extra > 0 && `${rest.extra === 1 ? "Sobra 1 centavo, que ficou" : `Sobram ${rest.extra} centavos, 1 pra cada: ficaram`} com ${list(rest.who.map(who))}.`}
          </>
        )}
      </p>
    </>
  );
}

export const list = (items: string[]) => (items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`);
