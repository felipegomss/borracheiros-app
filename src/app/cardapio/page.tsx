import type { Metadata } from "next";
import { Atualizar } from "@/components/atualizar";
import { Tela } from "@/components/tela";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { listMeals } from "@/lib/plans";

export const metadata: Metadata = { title: "Cardápio" };

/** Letra de muro: nome curto ocupa a parede, nome comprido encolhe pra caber. */
const size = (dish: string) => {
  const longest = Math.max(...dish.split(" ").map((word) => word.length));
  return longest <= 8 && dish.length <= 12 ? "text-[3.5rem]" : longest <= 11 ? "text-[2.75rem]" : "text-[2.125rem]";
};

export default async function MenuPage() {
  await requireMember();
  const meals = await listMeals(await getDb());

  return (
    <Tela section="cardapio">
      <Atualizar seconds={60} />
      <h1 className="letreiro px-5 pt-5 pb-4 text-[2.875rem] text-secao">CARDÁPIO</h1>
      {meals.length === 0 && <p className="px-5 text-lg">Nenhum prato ainda.</p>}
      <ul className="na-tinta border-y-6 border-etiqueta bg-secao px-5 py-2 text-white empty:hidden">
        {meals.map((meal) => (
          <li key={meal.id} className="border-white/35 py-3.5 not-first:border-t-2">
            <span className={`letreiro block break-words uppercase ${size(meal.dish)}`}>{meal.dish}</span>
            {meal.note && <span className="mt-1.5 block text-lg leading-snug font-semibold text-etiqueta">{meal.note}</span>}
          </li>
        ))}
      </ul>
    </Tela>
  );
}
