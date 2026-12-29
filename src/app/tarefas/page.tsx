import type { Metadata } from "next";
import { Atualizar } from "@/components/atualizar";
import { Tela } from "@/components/tela";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { names } from "@/lib/nomes";
import { listTasks } from "@/lib/plans";

export const metadata: Metadata = { title: "Tarefas" };

/** Quadro só de olhar: quem faz o quê. As suas vêm primeiro, com a passada de pincel. */
export default async function TasksPage() {
  const me = await requireMember();
  const all = (await listTasks(await getDb())).map((task) => ({
    ...task,
    mine: task.people.some((p) => p.id === me.id),
    others: names(task.people.filter((p) => p.id !== me.id).map((p) => p.name)),
  }));
  const taken = all.filter((t) => t.people.length > 0).sort((a, b) => Number(b.mine) - Number(a.mine));
  const free = all.filter((t) => t.people.length === 0);

  return (
    <Tela section="tarefas">
      <Atualizar seconds={60} />
      <h1 className="letreiro px-5 pt-5 pb-4 text-[2.875rem] text-secao">TAREFAS</h1>
      {all.length === 0 && <p className="px-5 text-lg">Nenhuma tarefa ainda.</p>}
      <ul className="mx-5 divide-y divide-linha border-y border-linha empty:hidden">
        {taken.map((task) => (
          <li key={task.id} className="flex items-center gap-3 py-3.5">
            <span className="min-w-0 flex-1">
              <span className="block text-[1.375rem] leading-snug font-semibold break-words">
                <span className={task.mine ? "pincelada font-bold" : ""}>{task.title}</span>
              </span>
              {task.notes.map((note) => <span key={note} className="mt-1 block text-tinta-suave">{note}</span>)}
              {task.others && <span className="mt-1 block text-lg font-semibold">{task.mine ? `com ${task.others}` : task.others}</span>}
            </span>
            {task.mine && <span className="shrink-0 rounded-xs bg-secao px-2.5 py-2 leading-none font-bold text-white">você</span>}
          </li>
        ))}
      </ul>
      {free.length > 0 && (
        <section className="na-tinta mt-7 border-y-6 border-etiqueta bg-secao px-5 pt-4.5 pb-3 text-white">
          <h2 className="font-semibold">À disposição, quem quiser faz</h2>
          <ul className="mt-1.5">
            {free.map((task) => (
              <li key={task.id} className="letreiro border-white/35 py-3 text-[2.125rem] break-words uppercase not-first:border-t-2">{task.title}</li>
            ))}
          </ul>
        </section>
      )}
      {all.length > 0 && <p className="letreiro px-5 pt-8 text-[clamp(2.5rem,13.5vw,4.25rem)] text-secao"><span className="pincelada">COLABORARÁS!</span></p>}
    </Tela>
  );
}
