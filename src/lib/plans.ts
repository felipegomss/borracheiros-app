import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { events, meals, members, taskMembers, tasks } from "@/db/schema";
import type { Day } from "./dates";

export type EventInput = { day: Day; time: string | null; title: string; note: string | null };
export type MealInput = { dish: string; note: string | null };
export type TaskInput = { title: string; memberIds: string[] };

/** Programação do dia: primeiro o que não tem hora, depois na ordem do relógio. */
export const listEvents = (db: Db) =>
  db.select().from(events).orderBy(asc(events.day), sql`${events.time} asc nulls first`, asc(events.createdAt));

export async function saveEvent(db: Db, memberId: string, input: EventInput, id?: string): Promise<void> {
  if (id) await db.update(events).set(input).where(eq(events.id, id));
  else await db.insert(events).values({ ...input, createdBy: memberId });
}

export const removeEvent = (db: Db, id: string) => db.delete(events).where(eq(events.id, id));

export const listMeals = (db: Db) => db.select().from(meals).orderBy(asc(meals.createdAt), asc(meals.dish));

export async function saveMeal(db: Db, memberId: string, input: MealInput, id?: string): Promise<void> {
  if (id) await db.update(meals).set(input).where(eq(meals.id, id));
  else await db.insert(meals).values({ ...input, createdBy: memberId });
}

export const removeMeal = (db: Db, id: string) => db.delete(meals).where(eq(meals.id, id));

export type Task = { id: string; title: string; done: boolean; people: { id: string; name: string }[] };

export async function listTasks(db: Db): Promise<Task[]> {
  const [all, people] = await Promise.all([
    db.select().from(tasks).orderBy(asc(tasks.createdAt)),
    db
      .select({ taskId: taskMembers.taskId, id: members.id, name: members.name })
      .from(taskMembers)
      .innerJoin(members, eq(members.id, taskMembers.memberId))
      .orderBy(asc(members.name)),
  ]);
  return all.map(({ id, title, doneAt }) => ({
    id, title,
    done: doneAt !== null,
    people: people.filter((p) => p.taskId === id).map(({ id, name }) => ({ id, name })),
  }));
}

export async function saveTask(db: Db, memberId: string, input: TaskInput, id?: string): Promise<void> {
  const { memberIds, ...fields } = input;
  await db.transaction(async (tx) => {
    let taskId = id;
    if (taskId) {
      const [row] = await tx.update(tasks).set(fields).where(eq(tasks.id, taskId)).returning({ id: tasks.id });
      if (!row) return;
      await tx.delete(taskMembers).where(eq(taskMembers.taskId, taskId));
    } else {
      const [row] = await tx.insert(tasks).values({ ...fields, createdBy: memberId }).returning({ id: tasks.id });
      taskId = row!.id;
    }
    if (memberIds.length === 0) return;
    const known = await tx.select({ id: members.id }).from(members).where(inArray(members.id, memberIds));
    if (known.length) await tx.insert(taskMembers).values(known.map((m) => ({ taskId: taskId!, memberId: m.id })));
  });
}

/** Assume uma tarefa que está à disposição. Se dois tocam juntos, fica quem chegou primeiro. */
export async function takeTask(db: Db, memberId: string, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [task] = await tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, id)).for("update");
    const [taken] = await tx.select().from(taskMembers).where(eq(taskMembers.taskId, id)).limit(1);
    if (task && !taken) await tx.insert(taskMembers).values({ taskId: id, memberId });
  });
}

export async function markTask(db: Db, memberId: string, id: string, done: boolean): Promise<void> {
  // Quem marcou primeiro fica: duas pessoas tocando juntas não trocam o nome.
  if (done) await db.update(tasks).set({ doneAt: new Date(), doneBy: memberId }).where(and(eq(tasks.id, id), isNull(tasks.doneAt)));
  else await db.update(tasks).set({ doneAt: null, doneBy: null }).where(eq(tasks.id, id));
}

export const removeTask = (db: Db, id: string) => db.delete(tasks).where(eq(tasks.id, id));
