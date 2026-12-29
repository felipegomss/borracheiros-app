import type { Metadata } from "next";
import { PlusIcon } from "lucide-react";
import { submitMeal } from "@/app/plan-actions";
import { Atualizar } from "@/components/atualizar";
import { Campo, Selecao } from "@/components/campos";
import { Folha } from "@/components/folha";
import { Regua } from "@/components/regua";
import { Acoes, Tela } from "@/components/tela";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { addDays, pickDay, today, tripDays, type Day } from "@/lib/dates";
import { listEvents, listMeals, SLOTS } from "@/lib/plans";

export const metadata: Metadata = { title: "Cardápio" };

type Meal = Awaited<ReturnType<typeof listMeals>>[number];

function MealFields({ meal, day }: { meal?: Meal; day: Day }) {
  return (
    <>
      {meal && <input type="hidden" name="id" value={meal.id} />}
      <Campo label="O que vão comer" name="prato" required maxLength={60} autoComplete="off" autoFocus={!meal} defaultValue={meal?.dish} />
      <div className="flex gap-3">
        <Selecao label="Refeição" name="refeicao" defaultValue={meal?.slot ?? ""}>
          <option value="">Qualquer</option>
          {Object.entries(SLOTS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </Selecao>
        <Campo label="Dia" hint="(ou sem dia)" name="dia" type="date" defaultValue={meal ? (meal.day ?? "") : day} />
      </div>
      <Campo label="Detalhe" hint="(se precisar)" name="nota" maxLength={120} autoComplete="off" defaultValue={meal?.note ?? ""} />
    </>
  );
}

export default async function MenuPage({ searchParams }: { searchParams: Promise<{ dia?: string | string[] }> }) {
  await requireMember();
  const db = await getDb();
  const [meals, events, query] = await Promise.all([listMeals(db), listEvents(db), searchParams]);
  const now = today();
  const days = tripDays([...meals, ...events].flatMap((m) => m.day ?? []), now);
  const day = pickDay(days, query.dia, now);
  const menu = meals.filter((m) => m.day === day);
  const loose = meals.filter((m) => m.day === null);
  const tomorrow = meals.filter((m) => m.day === addDays(day, 1)).map((m) => m.dish);

  return (
    <Tela
      section="cardapio"
      band={
        <>
          {tomorrow.length > 0 && <p className="px-5 pt-4 font-semibold">{day === now ? "Amanhã" : "No dia seguinte"}: {tomorrow.join(", ")}</p>}
          <Acoes>
            <Folha title="Nova refeição" action={submitMeal} submit="Pôr no cardápio" triggerClass="botao botao-cal flex-1" trigger={<><PlusIcon aria-hidden="true" className="size-5" />Refeição</>}>
              <MealFields day={day} />
            </Folha>
          </Acoes>
        </>
      }
    >
      <Atualizar seconds={60} />
      <Regua days={days} day={day} path="/cardapio" />
      <h1 className="letreiro px-5 pt-4.5 pb-3 text-[3rem] text-secao">CARDÁPIO</h1>
      {menu.length === 0 && <p className="border-t border-linha px-5 py-4 text-lg">Ninguém decidiu a comida desse dia ainda.</p>}
      <ul>
        {menu.map((meal) => (
          <li key={meal.id} className="mx-5 border-t border-linha">
            <Folha
              title="Mudar refeição"
              action={submitMeal}
              submit="Salvar"
              remove="Tirar do cardápio"
              triggerClass="block w-full py-3.5 text-left active:bg-linha/40"
              trigger={
                <>
                  {meal.slot && <span className="mb-1 block font-semibold text-tinta-suave">{SLOTS[meal.slot]}</span>}
                  <span className="block font-letreiro text-[2rem] leading-[1.1] font-normal break-words">{meal.dish}</span>
                  {meal.note && <span className="mt-1 block text-tinta-suave">{meal.note}</span>}
                </>
              }
            >
              <MealFields meal={meal} day={day} />
            </Folha>
          </li>
        ))}
      </ul>
      {loose.length > 0 && (
        <section className="px-5 pt-6">
          <h2 className="font-bold">Ainda sem dia</h2>
          <ul className="flex flex-wrap gap-2 pt-2.5">
            {loose.map((meal) => (
              <li key={meal.id}>
                <Folha title="Escolher o dia" action={submitMeal} submit="Salvar" remove="Tirar do cardápio" triggerClass="min-h-12 rounded-xs bg-etiqueta px-3.5 py-2 text-left font-letreiro text-lg leading-tight break-words" trigger={meal.dish}>
                  <MealFields meal={meal} day={day} />
                </Folha>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Tela>
  );
}
