import Link from "next/link";
import { Aba } from "./aba";
import { Perfil, VoltarPraCompra } from "./no-mercado";
import { Pendentes } from "./pendentes";
import { CalendarDaysIcon, ChevronDownIcon, CircleDollarSignIcon, ListChecksIcon, ShoppingBasketIcon, UtensilsIcon } from "lucide-react";

const SECTIONS = [
  { key: "hoje", href: "/", name: "Hoje", icon: CalendarDaysIcon, tile: "bg-[#7c43c6]" },
  { key: "lista", href: "/lista", name: "Lista", icon: ShoppingBasketIcon, tile: "bg-[#d3261c]" },
  { key: "cardapio", href: "/cardapio", name: "Cardápio", icon: UtensilsIcon, tile: "bg-[#d93a8a]" },
  { key: "tarefas", href: "/tarefas", name: "Tarefas", icon: ListChecksIcon, tile: "bg-[#2f68d6]" },
  { key: "contas", href: "/contas", name: "Contas", icon: CircleDollarSignIcon, tile: "bg-[#23854a]" },
] as const;

export type Section = (typeof SECTIONS)[number]["key"];

type Props = {
  section: Section;
  /** Falso nas telas que não são de nenhuma seção, como o perfil: a cor fica, nenhuma aba acende. */
  tab?: boolean;
  children: React.ReactNode;
  /** O que fica na faixa pintada do pé da parede: ações e o que já foi resolvido. */
  band?: React.ReactNode;
  nav?: boolean;
};

/** Parede branca, faixa pintada na cor da seção e rodapé escuro com as cinco seções. */
export function Tela({ section, children, band, nav = true, tab = true }: Props) {
  return (
    <div data-secao={section} className="flex min-h-dvh flex-col">
      <div className="mx-auto w-full max-w-lg flex-1 pt-[env(safe-area-inset-top)] pb-6">
        <div className="flex items-center justify-between gap-4 px-5 pt-1">
          <Link href="/" aria-label="Borracheiros, ir pra Hoje" className="letreiro flex min-h-11 shrink-0 items-center text-[1.375rem]">BORRACHEIROS</Link>
          <Perfil />
        </div>
        <main>{children}</main>
      </div>
      <footer className="na-tinta sticky bottom-0 z-10 text-white">
        {nav && <Pendentes />}
        {section !== "lista" && <VoltarPraCompra />}
        <div className="h-1.5 bg-etiqueta" />
        {band && (
          <div className="bg-secao">
            <div className={`mx-auto max-w-lg ${nav ? "" : "pb-[env(safe-area-inset-bottom)]"}`}>{band}</div>
          </div>
        )}
        {nav && <Nav active={tab ? section : null} />}
      </footer>
    </div>
  );
}

function Nav({ active }: { active: Section | null }) {
  return (
    <nav aria-label="Seções" className="bg-rodape pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-lg px-1.5 py-2">
        {SECTIONS.map(({ key, href, name, icon: Icon, tile }) => {
          const on = key === active;
          return (
            <li key={key} className="min-w-0 flex-1">
              <Link href={href} aria-current={on ? "page" : undefined}>
                <Aba on={on} tile={tile} name={name}><Icon aria-hidden="true" className="size-5" /></Aba>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export const Acoes = ({ children }: { children: React.ReactNode }) => (
  <div className="flex gap-2.5 px-4 py-3.5">{children}</div>
);

/** Etiqueta amarela de gôndola: quantidade, hora ou valor. */
export function Etiqueta({ children, unit }: { children: React.ReactNode; unit?: string }) {
  return (
    <span className="flex h-11 w-16.5 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xs bg-etiqueta text-tinta">
      <span className={`letreiro ${String(children).length > 4 ? "text-lg" : "text-[1.375rem]"}`}>{children}</span>
      {unit && <span className="text-[0.6875rem] leading-none font-semibold">{unit}</span>}
    </span>
  );
}

/** Seta das linhas que abrem ali mesmo. Vira quando o <details> de classe "group" está aberto. */
export const Seta = () => <ChevronDownIcon aria-hidden="true" className="size-5 shrink-0 text-secao group-open:rotate-180" />;

/** Risco de tinta amarela do que já foi resolvido. */
export function Certo({ className = "text-etiqueta" }: { className?: string }) {
  return (
    <svg viewBox="0 0 26 26" aria-hidden="true" className={`size-6.5 shrink-0 ${className}`}>
      <path d="M4 14c3 2 5 5 6 7 3-7 7-12 13-17" stroke="currentColor" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

/** Um setor do mercado, com o nome em cima. Sem nome, é a lista corrida. `done`: não falta mais nada nele. */
export function Setor({ name, done = false, children }: { name: string | null; done?: boolean; children?: React.ReactNode }) {
  return (
    <section>
      {name && (
        <h2 className={`letreiro flex min-h-11 items-end gap-2 px-5 pt-4 pb-1 text-[1.375rem] uppercase ${done ? "text-tinta-suave" : "text-secao"}`}>
          {name}{done && <><Certo className="text-secao" /><span className="sr-only">, tudo pego</span></>}
        </h2>
      )}
      <ul>{children}</ul>
    </section>
  );
}
