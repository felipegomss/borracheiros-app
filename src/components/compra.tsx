"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeftIcon, MinusIcon, PlusIcon, Undo2Icon, XIcon } from "lucide-react";
import { continuePurchase } from "@/app/lista/actions";
import { shortDate } from "@/lib/dates";
import { closeForAll } from "@/lib/fila";
import { firstName, names } from "@/lib/nomes";
import { bySector, pickedWhen, stillMissing, totalTaken, type Snapshot, type SnapshotItem } from "@/lib/shopping-ops";
import { amountLabel, parseQuantity, quantityLabel, round, stepFor, unitLabel, type Unit } from "@/lib/units";
import { Campo, CampoQuantidade } from "./campos";
import { Enviar } from "./enviar";
import { Folha, type FormState } from "./folha";
import { Acoes, Certo, Etiqueta, Seta, Setor, Tela } from "./tela";
import { useCompra } from "./use-compra";

/** Repetição do dedo no mesmo lugar: a lista sobe depois do toque e o segundo pegaria o item de baixo. */
const DOUBLE_TAP_MS = 300;

const verb = (people: string[], one: string, many: string) => `${names(people)} ${people.length > 1 ? many : one}`;
const unique = (people: string[]) => [...new Set(people)];

/** "Beto pegou 2 kg", "Ana e Beto pegaram". Em outra compra do mesmo dia, "já pegou". */
const whoElse = (item: SnapshotItem) => {
  if (item.others.length === 0) return "";
  const past = item.others.every((o) => !o.here) ? "já " : "";
  return `${verb(unique(item.others.map((o) => o.name)), `${past}pegou`, `${past}pegaram`)} ${quantityLabel(totalTaken(item.others), item.unit)}`.trimEnd();
};
/** No meu carrinho, o que importa é se outra pessoa pegou o mesmo agora. */
const alsoTook = (item: SnapshotItem) => {
  const here = unique(item.others.filter((o) => o.here).map((o) => o.name));
  return here.length ? verb(here, "também pegou", "também pegaram") : "";
};

export function Compra({ initial, me }: { initial: Snapshot; me: string }) {
  const { purchase, send, sync, leave, waiting, online, gone } = useCompra(initial, me);
  const [closing, setClosing] = useState(false);
  const [stuck, setStuck] = useState(false);
  const [leavingNow, startLeaving] = useTransition();
  const [sure, setSure] = useState(false);
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  /** Ids na ordem em que entraram no carrinho, o último primeiro: errou o toque, o item está logo ali. */
  const [recent, setRecent] = useState<string[]>([]);
  /** Itens que apareceram na lista. Se outra pessoa pega um deles, ele fica no lugar, riscado: nada pula debaixo do dedo. */
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set());
  const lastTap = useRef(0);

  useEffect(() => {
    // Voltando pro app a pessoa já vai se achar de novo; é a hora de arrumar a lista.
    const tidy = () => document.visibilityState === "visible" && setShown(new Set());
    document.addEventListener("visibilitychange", tidy);
    return () => document.removeEventListener("visibilitychange", tidy);
  }, []);

  const undecided = purchase.items.filter((item) => !item.mark);
  const toGet = undecided.filter((item) => stillMissing(item) !== 0);
  if (toGet.some((item) => !shown.has(item.id))) setShown(new Set([...shown, ...toGet.map((item) => item.id)]));
  const covered = undecided.filter((item) => stillMissing(item) === 0);
  const numbers = toGet.some((item) => stillMissing(item) !== null);
  const skipped = purchase.items.filter((item) => item.mark?.status === "skipped");
  const stays = (item: SnapshotItem) => shown.has(item.id) && (item.mark ? item.mark.status === "skipped" && item.mark.by !== null : stillMissing(item) === 0);
  const rows = purchase.items.filter((item) => toGet.includes(item) || stays(item));
  // O nome do setor fica até a próxima arrumada, mesmo com tudo pego: tocar no último item não puxa o resto da lista junto.
  const groups = bySector(purchase.items).filter(({ items }) => items.some((item) => rows.includes(item) || (toGet.length > 0 && shown.has(item.id))));
  const theirExtras = purchase.extras.filter((e) => e.by !== null);
  const cart = [
    ...purchase.items.flatMap((item) => item.mark?.status === "picked"
      ? [{ id: item.id, name: item.name, unit: item.unit, quantity: item.mark.quantity, note: alsoTook(item), extra: false }]
      : []),
    ...purchase.extras.filter((e) => e.by === null).map((e) => ({ ...e, note: "fora da lista", extra: true })),
  ].reverse();
  const order = (id: string) => (recent.includes(id) ? recent.indexOf(id) : recent.length);
  cart.sort((a, b) => order(a.id) - order(b.id));
  const onTop = (id: string) => setRecent((ids) => [id, ...ids.filter((other) => other !== id)]);

  const tap = (item: SnapshotItem, time: number) => {
    if (time - lastTap.current > DOUBLE_TAP_MS) pick(item);
    lastTap.current = time;
  };

  const pick = (item: SnapshotItem) => {
    onTop(item.id);
    send({ kind: "mark", itemId: item.id, status: "picked", quantity: stillMissing(item) || (item.quantity === null ? null : Math.min(1, item.quantity)) });
  };

  const change = (row: (typeof cart)[number], direction: 1 | -1) => {
    const quantity = round((row.quantity ?? 0) + direction * stepFor(row.unit));
    if (quantity <= 0) return;
    if (row.extra) send({ kind: "extra", id: row.id, name: row.name, quantity, unit: row.unit as Unit | null });
    else send({ kind: "mark", itemId: row.id, status: "picked", quantity });
  };

  async function addExtra(_prev: FormState, form: FormData): Promise<FormState> {
    const name = String(form.get("nome") ?? "").replace(/\s+/g, " ").trim();
    const quantity = parseQuantity(form.get("quantidade"));
    if (!name) return { ok: false, error: "Escreve o que você pegou." };
    if (quantity === null && String(form.get("quantidade") ?? "").trim()) return { ok: false, error: "Confere a quantidade." };
    const id = crypto.randomUUID();
    onTop(id);
    send({ kind: "extra", id, name: name.slice(0, 60), quantity, unit: quantity === null ? null : (form.get("unidade") as Unit) });
    return { ok: true };
  }

  const close = async () => {
    setClosing(true);
    setStuck(false);
    // Só fecha depois que tudo subiu, senão a compra vai pro registro incompleta.
    if ((await sync()) && (await closeForAll(purchase.id, me))) return;
    setClosing(false);
    setSure(false);
    setStuck(true);
  };

  const goOut = () =>
    startLeaving(async () => {
      await leave();
      router.push("/lista");
      router.refresh();
    });

  const row = (item: SnapshotItem) => {
    const taken = !toGet.includes(item);
    const out = item.mark?.status === "skipped";
    const height = numbers ? "min-h-16.5" : "min-h-14";
    return taken ? (
      <li key={item.id} className="flex items-center pr-3 pl-5 text-tinta-suave">
        <span className={`flex ${height} min-w-0 flex-1 items-center gap-3.5`}>
          <span className={`flex shrink-0 justify-center ${numbers ? "w-16.5" : "w-7.5"}`}>
            {out ? <XIcon aria-hidden="true" className="size-6" /> : <Certo className="text-secao" />}
          </span>
          <span className="min-w-0">
            <span className="block text-xl leading-tight font-semibold break-words line-through decoration-2">{item.name}</span>
            <span className="block text-sm first-letter:uppercase">{out ? `${firstName(item.mark!.by!)} tirou da compra` : whoElse(item)}</span>
          </span>
        </span>
        <button type="button" aria-label={`${out ? "Voltar" : "Pegar mais"}: ${item.name}`} onClick={() => (out ? send({ kind: "unmark", itemId: item.id }) : pick(item))} className="min-h-12 shrink-0 px-2 font-bold text-secao">
          {out ? "Voltar" : "Pegar mais"}
        </button>
      </li>
    ) : (
      <li key={item.id} className="flex">
        <button type="button" aria-label={`Peguei ${item.name}`} onClick={(e) => tap(item, e.timeStamp)} className={`flex ${height} min-w-0 flex-1 items-center gap-3.5 pl-5 text-left active:bg-linha/40`}>
          <Falta missing={stillMissing(item)} unit={item.unit} wide={numbers} />
          <span className="min-w-0 flex-1">
            <span className="block text-xl leading-tight font-semibold break-words">{item.name}</span>
            {(item.others.length > 0 || item.last) && (
              <span className="block text-sm text-tinta-suave first-letter:uppercase">{whoElse(item) || pickedWhen(item.last!, purchase.day)}</span>
            )}
          </span>
        </button>
        <button type="button" aria-label={`Tirar ${item.name} desta compra`} onClick={() => send({ kind: "mark", itemId: item.id, status: "skipped", quantity: stillMissing(item) || null })} className="flex w-14 items-center justify-center text-tinta-suave">
          <XIcon aria-hidden="true" className="size-5" />
        </button>
      </li>
    );
  };

  if (gone !== "nunca") {
    return (
      <Tela section="lista">
        <h1 className="letreiro px-5 pt-5 text-[2.5rem] text-secao">{gone === "saiu" ? "ENTRA DE NOVO" : "COMPRA NÃO ENCONTRADA"}</h1>
        <p className="px-5 pt-3 text-lg">{gone === "saiu" ? "Você saiu do app neste aparelho. O que já marcou está guardado e sobe quando você entrar." : "Ela não existe mais."}</p>
        <p className="px-5 pt-4"><Link href={gone === "saiu" ? "/" : "/lista"} className="font-bold text-secao underline underline-offset-4">{gone === "saiu" ? "Entrar" : "Voltar pra lista"}</Link></p>
      </Tela>
    );
  }

  if (purchase.closed && !closing) {
    return (
      <Tela
        section="lista"
        band={
          <Acoes>
            <form action={continuePurchase}>
              <input type="hidden" name="id" value={purchase.id} />
              <Enviar busy="Reabrindo…" className="botao botao-vazado">Reabrir</Enviar>
            </form>
            <Link href="/compras" className="botao botao-cal flex-1">Ver o que veio</Link>
          </Acoes>
        }
      >
        <h1 className="letreiro px-5 pt-5 text-[2.75rem] text-secao">COMPRA FECHADA</h1>
        <p className="px-5 pt-3 text-lg">
          {purchase.closedBy ? `${firstName(purchase.closedBy)} fechou.` : "Alguém fechou."}{" "}
          {waiting ? "Falta subir o que você marcou sem sinal. Vai entrar nesta compra mesmo assim." : "O que você pegou está guardado."}
        </p>
      </Tela>
    );
  }

  return (
    <Tela
      section="lista"
      nav={false}
      band={
        <>
          <section aria-label="No carrinho" className="pt-4">
            <h2 className="letreiro px-5 text-[1.375rem] tracking-wide">
              {cart.length ? "NO CARRINHO" : "CARRINHO VAZIO"}
              {cart.length > 0 && <span className="ml-2 text-etiqueta">{cart.length}</span>}
            </h2>
            <ul className={`mt-1 overflow-y-auto overscroll-contain ${open ? "max-h-[36dvh]" : "max-h-34"}`}>
              {cart.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    aria-expanded={open === row.id}
                    onClick={() => setOpen(open === row.id ? null : row.id)}
                    className="flex min-h-13 w-full items-center gap-3.5 px-5 text-left"
                  >
                    <Certo />
                    <span className="min-w-0 flex-1 py-1">
                      <span className="block text-lg leading-tight font-semibold break-words">{row.name}</span>
                      {row.note && <span className="block text-sm">{row.note}</span>}
                    </span>
                    <span className="shrink-0 font-semibold">{quantityLabel(row.quantity, row.unit)}</span>
                  </button>
                  {open === row.id && (
                    <div ref={reveal} className="flex items-center gap-2 px-5 pb-3">
                      <button type="button" aria-label="Menos" disabled={round((row.quantity ?? 0) - stepFor(row.unit)) <= 0} onClick={() => change(row, -1)} className="flex size-12 items-center justify-center rounded-md border-2 border-white disabled:opacity-50">
                        <MinusIcon aria-hidden="true" className="size-5" />
                      </button>
                      <output className="letreiro min-w-14 text-center text-2xl">{row.quantity === null ? "?" : amountLabel(row.quantity)}</output>
                      <button type="button" aria-label="Mais" onClick={() => change(row, 1)} className="flex size-12 items-center justify-center rounded-md border-2 border-white">
                        <PlusIcon aria-hidden="true" className="size-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(null);
                          send(row.extra ? { kind: "dropExtra", id: row.id } : { kind: "unmark", itemId: row.id });
                        }}
                        className="ml-auto flex min-h-12 items-center gap-2 px-2 font-bold"
                      >
                        <Undo2Icon aria-hidden="true" className="size-5" />Devolver
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
          {stuck && <p role="alert" className="px-5 pt-3 font-semibold">Não deu pra fechar agora. O que você marcou está guardado. Tenta de novo.</p>}
          <Acoes>
            <Folha
              title="Fora da lista"
              action={addExtra}
              submit="Pôr no carrinho"
              triggerClass="botao botao-vazado"
              trigger={<><PlusIcon aria-hidden="true" className="size-5" />Fora da lista</>}
            >
              <Campo label="O que você pegou" name="nome" required maxLength={60} autoFocus autoComplete="off" />
              <CampoQuantidade />
            </Folha>
            <button
              type="button"
              onClick={() => (purchase.others.length && !sure ? setSure(true) : close())}
              onBlur={() => setSure(false)}
              disabled={closing}
              className="botao botao-cal flex-1"
            >
              {closing ? "Fechando…" : sure ? "Fechar pra todos?" : "Fechar compra"}
            </button>
          </Acoes>
        </>
      }
    >
      <Link href="/lista" className="ml-3 inline-flex min-h-11 items-center gap-0.5 pr-3 font-bold text-secao">
        <ChevronLeftIcon aria-hidden="true" className="size-5" />Lista
      </Link>
      <header className="flex items-end justify-between gap-4 px-5 pb-2">
        <div className="min-w-0">
          <h1 className="letreiro text-[3.75rem] text-secao">{shortDate(purchase.day)}</h1>
          <p className="mt-1 font-semibold">{purchase.others.length ? names(["Você", ...purchase.others]) : "Quem entrar marca aqui junto com você."}</p>
        </div>
        <p className="letreiro shrink-0 pb-1.5 text-2xl text-secao">{toGet.length ? `${toGet.length === 1 ? "FALTA" : "FALTAM"} ${toGet.length}` : "TUDO PEGO"}</p>
      </header>
      <p role="status" className="px-5 text-sm font-semibold text-tinta-suave empty:hidden">
        {!online && (waiting ? `Sem sinal. ${waiting === 1 ? "1 marca guardada" : `${waiting} marcas guardadas`} aqui, sobe quando voltar.` : "Sem sinal. Pode continuar marcando.")}
      </p>

      {groups.map(({ name, items }) => {
        const listed = items.filter((item) => rows.includes(item));
        return (
          <Setor key={name} name={name} done={!items.some((item) => toGet.includes(item))}>
            {listed.map(row)}
          </Setor>
        );
      })}
      {purchase.items.length === 0 && <p className="px-5 py-4 text-lg">A lista do grupo está vazia. O que você pegar entra em <strong>Fora da lista</strong>.</p>}

      <Dobra title="Os outros já pegaram" count={covered.filter((item) => !stays(item)).length + theirExtras.length}>
        {covered.filter((item) => !stays(item)).map((item) => (
          <Linha key={item.id} name={item.name} note={whoElse(item)} action="Pegar mais" onClick={() => pick(item)} />
        ))}
        {theirExtras.map((e) => (
          <Linha key={e.id} name={e.name} note={`${firstName(e.by!)} pegou ${quantityLabel(e.quantity, e.unit)}`.trimEnd() + ", fora da lista"} />
        ))}
      </Dobra>
      <Dobra title="Tirados desta compra" count={skipped.filter((item) => !stays(item)).length}>
        {skipped.filter((item) => !stays(item)).map((item) => (
          <Linha key={item.id} name={item.name} note={item.mark?.by ? `${firstName(item.mark.by)} tirou` : ""} action="Voltar" onClick={() => send({ kind: "unmark", itemId: item.id })} />
        ))}
      </Dobra>
      <button type="button" onClick={goOut} disabled={leavingNow} className="mx-5 mt-5 min-h-12 font-semibold text-tinta-suave underline underline-offset-4">
        {leavingNow ? "Saindo…" : "Sair sem fechar"}
      </button>
    </Tela>
  );
}

const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

/** Com número, a etiqueta de gôndola. Sem número, o quadradinho amarelo de marcar. */
function Falta({ missing, unit, wide }: { missing: number | null; unit: string | null; wide: boolean }) {
  if (missing !== null) return <Etiqueta unit={unitLabel(unit, missing)}>{amountLabel(missing)}</Etiqueta>;
  return (
    <span className={`flex shrink-0 justify-center ${wide ? "w-16.5" : ""}`}>
      <span className="size-7.5 rounded-xs bg-etiqueta" />
    </span>
  );
}

function Dobra({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <details className="group mx-5 mt-4 border-t border-linha">
      <summary className="flex min-h-12 items-center font-bold">{title}<span className="mr-auto ml-2 text-tinta-suave">{count}</span><Seta /></summary>
      <ul>{children}</ul>
    </details>
  );
}

function Linha({ name, note, action, onClick }: { name: string; note?: string; action?: string; onClick?: () => void }) {
  return (
    <li className="flex min-h-13 items-center justify-between gap-3">
      <span className="min-w-0">
        <span className="block font-semibold break-words">{name}</span>
        {note && <span className="block text-sm text-tinta-suave">{note}</span>}
      </span>
      {action && <button type="button" aria-label={`${action}: ${name}`} onClick={onClick} className="min-h-12 shrink-0 px-1 font-bold text-secao">{action}</button>}
    </li>
  );
}
