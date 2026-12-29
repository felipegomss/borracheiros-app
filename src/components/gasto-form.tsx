"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { deleteExpense, submitExpense } from "@/app/contas/actions";
import type { Day } from "@/lib/dates";
import { formatReais, missingCents, parseReais, splitEqually, type Share } from "@/lib/split";
import { Acoes, Tela } from "./tela";

export type GastoInicial = {
  id?: string;
  description: string;
  cents: number | null;
  paidBy: string;
  day: Day;
  split: "equal" | "custom";
  turn: number;
  shares: Share[];
};

type Props = { people: { id: string; name: string }[]; me: string; initial: GastoInicial };

/** Largura do valor digitado, em "em": o número encolhe em vez de sumir pela direita. */
const amountWidth = (text: string) => ([...(text.length < 6 ? "000,00" : text)].reduce((sum, c) => sum + (/\d/.test(c) ? 0.58 : 0.32), 0.6)).toFixed(2);

const plain = (cents: number) => formatReais(cents).replace("R$ ", "");

export function GastoForm({ people, me, initial }: Props) {
  const [amount, setAmount] = useState(initial.cents ? plain(initial.cents) : "");
  const [description, setDescription] = useState(initial.description);
  const [paidBy, setPaidBy] = useState(initial.paidBy);
  const [day, setDay] = useState(initial.day);
  const [split, setSplit] = useState(initial.split);
  const [chosen, setChosen] = useState(() => new Set(initial.shares.length ? initial.shares.map((s) => s.memberId) : people.map((p) => p.id)));
  const [values, setValues] = useState<Record<string, string>>(() =>
    initial.split === "custom" ? Object.fromEntries(initial.shares.map((s) => [s.memberId, plain(s.cents)])) : {},
  );
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);
  const [pending, start] = useTransition();

  const cents = parseReais(amount);
  const inside = people.filter((p) => chosen.has(p.id));
  const equal = cents && inside.length ? splitEqually(cents, inside.map((p) => p.id), initial.turn) : [];
  const typed = inside.map((p) => ({ memberId: p.id, text: (values[p.id] ?? "").trim(), cents: parseReais(values[p.id] ?? "") }));
  const unreadable = typed.some((t) => t.text !== "" && t.cents === null);
  const custom = typed.map((t) => ({ memberId: t.memberId, cents: t.cents ?? 0 }));
  const left = cents ? missingCents(cents, custom) : 0;
  const blank = typed.filter((t) => t.text === "");
  const ready = Boolean(cents) && inside.length > 0 && description.trim() !== "" && (split === "equal" || (left === 0 && !unreadable));

  /** O que falta pra poder lançar, só depois que a pessoa já pôs o valor. */
  const hint = !cents || ready ? ""
    : description.trim() === "" ? "Falta escrever o que foi."
    : inside.length === 0 ? "Marca quem divide."
    : left > 0 ? `Faltam ${formatReais(left)} na divisão.`
    : left < 0 ? `A divisão passou ${formatReais(-left)}.` : "Confere as partes de cada um.";

  const toggle = (id: string) =>
    setChosen((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** Divide o que falta entre quem está marcado e sem valor. */
  const fill = () => {
    const shares = splitEqually(left, blank.map((b) => b.memberId), initial.turn);
    setValues((old) => ({ ...old, ...Object.fromEntries(shares.map((s) => [s.memberId, plain(s.cents)])) }));
  };

  const save = () =>
    start(async () => {
      setError("");
      const base = { id: initial.id, description, cents: cents!, paidBy, day, turn: initial.turn };
      try {
        const result = await submitExpense(
          split === "equal" ? { ...base, split, memberIds: inside.map((p) => p.id) } : { ...base, split, shares: custom },
        );
        if (result) setError(result.error);
      } catch (err) {
        if (typeof err === "object" && err && "digest" in err) throw err;
        setError("Sem sinal. O gasto não foi lançado, tenta de novo quando voltar.");
      }
    });

  return (
    <Tela
      section="contas"
      nav={false}
      band={
        <>
          {/* No pé, junto do botão: é onde a pessoa está olhando quando ele não aceita o toque. */}
          <p role="alert" className="px-5 pt-3 font-semibold empty:hidden">{error}</p>
          <p role="status" className="px-5 pt-3 font-semibold empty:hidden">{!error && hint}</p>
          <Acoes>
            <Link href={initial.id ? `/contas/gastos/${initial.id}` : "/contas"} className="botao botao-vazado">Voltar</Link>
            <button type="button" onClick={save} disabled={!ready || pending} className="botao botao-cal flex-1">
              {pending ? "Salvando…" : initial.id ? "Salvar" : "Lançar"}
            </button>
          </Acoes>
        </>
      }
    >
      <h1 className="sr-only">{initial.id ? "Mudar gasto" : "Lançar gasto"}</h1>
      <label className="block px-5 pt-4">
        Quanto foi
        <span className="letreiro mt-1 flex items-start text-secao" style={{ fontSize: `min(5.5rem, calc((100vw - 2.5rem) / ${amountWidth(amount)}))` }}>
          <span aria-hidden="true" className="mt-[0.42em] mr-[0.25em] text-[0.3em]">R$</span>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            autoComplete="off"
            autoFocus={!initial.id}
            maxLength={12}
            placeholder="0,00"
            aria-invalid={amount !== "" && cents === null}
            className="letreiro w-full min-w-0 border-b-3 border-linha bg-transparent pb-1 placeholder:text-linha focus:border-secao focus:outline-none"
          />
        </span>
      </label>
      {amount !== "" && cents === null && <p className="px-5 pt-1 font-semibold text-alerta">Escreve o valor assim: 342,50</p>}

      <div className="space-y-2.5 px-5 pt-4">
        <Caixa label="O quê"><input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={60} autoComplete="off" placeholder="Mercado" className="w-full bg-transparent text-lg font-bold placeholder:font-medium placeholder:text-borda focus:outline-none" /></Caixa>
        <Caixa label="Quem pagou">
          <select value={paidBy} onChange={(e) => setPaidBy(e.target.value)} className="-ml-1 w-full bg-transparent text-lg font-bold focus:outline-none">
            {people.map((p) => <option key={p.id} value={p.id}>{p.id === me ? "Você" : p.name}</option>)}
          </select>
        </Caixa>
      </div>

      <div role="group" aria-label="Como divide" className="mx-5 mt-3 flex rounded-md bg-[#dde2dd] p-0.75">
        {([["equal", "Partes iguais"], ["custom", "Valores diferentes"]] as const).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={split === key} onClick={() => setSplit(key)} className={`min-h-11.5 flex-1 rounded-sm font-bold ${split === key ? "bg-secao text-white" : ""}`}>{label}</button>
        ))}
      </div>

      <ul className="mt-3 divide-y divide-linha border-y border-linha">
        {people.map((p) => {
          const on = chosen.has(p.id);
          const part = equal.find((s) => s.memberId === p.id);
          return (
            <li key={p.id} className="flex min-h-12 items-center pr-5">
              <label className="flex min-h-12 min-w-0 flex-1 items-center gap-3 pl-5">
                <input type="checkbox" checked={on} onChange={() => toggle(p.id)} className="size-6.5 shrink-0 accent-secao" />
                <span className={`min-w-0 text-lg font-semibold break-words ${on ? "" : "text-tinta-suave"}`}>{p.id === me ? "Você" : p.name}</span>
              </label>
              {!on ? <span className="text-tinta-suave">fora</span> : split === "equal" ? (
                <span className="text-[1.0625rem] font-semibold tabular-nums">{part ? plain(part.cents) : ""}</span>
              ) : (
                <input
                  aria-label={`Parte de ${p.name}`}
                  value={values[p.id] ?? ""}
                  onChange={(e) => setValues((old) => ({ ...old, [p.id]: e.target.value }))}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={12}
                  placeholder="0,00"
                  className="my-1 h-11 w-26 rounded-sm border border-borda bg-white px-2.5 text-right text-[1.0625rem] font-semibold tabular-nums"
                />
              )}
            </li>
          );
        })}
      </ul>

      <div aria-live="polite" className="px-5 pt-3">
        {inside.length === 0 ? <p className="font-bold text-alerta">Marca quem divide.</p>
          : !cents ? null
          : split === "equal" ? <p>Dividido por {inside.length}.{cents % inside.length ? " Os centavos que sobram já estão distribuídos." : ""}</p>
          : unreadable ? <p className="font-bold text-alerta">Tem parte que não deu pra ler. Escreve assim: 62,00</p>
          : left === 0 ? <p className="font-bold text-secao">Fechou os {formatReais(cents)}.</p>
          : (
            <>
              <p className="font-bold text-alerta">{left > 0 ? `Faltam ${formatReais(left)} pra fechar os ${formatReais(cents)}.` : `Passou ${formatReais(-left)} dos ${formatReais(cents)}.`}</p>
              {left > 0 && blank.length > 0 && left >= blank.length && (
                <button type="button" onClick={fill} className="min-h-11 font-bold text-secao underline underline-offset-4">
                  {blank.length === 1 ? "Pôr o que falta em quem está sem valor" : `Dividir o que falta entre os ${blank.length} sem valor`}
                </button>
              )}
            </>
          )}
      </div>

      <label className="mt-3 flex min-h-12 items-center justify-between gap-3 px-5">
        <span className="font-semibold">Dia</span>
        <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="h-12 rounded-md border border-borda bg-white px-3" />
      </label>
      {initial.id && (
        <div className="px-5 pt-3">
          {sure ? (
            <div className="flex gap-2.5">
              <button type="button" disabled={pending} onClick={() => setSure(false)} className="botao border-2 border-secao text-secao">Não</button>
              <button type="button" disabled={pending} onClick={() => start(() => deleteExpense(initial.id!))} className="botao flex-1 bg-alerta text-white">{pending ? "Apagando…" : "Apagar mesmo"}</button>
            </div>
          ) : (
            <button type="button" onClick={() => setSure(true)} className="min-h-11 font-semibold text-tinta-suave underline underline-offset-4">Apagar gasto</button>
          )}
        </div>
      )}
    </Tela>
  );
}

const Caixa = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block min-w-0 rounded-md border border-borda bg-white px-3 py-1.5 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-tinta">
    <span className="block text-sm text-tinta-suave">{label}</span>
    {children}
  </label>
);
