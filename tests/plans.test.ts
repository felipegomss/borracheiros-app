import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { createLocalDb } from "@/db/local";
import { addDays, clock, isDay, longDate, pickDay, shortTime, today, tripDays, until, weekday } from "@/lib/dates";
import { events, meals, members, taskMembers, tasks } from "@/db/schema";
import { listEvents, listMeals, listTasks } from "@/lib/plans";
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
    await db.insert(events).values([["20:30", "Jantar"], [null, "Levar protetor"], ["09:00", "Café"]].map(([time, title]) => ({ day: DAY, time, title: title! })));
    expect((await listEvents(db)).map((e) => e.title)).toEqual(["Levar protetor", "Café", "Jantar"]);
  });

  it("cardápio sai na ordem em que os pratos entraram", async () => {
    await db.insert(meals).values(["Cuscuz", "Risoto"].map((dish, i) => ({ dish, createdAt: new Date(2026, 11, 29, 12, 1 - i) })));
    expect((await listMeals(db)).map((m) => m.dish)).toEqual(["Risoto", "Cuscuz"]);
  });

  it("tarefa pode ter várias pessoas, ou nenhuma", async () => {
    const made = await db.insert(tasks).values([{ title: "Gelo", note: "Dois sacos\nO pessoal ajuda" }, { title: "Louça" }]).returning();
    await db.insert(taskMembers).values(ids.map((memberId) => ({ taskId: made[0]!.id, memberId })));
    await db.update(members).set({ nick: "Betão" }).where(eq(members.id, ids[1]!));
    expect((await listTasks(db))[0]!.notes).toEqual(["Dois sacos", "O pessoal ajuda"]);
    expect((await listTasks(db)).map((t) => [t.title, t.people.map((p) => p.name)])).toEqual([["Gelo", ["Ana", "Betão"]], ["Louça", []]]);
  });
});
