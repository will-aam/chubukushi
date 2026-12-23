# Estudo em Faixa

Blog pessoal de anotações e resumos em áudio feito com Next.js, React, Tailwind CSS e Prisma. O player usa [React H5 Audio Player](https://github.com/lhz516/react-h5-audio-player), licenciado sob MIT.

## Rodar no computador

Use Node.js 22.13 ou mais recente e pnpm.

```powershell
pnpm install --frozen-lockfile
pnpm db:generate
pnpm dev
```

Abra [Estudo em Faixa](http://localhost:3000). Sem uma URL de conexão configurada, o site usa o SQLite em `data/studies.sqlite`, inclusive para manter os estudos da versão anterior acessíveis.

## Administrar a biblioteca

Acesse [a área de administração](http://localhost:3000/admin) e use o valor de `STUDY_ADMIN_KEY` do seu `.env.local`. A página da biblioteca só mostra os controles de publicação, edição e exclusão durante uma sessão de administrador. O editor de código pode pedir que você reinicie `pnpm run dev` para aplicar alterações nas variáveis de ambiente.

Para gerar uma nova chave, execute o comando abaixo e salve o resultado em `STUDY_ADMIN_KEY` no `.env.local`. Trocar essa chave encerra as sessões existentes.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

## Conectar ao Neon e importar os estudos

1. No painel **Connect** do seu projeto Neon, copie a URL com pooler e a URL direta do mesmo banco.
2. Copie `.env.example` para `.env`. Preencha `DATABASE_URL` com a URL com pooler e `DIRECT_URL` com a URL direta.
3. Encerre o servidor de desenvolvimento, aplique a migração e importe o SQLite antes de iniciar o site novamente.

```powershell
pnpm db:deploy
pnpm db:import
pnpm dev
```

A importação copia o texto, os documentos HTML e as referências dos áudios. Pode ser executada de novo sem duplicar estudos ou sobrescrever alterações já salvas no Neon. Com `DATABASE_URL` configurada, o site usa o Neon para leitura e escrita.

Os arquivos de áudio continuam no disco em `data/audio/`, mesmo com Neon. Guarde essa pasta no backup junto com o SQLite, caso ainda use o banco local. Os marcadores da aba **Salvos** ficam no navegador. O servidor abre somente na máquina local por padrão.
