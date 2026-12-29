# Borracheiros App

PWA da viagem do grupo. Next.js 16, React 19, Tailwind 4, Drizzle e Postgres (Neon), na Vercel.

Programação do dia, lista de compras, cardápio, tarefas e divisão de contas, em um app instalável.

## Rodar

```bash
npm install
npm run dev
```

Abre `http://localhost:3000/entrar/convite-local-dev`. Sem `DATABASE_URL`, o app usa um Postgres embutido em `.data/` (apagar a pasta zera o banco).

## Como funciona

- **Entrada:** lista fechada de pessoas. Pelo link `/entrar/<INVITE_CODE>` cada um escolhe o próprio nome e cria a senha; nome que já tem senha só entra com ela. Sem o link, dá pra entrar com nome e senha em qualquer aparelho.
- **Quem está no grupo:** vem da variável `GRUPO` na Vercel, aplicada a cada deploy (formato em `src/db/grupo.mjs`). O repo é público, então nome de ninguém entra aqui.
- **Lista, programação, cardápio e tarefas:** só de olhar no app. Mudança entra em lotes pela variável `DADOS_INICIAIS` e um redeploy (formato em `scripts/migrate.mjs`). No app se mexe na compra e nas contas.
- **No mercado:** quem está numa compra aberta abre o app direto nela (`components/aqui.tsx`). Parada por 3 horas, o app pergunta se quer fechar. Compra sem nada pego não aparece no registro.
- **Contas auditáveis:** nada é apagado de verdade; o banco recusa mudar ou apagar o registro (migration 0007). `lib/audit.ts` monta o histórico e o extrato, e `/contas/planilha` baixa tudo em CSV. O teste `audit.test.ts` refaz os saldos só com o arquivo.
- **Apelidos:** coluna `nick` de `members`, numa palavra só, por lote também. Aparecem na compra, nas tarefas e no alto da tela; nas contas vai o nome inteiro. Também servem pra entrar.
- **Avisos no celular:** gasto novo avisa quem divide e quem aparece como pagador; "já paguei" avisa quem recebe; mudar, apagar ou desfazer avisa só quem teve o saldo mexido. Quem mexeu não recebe. Saem depois de a conta estar gravada, uma tentativa por aparelho (`lib/avisos.ts`). O aparelho fica preso à sessão, então sair ou trocar de pessoa desliga. As chaves nascem no banco no primeiro uso; no iPhone só funciona com o app na Tela de Início.
- **Esqueceu a senha:** quem é admin zera em **Grupo**, ou usa `esqueceu` na variável `GRUPO`. A pessoa cria outra pelo convite; gastos e compras não mudam.
- **Prévia:** usa outro banco (`previa`) no mesmo Neon, com `GRUPO` e `INVITE_CODE` próprios.
- **Trocar o convite:** muda `INVITE_CODE` na Vercel e faz um redeploy. O link antigo para de valer e quem já entrou continua dentro.
- **Sessão:** um token por aparelho num cookie `httpOnly`; o banco guarda só o hash. Página ou action com dados do grupo começa por `currentMember()`.
- **PWA:** o atalho instalado abre pelo link de convite, porque o app na Tela de Início do iPhone não herda o login do Safari.
- **Ícone:** só o B do cabeçalho (`npm run icons`). Desenho novo pede `VERSAO` nova no script e no `public/sw.js`. O do iPhone vai embutido na página. Quem já instalou: o Android pergunta se quer o ícone novo; no iPhone, só tirando e pondo de novo.
- **Sem internet:** `public/sw.js` guarda só arquivos estáticos e a tela de aviso, nunca dados do grupo.

## Banco

Muda `src/db/schema.ts`, roda `npm run db:generate` e commita a pasta `drizzle/`. As migrations rodam no build de produção (`scripts/migrate.mjs`). O preview usa o mesmo banco e não migra.

## Conferir

`npm run lint`, `npm run typecheck`, `npm test` e `npm run build`. No ar, `/api/saude` diz se o banco e o convite estão configurados.
