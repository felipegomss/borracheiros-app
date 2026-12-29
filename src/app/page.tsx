import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ShoppingBasketIcon } from "lucide-react";
import { Atualizar } from "@/components/atualizar";
import { LoginForm } from "@/components/enter-form";
import { Placa } from "@/components/placa";
import { Regua } from "@/components/regua";
import { Certo, Etiqueta, Tela } from "@/components/tela";
import { getDb } from "@/db";
import { currentMember } from "@/lib/auth";
import { clock, dayNumber, daysBetween, longDate, pickDay, shortTime, today, tripDays, until, weekday } from "@/lib/dates";
import { listEvents } from "@/lib/plans";
import { currentPurchase, listItems } from "@/lib/shopping";

type Event = Awaited<ReturnType<typeof listEvents>>[number];

export default async function HomePage({ searchParams }: { searchParams: Promise<{ dia?: string | string[] }> }) {
  const me = await currentMember();
  if (!me) {
    return (
      <>
        <Placa>O app da viagem.</Placa>
        <main className="mx-auto max-w-lg space-y-6 px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
          <LoginForm />
          <p className="text-tinta-suave">Primeira vez aqui? Abre o link de convite que mandaram no grupo e cria a sua senha.</p>
        </main>
      </>
    );
  }

  const db = await getDb();
  const now = today();
  const [events, items, open, query] = await Promise.all([listEvents(db), listItems(db, now, me.id), currentPurchase(db, now, me.id), searchParams]);
  // Abriu o app no meio do mercado: vai direto, sem piscar esta tela. O resto está em components/aqui.tsx.
  if (open?.mine && !open.stale && !query.dia && (await headers()).get("sec-fetch-dest") === "document") redirect(`/compras/${open.id}`);
  const time = clock();
  const days = tripDays(events.map((e) => e.day), now);
  const day = pickDay(days, query.dia, now);
  const plan = events.filter((e) => e.day === day);
  const past = (e: Event) => day < now || (day === now && e.time !== null && e.time < time);
  // Com hora marcada, o destaque é o que vem a seguir. Sem hora, é o dia inteiro.
  const next = day === now ? plan.find((e) => e.time !== null && !past(e)) : undefined;
  const big = next ? [next] : plan.filter((e) => e.time === null);
  const rest = plan.filter((e) => !big.includes(e));
  const ahead = days.filter((d) => d > day).map((d) => ({ day: d, titles: events.filter((e) => e.day === d).map((e) => e.title) })).filter((d) => d.titles.length);
  const missing = items.filter((item) => item.missing !== 0).length;

  const distance = daysBetween(now, day);
  const when = next ? `A seguir, ${until(next.time!, time)}` : distance === 0 ? `Hoje, ${longDate(day)}` : distance === 1 ? `Amanhã, ${longDate(day)}` : longDate(day);

  return (
    <Tela section="hoje">
      <Atualizar seconds={60} />
      <h1 className="sr-only">Programação</h1>
      <Regua days={days} day={day} path="/" />
      <section aria-label={when} className="na-tinta mt-3 border-y-6 border-etiqueta bg-secao px-5 pt-4.5 pb-5 text-white">
        <p className="font-semibold first-letter:uppercase">{when}</p>
        {big.length === 0 && <p className="letreiro mt-2.5 text-[2.75rem]">{plan.length ? "TEM HORA MARCADA" : "DIA LIVRE"}</p>}
        <ul className="mt-1">
          {big.map((event) => (
            <li key={event.id} className="py-1">
              <span className={`letreiro block break-words uppercase ${big.length === 1 && event.title.length <= 12 ? "text-[3.5rem]" : big.length <= 3 && event.title.length <= 16 ? "text-[2.625rem]" : "text-[2rem]"}`}>{event.title}</span>
              {(event.time || event.note) && (
                <span className="mt-2 flex items-center gap-3.5">
                  {event.time && <span className="letreiro rounded-xs bg-etiqueta px-3 pt-2 pb-2.5 text-[2.25rem] text-tinta">{shortTime(event.time)}</span>}
                  {event.note && <span className="text-lg leading-snug font-semibold">{event.note}</span>}
                </span>
              )}
            </li>
          ))}
        </ul>
        {/* Só no dia de hoje, e só pra quem não está no mercado: esse já tem o "Voltar pra compra" no pé. */}
        {day === now && !open?.mine && (
          <Link href="/lista" className="botao mt-3.5 bg-lista text-white">
            <ShoppingBasketIcon aria-hidden="true" className="size-5" />
            {open && missing ? `Compra aberta, ${missing === 1 ? "falta 1" : `faltam ${missing}`}` : "Abrir a lista"}
          </Link>
        )}
      </section>
      <ul className="pt-3 empty:hidden">
        {rest.map((event) => {
          const done = past(event);
          return (
            <li key={event.id} className="flex min-h-16 items-center gap-3.5 px-5">
              {done ? (
                <span className="flex w-16.5 shrink-0 justify-center"><Certo className="text-secao" /></span>
              ) : event.time ? (
                <Etiqueta>{shortTime(event.time)}</Etiqueta>
              ) : (
                <span className="flex w-16.5 shrink-0 justify-center"><span className="size-3.5 rounded-xs bg-etiqueta" /></span>
              )}
              <span className="min-w-0 flex-1 py-1.5">
                <span className={`block text-lg leading-tight font-semibold break-words ${done ? "text-tinta-suave" : ""}`}>{event.title}</span>
                {event.note && <span className="block text-[0.9375rem] text-tinta-suave">{event.note}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {ahead.length > 0 && (
        <section className="px-5 pt-5">
          <h2 className="font-bold">Depois</h2>
          <ul className="mt-1.5 divide-y divide-linha border-y border-linha">
            {ahead.map((d) => (
              <li key={d.day}>
                <Link href={`/?dia=${d.day}`} replace className="flex min-h-15 items-center gap-3.5 py-2">
                  <Etiqueta unit={weekday(d.day)}>{dayNumber(d.day)}</Etiqueta>
                  <span className="min-w-0 text-lg leading-tight font-semibold break-words">{d.titles.join(", ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Tela>
  );
}
