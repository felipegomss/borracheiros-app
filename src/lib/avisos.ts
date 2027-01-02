import { and, eq, gt, inArray, ne } from "drizzle-orm";
import webpush, { WebPushError } from "web-push";
import { z } from "zod";
import type { Db } from "@/db";
import { expenses, expenseShares, noticeDevices, noticeKeys, payments, sessions } from "@/db/schema";
import { getAudit, type Line, linesOf } from "./audit";
import { walletsOf } from "./casal";
import { listMembers, sessionHash } from "./members";
import { formatReais } from "./split";

/** O que aparece no celular. Avisos com a mesma `tag` se substituem em vez de empilhar. */
export type Notice = { title: string; body: string; url: string; tag: string };
export type Device = { endpoint: string; p256dh: string; auth: string };
type Keys = { publicKey: string; privateKey: string };
/** O que o serviço do celular respondeu. `status` 0 = nem respondeu. */
export type Answer = { status: number; reason?: string };
/** Entrega um aviso. Os testes trocam por um de mentira. */
export type Send = (device: Device, notice: Notice, keys: Keys) => Promise<Answer>;

/** Só os serviços de aviso dos navegadores: o servidor nunca chama um endereço qualquer que alguém mandou. */
const SERVICES = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];

function isService(address: string) {
  const url = URL.parse(address);
  return url?.protocol === "https:" && !url.port && !url.username && SERVICES.some((s) => s.test(url.hostname));
}

const key = z.string().regex(/^[\w-]+=*$/).max(200);
export const deviceSchema = z
  .object({ endpoint: z.string().max(2000).refine(isService), keys: z.object({ p256dh: key, auth: key }) })
  .transform(({ endpoint, keys }): Device => ({ endpoint, ...keys }));

/** As chaves nascem no banco na primeira vez e não passam por mais lugar nenhum. Trocar as chaves desliga todos os aparelhos. */
async function keysOf(db: Db): Promise<Keys> {
  const read = async () => (await db.select().from(noticeKeys).limit(1))[0];
  const found = await read();
  if (found) return found;
  await db.insert(noticeKeys).values(webpush.generateVAPIDKeys()).onConflictDoNothing();
  return (await read())!;
}

/** A metade que o navegador precisa pra aceitar avisos deste app. */
export const publicKey = async (db: Db) => (await keysOf(db)).publicKey;

/**
 * Um registro por sessão. Se o aparelho era de outra pessoa, passa a ser de quem está nele agora.
 * Roda a cada abertura do app, então não mexe na última resposta anotada.
 */
export async function turnOn(db: Db, token: string, device: Device): Promise<void> {
  const session = sessionHash(token);
  await db.transaction(async (tx) => {
    await tx.delete(noticeDevices).where(and(eq(noticeDevices.endpoint, device.endpoint), ne(noticeDevices.session, session)));
    await tx.insert(noticeDevices).values({ session, ...device }).onConflictDoUpdate({ target: noticeDevices.session, set: device });
  });
}

export async function turnOff(db: Db, token: string): Promise<void> {
  await db.delete(noticeDevices).where(eq(noticeDevices.session, sessionHash(token)));
}

const TIMEOUT_MS = 10_000;
const THREE_DAYS_S = 3 * 86_400;

const APP = "https://borracheiros-app.vercel.app";

/**
 * Formato que o iPhone mostra sozinho, sem depender do service worker (iOS 18.4 em
 * diante). Nos outros, quem mostra é o `public/sw.js`, lendo o mesmo conteúdo.
 */
export const payload = ({ title, body, url, tag }: Notice) =>
  JSON.stringify({ web_push: 8030, notification: { title, body, navigate: new URL(url, APP).href, tag, lang: "pt-BR", silent: false } });

const push: Send = async ({ endpoint, p256dh, auth }, notice, { publicKey, privateKey }) => {
  try {
    // Sem o cabeçalho Topic: a Apple recusa o aviso inteiro quando não gosta do valor.
    const sent = await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, payload(notice), {
      vapidDetails: { subject: APP, publicKey, privateKey },
      TTL: THREE_DAYS_S,
      urgency: "high",
      timeout: TIMEOUT_MS,
    });
    return { status: sent.statusCode };
  } catch (err) {
    if (err instanceof WebPushError) return { status: err.statusCode, reason: /"reason"\s*:\s*"(\w{1,40})"/.exec(err.body)?.[1] };
    return { status: 0, reason: err instanceof Error ? err.name : undefined };
  }
};

const accepted = (status: number) => status >= 200 && status < 300;

/** Uma tentativa por aparelho, com a resposta anotada nele. No pior caso o aviso não chega, e a conta já está certa. */
async function deliver(db: Db, device: Device, notice: Notice, keys: Keys, send: Send): Promise<Answer> {
  const answer = await send(device, notice, keys);
  if (!accepted(answer.status)) console.error(`[avisos] ${new URL(device.endpoint).hostname} respondeu ${answer.status} ${answer.reason ?? ""}`);
  await db
    .update(noticeDevices)
    .set({ lastStatus: answer.status, lastReason: answer.reason ?? null, lastAt: new Date() })
    .where(eq(noticeDevices.endpoint, device.endpoint));
  return answer;
}

const address = { endpoint: noticeDevices.endpoint, p256dh: noticeDevices.p256dh, auth: noticeDevices.auth };

async function notify(db: Db, notices: Map<string, Notice>, send: Send): Promise<void> {
  if (notices.size === 0) return;
  const devices = await db
    .select({ memberId: sessions.memberId, ...address })
    .from(noticeDevices)
    .innerJoin(sessions, eq(sessions.tokenHash, noticeDevices.session))
    .where(and(inArray(sessions.memberId, [...notices.keys()]), gt(sessions.expiresAt, new Date())));
  if (devices.length === 0) return;
  const keys = await keysOf(db);
  await Promise.all(devices.map(({ memberId, ...device }) => safely(async () => {
    const { status } = await deliver(db, device, notices.get(memberId)!, keys, send);
    // O aparelho desligou por fora do app, ou desinstalou.
    if (status === 404 || status === 410) await db.delete(noticeDevices).where(eq(noticeDevices.endpoint, device.endpoint));
  })));
}

const safely = async (work: () => Promise<void>) => {
  try {
    await work();
  } catch (err) {
    console.error("[avisos] não saiu:", err instanceof Error ? err.name : "erro");
  }
};

/** Aviso de teste, só pro aparelho desta sessão. Diz se o serviço do celular aceitou. */
export async function testDevice(db: Db, token: string, send: Send = push): Promise<boolean> {
  const [device] = await db.select(address).from(noticeDevices).where(eq(noticeDevices.session, sessionHash(token)));
  if (!device) return false;
  const notice = { title: "Avisos ligados", body: "É assim que chega quando lançarem um gasto com você.", url: "/contas", tag: "teste" };
  return accepted((await deliver(db, device, notice, await keysOf(db), send)).status);
}

const tagOf = (id: string) => id.replaceAll("-", "");

/** Gasto novo: avisa quem divide e quem aparece como pagador, menos quem lançou. */
export const announceExpense = (db: Db, id: string, send: Send = push) =>
  safely(async () => {
    const [[spent], shares, people] = await Promise.all([
      db.select().from(expenses).where(eq(expenses.id, id)),
      db.select().from(expenseShares).where(eq(expenseShares.expenseId, id)),
      listMembers(db),
    ]);
    if (!spent || spent.deletedAt) return;
    const name = (who: string) => people.find((p) => p.id === who)?.name ?? "Alguém";
    const by = name(spent.createdBy);
    const notices = new Map<string, Notice>();
    for (const who of new Set([spent.paidBy, ...shares.map((s) => s.memberId)])) {
      if (who === spent.createdBy) continue;
      const share = shares.find((s) => s.memberId === who);
      const what = who === spent.paidBy ? `${by} lançou que você pagou.`
        : spent.paidBy === spent.createdBy ? `${by} pagou.` : `${by} lançou, ${name(spent.paidBy)} pagou.`;
      notices.set(who, {
        title: `${spent.description}, ${formatReais(spent.cents)}`,
        body: `${what} ${share ? `Sua parte: ${formatReais(share.cents)}.` : "Você não entra na divisão."}`,
        url: `/contas/gastos/${id}`,
        tag: tagOf(id),
      });
    }
    await notify(db, notices, send);
  });

/** "Já paguei": avisa quem recebe e, num casal, também o par. Se foi um dos dois que marcou, não tem o que avisar. */
export const announcePayment = (db: Db, id: string, send: Send = push) =>
  safely(async () => {
    const [[paid], people] = await Promise.all([db.select().from(payments).where(eq(payments.id, id)), listMembers(db)]);
    const { of, together } = walletsOf(people);
    if (!paid || paid.deletedAt || of(paid.createdBy) === of(paid.toId)) return;
    const name = (who: string) => people.find((p) => p.id === who)?.name ?? "alguém";
    await notify(db, new Map(together(paid.toId).map(({ id: who }) => [who, {
      title: `${name(paid.fromId)} marcou que ${who === paid.toId ? "te pagou" : `pagou ${name(paid.toId)}`} ${formatReais(paid.cents)}`,
      body: "Se não chegou, toca no pagamento em Contas pra desfazer.",
      url: "/contas",
      tag: tagOf(id),
    }])), send);
  });

/** O que mudou pra uma pessoa: primeiro o que ela pagou, depois a parte dela. */
function difference(old: Line, now: Line): string {
  const said: string[] = [];
  if (old.paid && !now.paid) said.push("Você não aparece mais como quem pagou.");
  else if (!old.paid && now.paid) said.push("Agora você aparece como quem pagou.");
  else if (old.paid !== now.paid) said.push(`O total que você pagou era ${formatReais(old.paid)}.`);
  if (old.owes && !now.owes) said.push(`Sua parte era ${formatReais(old.owes)} e agora você não entra na divisão.`);
  else if (!old.owes && now.owes) said.push(`Agora você entra na divisão, com ${formatReais(now.owes)}.`);
  else if (old.owes !== now.owes) said.push(`Sua parte era ${formatReais(old.owes)} e agora é ${formatReais(now.owes)}.`);
  return said.join(" ");
}

/** Gasto mudado ou apagado, ou pagamento desfeito: avisa só quem teve o próprio saldo mexido, menos quem mexeu. */
export const announceChange = (db: Db, id: string, send: Send = push) =>
  safely(async () => {
    const [entries, people] = await Promise.all([getAudit(db), listMembers(db)]);
    const change = entries.flatMap((e) => e.events).find((e) => e.key === id);
    if (!change?.before) return;
    const { before, after, entity } = change;
    const by = people.find((p) => p.id === change.by)?.name ?? "Alguém";
    const [was, is] = [linesOf(before), after ? linesOf(after) : []];
    const line = (lines: Line[], who: string) => lines.find((l) => l.memberId === who) ?? { memberId: who, paid: 0, owes: 0 };

    const notices = new Map<string, Notice>();
    const tag = tagOf(entity);
    if (before.kind === "transferencia") {
      // Num casal o pagamento vale pros dois, e desfazer também.
      const { together } = walletsOf(people);
      for (const [id, received] of [[before.from, false], [before.to, true]] as const) {
        const side = together(id);
        const ours = side.some((p) => p.id === change.by);
        for (const { id: who, name } of side) {
          if (who === change.by) continue;
          const owner = people.find((p) => p.id === id)?.name ?? name;
          const what = !received ? `o pagamento que ${side.length > 1 ? "vocês fizeram" : "você fez"}`
            : ours ? `o pagamento que ${who === id ? "você" : owner} recebeu` : `que ${who === id ? "te pagou" : `pagou ${owner}`}`;
          notices.set(who, { title: `Pagamento de ${formatReais(before.cents)} desfeito`, body: `${by} desmarcou ${what}.`, url: "/contas/historico", tag });
        }
      }
      return notify(db, notices, send);
    }
    for (const who of new Set([...was, ...is].map((l) => l.memberId))) {
      const [old, now] = [line(was, who), line(is, who)];
      if (who === change.by || old.paid - old.owes === now.paid - now.owes) continue;
      if (after?.kind === "gasto") {
        notices.set(who, {
          title: `Gasto mudou: ${after.description}, ${formatReais(after.cents)}`,
          body: `${by} mudou. ${difference(old, now)}`,
          url: `/contas/gastos/${entity}`,
          tag,
        });
      } else {
        notices.set(who, {
          title: `Gasto apagado: ${before.description}, ${formatReais(before.cents)}`,
          body: `${by} apagou${old.paid ? " o que você tinha pago" : ""}. ${old.owes ? `Sua parte era ${formatReais(old.owes)}.` : "Você não entrava na divisão."}`,
          url: `/contas/gastos/${entity}`,
          tag,
        });
      }
    }
    await notify(db, notices, send);
  });
