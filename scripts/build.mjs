// Migrations e depois o build. Os botões do app levam um código que sai desta chave: com a
// chave igual em todo deploy, uma tela aberta antes dele continua funcionando depois.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

const run = (command, args, env = process.env) => {
  const { status } = spawnSync(command, args, { stdio: "inherit", env });
  if (status !== 0) process.exit(status ?? 1);
};

run(process.execPath, ["scripts/migrate.mjs"]);

// Sai de um segredo que já existe e não muda. Sem ele (build local), o Next sorteia uma.
const secret = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
const key = secret && createHash("sha256").update(`borracheiros:botoes:${secret}`).digest("base64");
run(process.execPath, ["node_modules/next/dist/bin/next", "build"], key ? { ...process.env, NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: key } : process.env);
