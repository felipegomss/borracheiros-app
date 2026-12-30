import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { type Cents, signedReais } from "@/lib/split";

type Props = { people: { id: string }[]; saldo: Map<string, Cents>; who: (id: string) => string; className?: string };

/** O saldo de cada um do casal e a soma, que é o que vale no acerto. Quem refizer a conta à mão chega no mesmo número. */
export function Soma({ people, saldo, who, className = "" }: Props) {
  const total = people.reduce((sum, p) => sum + (saldo.get(p.id) ?? 0), 0);
  return (
    <ul className={`divide-y divide-linha ${className}`}>
      {people.map(({ id }) => (
        <li key={id}>
          <Link href={`/contas/extrato?de=${id}`} className="flex min-h-13 items-center gap-3 py-2">
            <span className="min-w-0 flex-1 break-words first-letter:uppercase">{who(id)}</span>
            <span className="shrink-0 tabular-nums">{signedReais(saldo.get(id) ?? 0)}</span>
            <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-secao" />
          </Link>
        </li>
      ))}
      <li className="flex min-h-13 items-center gap-3 py-2 font-bold">
        <span className="flex-1">Juntos</span>
        <span className="mr-8 shrink-0 tabular-nums">{signedReais(total)}</span>
      </li>
    </ul>
  );
}
