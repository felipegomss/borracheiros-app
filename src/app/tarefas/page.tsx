import type { Metadata } from "next";
import { PlusIcon } from "lucide-react";
import { submitTask, toggleTask } from "@/app/plan-actions";
import { Atualizar } from "@/components/atualizar";
import { Campo } from "@/components/campos";
import { Folha } from "@/components/folha";
import { Regua } from "@/components/regua";
import { Acoes, Certo, Tela } from "@/components/tela";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { pickDay, today, tripDays, type Day } from "@/lib/dates";
import { listMembers } from "@/lib/members";
import { listEvents, listTasks, type Task } from "@/lib/plans";

export const metadata: Metadata = { title: "Tarefas" };

type Person = { id: string; name: string };

function TaskFields({ task, day, people }: { task?: Task; day: Day; people: Person[] }) {
  return (
    <>
      {task && <input type="hidden" name="id" value={task.id} />}
      <Campo label="O que precisa fazer" name="titulo" required maxLength={80} autoComplete="off" autoFocus={!task} defaultValue={task?.title} />
      <Campo label="Dia" name="dia" type="date" required defaultValue={task?.day ?? day} />
      <fieldset>
        <legend className="font-semibold">Quem faz</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {people.map((p) => (
            <label key={p.id} className="flex min-h-12 items-center rounded-md border border-borda bg-white px-4 font-semibold has-checked:border-secao has-checked:bg-secao has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2">
              <input type="checkbox" name="quem" value={p.id} defaultChecked={task?.people.some((q) => q.id === p.id)} className="sr-only" />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ dia?: string | string[] }> }) {
  const me = await requireMember();
  const db = await getDb();
  const [tasks, events, people, query] = await Promise.all([listTasks(db), listEvents(db), listMembers(db), searchParams]);
  const now = today();
  const days = tripDays([...tasks, ...events].map((t) => t.day), now);
  const day = pickDay(days, query.dia, now);
  const mine = (t: Task) => t.people.some((p) => p.id === me.id);
  const list = tasks.filter((t) => t.day === day).sort((a, b) => Number(mine(b)) - Number(mine(a)));
  const done = list.filter((t) => t.done);
  const todo = list.filter((t) => !t.done);
  const names = (t: Task) => t.people.map((p) => (p.id === me.id ? "você" : p.name)).join(" e ") || "ninguém ainda";

  const row = (task: Task, box: React.ReactNode, tone: string) => (
    <li key={task.id} className="flex">
      <form action={toggleTask} className="flex">
        <input type="hidden" name="id" value={task.id} />
        <button name="feita" value={task.done ? "0" : "1"} aria-label={task.done ? `Desmarcar ${task.title}` : `Feito: ${task.title}`} className="flex min-h-14.5 w-15 items-center justify-center pl-2">
          {box}
        </button>
      </form>
      <Folha
        title="Mudar tarefa"
        action={submitTask}
        submit="Salvar"
        remove="Apagar tarefa"
        triggerClass="flex min-h-14.5 min-w-0 flex-1 items-center gap-3 pr-5 pl-1 text-left"
        trigger={
          <>
            <span className="min-w-0 flex-1 py-1.5 text-lg leading-tight font-semibold break-words">{task.title}</span>
            <span className={`max-w-[42%] shrink-0 text-right ${mine(task) ? tone : ""}`}>{names(task)}</span>
          </>
        }
      >
        <TaskFields task={task} day={day} people={people} />
      </Folha>
    </li>
  );

  return (
    <Tela
      section="tarefas"
      band={
        <>
          {done.length > 0 && (
            <section aria-label="Feito" className="max-h-[36dvh] overflow-y-auto pt-4">
              <h2 className="letreiro px-5 text-[1.375rem] tracking-wide">FEITO</h2>
              <ul>{done.map((t) => row(t, <Certo />, "font-bold"))}</ul>
            </section>
          )}
          <Acoes>
            <Folha title="Nova tarefa" action={submitTask} submit="Criar tarefa" triggerClass="botao botao-cal flex-1" trigger={<><PlusIcon aria-hidden="true" className="size-5" />Tarefa</>}>
              <TaskFields day={day} people={people} />
            </Folha>
          </Acoes>
        </>
      }
    >
      <Atualizar />
      <Regua days={days} day={day} path="/tarefas" />
      <h1 className="letreiro px-5 pt-4.5 pb-3 text-[3rem] text-secao">TAREFAS</h1>
      {todo.length === 0 && <p className="border-t border-linha px-5 py-4 text-lg">{done.length ? "Tudo feito por aqui." : "Nenhuma tarefa pra esse dia."}</p>}
      <ul className="divide-y divide-linha border-t border-linha empty:hidden">
        {todo.map((t) => row(t, <span className="size-7 rounded-sm border-2 border-borda bg-white" />, "rounded-xs bg-etiqueta px-2 py-1.5 leading-tight font-bold"))}
      </ul>
    </Tela>
  );
}
