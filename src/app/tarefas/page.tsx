import type { Metadata } from "next";
import { PlusIcon } from "lucide-react";
import { submitTask, toggleTask, volunteer } from "@/app/plan-actions";
import { Atualizar } from "@/components/atualizar";
import { Campo } from "@/components/campos";
import { Folha } from "@/components/folha";
import { Acoes, Certo, Tela } from "@/components/tela";
import { getDb } from "@/db";
import { requireMember } from "@/lib/auth";
import { listMembers } from "@/lib/members";
import { firstName, names } from "@/lib/nomes";
import { listTasks, type Task } from "@/lib/plans";

export const metadata: Metadata = { title: "Tarefas" };

type Person = { id: string; name: string };

function TaskFields({ task, people }: { task?: Task; people: Person[] }) {
  return (
    <>
      {task && <input type="hidden" name="id" value={task.id} />}
      <Campo label="O que precisa fazer" name="titulo" required maxLength={80} autoComplete="off" autoFocus={!task} defaultValue={task?.title} />
      <fieldset>
        <legend className="font-semibold">Quem faz</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {people.map((p) => (
            <label key={p.id} className="flex min-h-12 items-center rounded-md border border-borda bg-white px-4 font-semibold has-checked:border-secao has-checked:bg-secao has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2">
              <input type="checkbox" name="quem" value={p.id} defaultChecked={task?.people.some((q) => q.id === p.id)} className="sr-only" />
              {firstName(p.name)}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

export default async function TasksPage() {
  const me = await requireMember();
  const db = await getDb();
  const [tasks, people] = await Promise.all([listTasks(db), listMembers(db)]);
  const mine = (t: Task) => t.people.some((p) => p.id === me.id);
  const list = [...tasks].sort((a, b) => Number(mine(b)) - Number(mine(a)));
  const done = list.filter((t) => t.done);
  const todo = list.filter((t) => !t.done && t.people.length > 0);
  const free = list.filter((t) => !t.done && t.people.length === 0);
  /** Quem mais faz, além de mim. */
  const others = (t: Task) => names(t.people.filter((p) => p.id !== me.id).map((p) => p.name));

  const row = (task: Task, box: React.ReactNode) => (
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
            <span className="min-w-0 flex-1 py-3 text-xl leading-snug font-semibold break-words">
              <span className={mine(task) && !task.done ? "pincelada font-bold" : ""}>{task.title}</span>
              {others(task) && <span className="mt-0.5 block text-base font-medium">{mine(task) ? `com ${others(task)}` : others(task)}</span>}
            </span>
            {mine(task) && <span className="shrink-0 rounded-xs bg-etiqueta px-2 py-1.5 leading-none font-bold text-tinta">você</span>}
          </>
        }
      >
        <TaskFields task={task} people={people} />
      </Folha>
      {!task.done && task.people.length === 0 && (
        <form action={volunteer} className="flex items-center pr-5">
          <input type="hidden" name="id" value={task.id} />
          <button aria-label={`Eu faço: ${task.title}`} className="min-h-12 rounded-md bg-secao px-4 font-bold text-white active:translate-y-px">Eu faço</button>
        </form>
      )}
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
              <ul>{done.map((t) => row(t, <Certo />))}</ul>
            </section>
          )}
          <Acoes>
            <Folha title="Nova tarefa" action={submitTask} submit="Criar tarefa" triggerClass="botao botao-cal flex-1" trigger={<><PlusIcon aria-hidden="true" className="size-5" />Tarefa</>}>
              <TaskFields people={people} />
            </Folha>
          </Acoes>
        </>
      }
    >
      <Atualizar />
      <h1 className="letreiro px-5 pt-5 pb-4 text-[2.875rem] text-secao">TAREFAS</h1>
      {todo.length + free.length === 0 && <p className="border-t border-linha px-5 py-4 text-lg">{done.length ? "Tudo feito por aqui." : "Nenhuma tarefa ainda. Põe a primeira e escolhe quem faz."}</p>}
      <ul className="divide-y divide-linha border-t border-linha empty:hidden">
        {todo.map((t) => row(t, <span className="size-7 rounded-sm border-2 border-borda bg-white" />))}
      </ul>
      {free.length > 0 && (
        <section>
          <h2 className="letreiro px-5 pt-7 pb-3 text-[1.625rem] text-secao">À DISPOSIÇÃO</h2>
          <ul className="divide-y divide-linha border-y border-linha">
            {free.map((t) => row(t, <span className="size-7 rounded-sm border-2 border-borda bg-white" />))}
          </ul>
        </section>
      )}
    </Tela>
  );
}
