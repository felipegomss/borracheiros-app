import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { createLocalDb } from "@/db/local";
import { addDays, clock, isDay, longDate, pickDay, shortTime, today, tripDays, until, weekday } from "@/lib/dates";
import { listEvents, listMeals, listTasks, markTask, removeTask, saveEvent, saveMeal, saveTask, takeTask } from "@/lib/plans";
import { parseQuantity, quantityLabel } from "@/lib/units";
import { join } from "./helpers";

const DAY = "2026-12-30";

describe("datas", () => {
  it("vira o dia no fuso da viagem, não no do servidor", () => {
    const late = new Date("2026-12-31T02:30:00Z");
    expect(today(late)).toBe(DAY);
    expect(clock(late)).toBe("23:30");
    expect(clock(new Date("2026-12-31T03:05:00Z"))).toBe("00:05");
  });
  it("escreve do jeito que se fala", () => {
    expect([weekday(DAY), longDate(DAY), shortTime("09:00"), shortTime("20:30")]).toEqual(["qua", "quarta-feira, 30/12", "9h", "20h30"]);
    expect([until("11:00", "10:20"), until("11:00", "09:00"), until("11:05", "09:00"), until("09:00", "09:00")])
      .toEqual(["daqui a 40 min", "daqui a 2h", "daqui a 2h05", "agora"]);
  });
  it("recusa dia que não existe", () => {
    expect(["2026-02-30", "2026-13-01", "30/12/2026", "", null].some(isDay)).toBe(false);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("a régua abre em hoje durante a viagem e no primeiro dia antes dela", () => {
    const trip = ["2027-01-02", "2027-01-04", "2027-01-02"];
    expect(tripDays(trip, "2026-12-01")).toEqual(["2027-01-02", "2027-01-03", "2027-01-04"]);
    expect(tripDays(["2026-12-30", "2028-01-01"], DAY)).toEqual(["2026-12-30", "2028-01-01"]);
    expect(pickDay(tripDays(trip, DAY), undefined, DAY)).toBe("2027-01-02");
    expect(pickDay(tripDays(trip, "2027-02-01"), undefined, "2027-02-01")).toBe("2027-01-04");
    expect(pickDay(tripDays([], DAY), "lixo", DAY)).toBe(DAY);
  });
});

describe("quantidades", () => {
  it("lê vírgula, arredonda e recusa o que não presta", () => {
    expect(["1,5", "2", "0.333"].map(parseQuantity)).toEqual([1.5, 2, 0.33]);
    expect(["", "0", "-1", "abc", "0,001", "99999", null].map(parseQuantity)).toEqual(Array(7).fill(null));
    expect([quantityLabel(1, "saco"), quantityLabel(4, "saco"), quantityLabel(1.5, "kg")]).toEqual(["1 saco", "4 sacos", "1,5 kg"]);
  });
});

describe("programação, cardápio e tarefas", () => {
  let db: Db;
  let ids: string[];
  beforeEach(async () => {
    db = await createLocalDb();
    ids = await join(db, "Ana", "Beto");
  });

  it("programação sai em ordem, com o que não tem hora primeiro", async () => {
    for (const [time, title] of [["20:30", "Jantar"], [null, "Levar protetor"], ["09:00", "Café"]] as const) {
      await saveEvent(db, ids[0]!, { day: DAY, time, title, note: null });
    }
    const list = await listEvents(db);
    expect(list.map((e) => e.title)).toEqual(["Levar protetor", "Café", "Jantar"]);
    await saveEvent(db, ids[1]!, { day: "2026-12-31", time: "10:00", title: "Café", note: "tarde" }, list[1]!.id);
    expect((await listEvents(db)).at(-1)).toMatchObject({ day: "2026-12-31", note: "tarde" });
  });

  it("cardápio fica na ordem em que os pratos entraram", async () => {
    for (const dish of ["Risoto", "Cuscuz"]) await saveMeal(db, ids[0]!, { dish, note: null });
    const [first] = await listMeals(db);
    await saveMeal(db, ids[1]!, { dish: "Risoto de limão", note: "sem queijo" }, first!.id);
    expect((await listMeals(db)).map((m) => m.dish)).toEqual(["Risoto de limão", "Cuscuz"]);
  });

  it("tarefa pode ter várias pessoas, troca de dono e desmarca", async () => {
    await saveTask(db, ids[0]!, { title: "Gelo", memberIds: [...ids, "00000000-0000-4000-8000-000000000000"] });
    const [task] = await listTasks(db);
    expect(task!.people.map((p) => p.name)).toEqual(["Ana", "Beto"]);
    await saveTask(db, ids[0]!, { title: "Gelo", memberIds: [ids[1]!] }, task!.id);
    await markTask(db, ids[0]!, task!.id, true);
    expect((await listTasks(db))[0]).toMatchObject({ done: true, people: [{ name: "Beto" }] });
    await markTask(db, ids[0]!, task!.id, false);
    expect((await listTasks(db))[0]!.done).toBe(false);
    await removeTask(db, task!.id);
    await saveTask(db, ids[0]!, { title: "Louça", memberIds: [] });
    const [free] = await listTasks(db);
    expect(free!.people).toEqual([]);
    await Promise.all(ids.map((who) => takeTask(db, who, free!.id)));
    expect((await listTasks(db))[0]!.people).toHaveLength(1);
    await removeTask(db, free!.id);
    expect(await listTasks(db)).toEqual([]);
  });
});
