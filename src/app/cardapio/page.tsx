import type { Metadata } from "next";
import { PlusIcon } from "lucide-react";
import { submitMeal } from "@/app/plan-actions";
import { Atualizar } from "@/components/atualizar";
import { Campo } from "@/components/campos";
import { Folha } from "@/components/folha";
import { Acoes, Tela } from "@/components/tela";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { listMeals } from "@/lib/plans";

export const metadata: Metadata = { title: "Cardápio" };

type Meal = Awaited<ReturnType<typeof listMeals>>[number];

function MealFields({ meal }: { meal?: Meal }) {
  return (
    <>
      {meal && <input type="hidden" name="id" value={meal.id} />}
      <Campo label="Prato" name="prato" required maxLength={60} autoComplete="off" autoFocus={!meal} defaultValue={meal?.dish} />
      <Campo label="Detalhe" hint="(se precisar)" name="nota" maxLength={120} autoComplete="off" defaultValue={meal?.note ?? ""} />
    </>
  );
}

/** Letra de muro: nome curto ocupa a parede, nome comprido encolhe pra caber. */
const size = (dish: string) => {
  const longest = Math.max(...dish.split(" ").map((word) => word.length));
  return longest <= 8 && dish.length <= 12 ? "text-[3.5rem]" : longest <= 11 ? "text-[2.75rem]" : "text-[2.125rem]";
};

export default async function MenuPage() {
  await requireMember();
  const meals = await listMeals(await getDb());

  return (
    <Tela
      section="cardapio"
      band={
        <Acoes>
          <Folha title="Novo prato" action={submitMeal} submit="Pôr no cardápio" triggerClass="botao botao-cal flex-1" trigger={<><PlusIcon aria-hidden="true" className="size-5" />Prato</>}>
            <MealFields />
          </Folha>
        </Acoes>
      }
    >
      <Atualizar seconds={60} />
      <h1 className="letreiro px-5 pt-5 pb-4 text-[2.875rem] text-secao">CARDÁPIO</h1>
      {meals.length === 0 && <p className="px-5 text-lg">Nenhum prato ainda. O que vocês querem comer?</p>}
      <ul className="na-tinta border-y-6 border-etiqueta bg-secao px-5 py-2 text-white empty:hidden">
        {meals.map((meal) => (
          <li key={meal.id} className="border-white/35 not-first:border-t-2">
            <Folha
              title="Mudar prato"
              action={submitMeal}
              submit="Salvar"
              remove="Tirar do cardápio"
              triggerClass="block w-full py-3.5 text-left active:opacity-80"
              trigger={
                <>
                  <span className={`letreiro block break-words uppercase ${size(meal.dish)}`}>{meal.dish}</span>
                  {meal.note && <span className="mt-1.5 block text-lg leading-snug font-semibold text-etiqueta">{meal.note}</span>}
                </>
              }
            >
              <MealFields meal={meal} />
            </Folha>
          </li>
        ))}
      </ul>
    </Tela>
  );
}
