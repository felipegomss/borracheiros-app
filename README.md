# Borracheiros App

PWA da viagem do grupo. Next.js 16, React 19, Tailwind 4, Drizzle e Postgres (Neon), na Vercel.

Por enquanto é só a base: entrada por convite, lista de quem está no grupo e app instalável. As features entram em cima disso.

## Rodar

```bash
npm install
npm run dev
```

Abre `http://localhost:3000/entrar/convite-local-dev`. Sem `DATABASE_URL`, o app usa um Postgres embutido em `.data/` (apagar a pasta zera o banco).

## Como funciona

- **Entrada:** quem tem o link `/entrar/<INVITE_CODE>` escreve o nome ou toca no próprio nome. Não há senha: quem tem o link pode entrar como qualquer pessoa da lista, então ele fica só no grupo. O primeiro a entrar vira admin.
- **Trocar o convite:** muda `INVITE_CODE` na Vercel e faz um redeploy. O link antigo para de valer e quem já entrou continua dentro.
- **Sessão:** um token por aparelho num cookie `httpOnly`; o banco guarda só o hash. Página ou action com dados do grupo começa por `currentMember()`.
- **PWA:** o atalho instalado abre pelo link de convite, porque o app na Tela de Início do iPhone não herda o login do Safari.
- **Sem internet:** `public/sw.js` guarda só arquivos estáticos e a tela de aviso, nunca dados do grupo.

## Banco

Muda `src/db/schema.ts`, roda `npm run db:generate` e commita a pasta `drizzle/`. As migrations rodam no build de produção (`scripts/migrate.mjs`). O preview usa o mesmo banco e não migra.

## Conferir

`npm run lint`, `npm run typecheck`, `npm test` e `npm run build`. No ar, `/api/saude` diz se o banco e o convite estão configurados.
