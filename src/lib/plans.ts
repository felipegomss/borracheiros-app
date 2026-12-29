import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { events, meals, members, taskMembers, tasks } from "@/db/schema";

// Programação, cardápio e tarefas são só de olhar no app. Mudança entra pela variável
// DADOS_INICIAIS (scripts/migrate.mjs).

/** Programação do dia: primeiro o que não tem hora, depois na ordem do relógio. */
export const listEvents = (db: Db) =>
  db.select().from(events).orderBy(asc(events.day), sql`${events.time} asc nulls first`, asc(events.createdAt));

export const listMeals = (db: Db) => db.select().from(meals).orderBy(asc(meals.createdAt), asc(meals.dish));

export type Task = { id: string; title: string; notes: string[]; people: { id: string; name: string }[] };

export async function listTasks(db: Db): Promise<Task[]> {
  const [all, people] = await Promise.all([
    db.select().from(tasks).orderBy(asc(tasks.createdAt), asc(tasks.title)),
    db
      .select({ taskId: taskMembers.taskId, id: members.id, name: members.name, nick: members.nick })
      .from(taskMembers)
      .innerJoin(members, eq(members.id, taskMembers.memberId))
      .orderBy(asc(members.name)),
  ]);
  return all.map(({ id, title, note }) => ({
    id, title, notes: note?.split("\n") ?? [],
    people: people.filter((p) => p.taskId === id).map(({ id, name, nick }) => ({ id, name: nick ?? name })),
  }));
}
