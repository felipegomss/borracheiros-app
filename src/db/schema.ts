import {
  type AnyPgColumn, bigint, bigserial, boolean, date, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/** Quem faz parte do grupo. A lista vem de fora do código (src/db/grupo.mjs); ninguém se cadastra pelo app. */
export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** Como o grupo chama, numa palavra só. Aparece onde o nome inteiro não faz falta; nas contas vai o nome. */
    nick: text("nick"),
    /** Quem representa o casal, igual nos dois. Vazio = acerta sozinho. Só junta na hora do acerto, e recebe quem pagou (lib/casal.ts). */
    settlesWith: uuid("settles_with").references((): AnyPgColumn => members.id),
    /** Pode zerar a senha dos outros. */
    isAdmin: boolean("is_admin").notNull().default(false),
    /** Vazio = ainda não criou a senha, ou ela foi zerada. */
    passwordHash: text("password_hash"),
    passwordSetAt: timestamp("password_set_at", { withTimezone: true }),
    failedLogins: integer("failed_logins").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("members_name_unique").on(sql`lower(${t.name})`)],
);

/** Um registro por aparelho. Guarda só o hash do token que fica no cookie. */
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_member_idx").on(t.memberId)],
);

/**
 * Aparelho que quer aviso das contas. Preso à sessão: quem sai, troca de nome ou
 * tem a senha zerada para de receber na hora, sem ninguém lembrar de desligar.
 */
export const noticeDevices = pgTable("notice_devices", {
  session: text("session").primaryKey().references(() => sessions.tokenHash, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Resposta do serviço de avisos ao último envio, pra saber por que um celular não recebe. 201 = aceito. */
  lastStatus: integer("last_status"),
  lastReason: text("last_reason"),
  lastAt: timestamp("last_at", { withTimezone: true }),
});

/** O par de chaves que assina os avisos. Uma linha só, criada pelo próprio app na primeira vez (lib/avisos.ts). */
export const noticeKeys = pgTable("notice_keys", {
  id: integer("id").primaryKey().default(1),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
});

const id = () => uuid("id").primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at("created_at").notNull().defaultNow();
/** Vazio = veio dos cartazes do grupo, antes de alguém entrar no app. */
const createdBy = () => uuid("created_by").references(() => members.id);
const member = (name: string) => uuid(name).notNull().references(() => members.id);
const amount = () => numeric("quantity", { precision: 9, scale: 2, mode: "number" });

/** Lista base: o que o grupo precisa, com quanto ao todo quando alguém souber. Tirar da lista só arquiva, pra não mexer nas compras guardadas. */
/** Setores do mercado, na ordem em que a lista mostra. */
export const sectors = pgTable("sectors", { name: text("name").primaryKey(), position: integer("position").notNull() });

export const items = pgTable(
  "items",
  {
    id: id(),
    name: text("name").notNull(),
    quantity: amount(),
    unit: text("unit"),
    /** Vazio = aparece no fim, em "Outros". */
    sector: text("sector").references(() => sectors.name, { onUpdate: "cascade", onDelete: "set null" }),
    createdBy: createdBy(),
    createdAt: createdAt(),
    archivedAt: at("archived_at"),
  },
  (t) => [uniqueIndex("items_name_unique").on(sql`lower(${t.name})`).where(sql`${t.archivedAt} is null`)],
);

/** Uma ida ao mercado. Pode ter várias no mesmo dia. */
export const purchases = pgTable(
  "purchases",
  {
    id: id(),
    /** Quem abriu. A compra é de todo mundo que está no mercado. */
    memberId: member("member_id"),
    day: date("day", { mode: "string" }).notNull(),
    createdAt: createdAt(),
    closedAt: at("closed_at"),
    closedBy: uuid("closed_by").references(() => members.id),
  },
  (t) => [index("purchases_day_idx").on(t.day)],
);

/** Quem está no mercado em cada compra. `left_at` preenchido = saiu sem fechar. */
export const purchasePeople = pgTable(
  "purchase_people",
  {
    purchaseId: uuid("purchase_id").notNull().references(() => purchases.id, { onDelete: "cascade" }),
    memberId: member("member_id"),
    /** A última vez que entrou, ou que disse que ainda estava lá. */
    joinedAt: at("joined_at").notNull().defaultNow(),
    leftAt: at("left_at"),
  },
  (t) => [primaryKey({ columns: [t.purchaseId, t.memberId] })],
);

/**
 * O que aconteceu com cada item numa compra. Sem linha = ainda não decidiu.
 * Nome e unidade são copiados, então mudar a lista base não reescreve o que já foi comprado.
 * `item_id` vazio = pego fora da lista.
 */
export const purchaseItems = pgTable(
  "purchase_items",
  {
    id: id(),
    purchaseId: uuid("purchase_id").notNull().references(() => purchases.id, { onDelete: "cascade" }),
    itemId: uuid("item_id").references(() => items.id),
    /** Quem pegou ou tirou. Cada um só escreve na própria linha, então dois toques juntos não se apagam. */
    memberId: member("member_id"),
    status: text("status", { enum: ["picked", "skipped"] }).notNull(),
    name: text("name").notNull(),
    quantity: amount(),
    unit: text("unit"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("purchase_items_person_unique").on(t.purchaseId, t.itemId, t.memberId), index("purchase_items_item_idx").on(t.itemId)],
);

/** Programação da viagem. `time` é "HH:MM"; vazio = sem hora marcada. */
export const events = pgTable(
  "events",
  {
    id: id(),
    day: date("day", { mode: "string" }).notNull(),
    time: text("time"),
    title: text("title").notNull(),
    note: text("note"),
    createdBy: createdBy(),
    createdAt: createdAt(),
  },
  (t) => [index("events_day_idx").on(t.day)],
);

/** Cargas vindas da variável DADOS_INICIAIS que já entraram, pra não repetir no próximo deploy. */
export const loads = pgTable("loads", { id: text("id").primaryKey(), createdAt: createdAt() });

/** Cardápio: os pratos da viagem, sem dia marcado. O dia, quando tem, está na programação. */
export const meals = pgTable("meals", {
  id: id(),
  dish: text("dish").notNull(),
  note: text("note"),
  createdBy: createdBy(),
  createdAt: createdAt(),
});

export const tasks = pgTable("tasks", {
  id: id(),
  title: text("title").notNull(),
  /** Observações do cartaz, uma por linha. */
  note: text("note"),
  createdBy: createdBy(),
  createdAt: createdAt(),
});

export const taskMembers = pgTable(
  "task_members",
  {
    taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
    memberId: member("member_id"),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.memberId] })],
);

/** Dinheiro sempre em centavos inteiros. O saldo nunca é guardado: sai daqui e dos pagamentos. */
export const expenses = pgTable("expenses", {
  id: id(),
  description: text("description").notNull(),
  cents: bigint("cents", { mode: "number" }).notNull(),
  paidBy: member("paid_by"),
  split: text("split", { enum: ["equal", "custom"] }).notNull(),
  /** Diz por quem começa o centavo que sobra na divisão igual. */
  turn: integer("turn").notNull(),
  day: date("day", { mode: "string" }).notNull(),
  createdBy: member("created_by"),
  createdAt: createdAt(),
  deletedAt: at("deleted_at"),
});

export const expenseShares = pgTable(
  "expense_shares",
  {
    expenseId: uuid("expense_id").notNull().references(() => expenses.id, { onDelete: "cascade" }),
    memberId: member("member_id"),
    cents: bigint("cents", { mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.expenseId, t.memberId] })],
);

/** O "já paguei". */
export const payments = pgTable("payments", {
  id: id(),
  fromId: member("from_id"),
  toId: member("to_id"),
  cents: bigint("cents", { mode: "number" }).notNull(),
  createdBy: member("created_by"),
  createdAt: createdAt(),
  deletedAt: at("deleted_at"),
});

/**
 * Como era antes de cada mudança num gasto ou pagamento. Só cresce: o banco recusa
 * mudar ou apagar uma linha daqui, e também apagar de vez um gasto ou pagamento
 * (migration 0007). Com `created_by` e `created_at` deles, dá pra refazer tudo (lib/audit.ts).
 */
export const moneyChanges = pgTable(
  "money_changes",
  {
    id: id(),
    /** Ordem em que aconteceram. */
    seq: bigserial("seq", { mode: "number" }).notNull(),
    entityId: uuid("entity_id").notNull(),
    action: text("action", { enum: ["edit", "delete"] }).notNull(),
    before: jsonb("before").notNull(),
    memberId: member("member_id"),
    createdAt: createdAt(),
  },
  (t) => [index("money_changes_entity_idx").on(t.entityId)],
);

/**
 * Chave Pix de cada um. Cada mudança é uma linha nova, com quem fez e quando; vale a mais nova.
 * `key` só fica na que vale: ao trocar ou tirar, a antiga é apagada e sobra o `label`, que não dá pra usar.
 */
export const pixKeys = pgTable(
  "pix_keys",
  {
    seq: bigserial("seq", { mode: "number" }).primaryKey(),
    memberId: member("member_id"),
    kind: text("kind", { enum: ["celular", "email", "cpf", "aleatoria"] }),
    key: text("key"),
    /** Vazio = a pessoa ficou sem chave. */
    label: text("label"),
    setBy: member("set_by"),
    createdAt: createdAt(),
  },
  (t) => [
    index("pix_keys_member_idx").on(t.memberId, t.seq),
    /** Nunca duas valendo pra mesma pessoa. */
    uniqueIndex("pix_keys_one_each").on(t.memberId).where(sql`${t.key} is not null`),
  ],
);

export type Member = typeof members.$inferSelect;
