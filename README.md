# Chubukushi

Blog pessoal de anotações e resumos em áudio feito com Next.js, React, Tailwind CSS e Prisma. O player usa [React H5 Audio Player](https://github.com/lhz516/react-h5-audio-player), licenciado sob MIT.

## Rodar no computador

Use Node.js 22.13 ou mais recente e pnpm.

```powershell
pnpm install --frozen-lockfile
pnpm db:generate
pnpm dev
```

Abra [Chubukushi](http://localhost:3000). Sem uma URL de conexão configurada, o site usa o SQLite em `data/studies.sqlite`, inclusive para manter os estudos da versão anterior acessíveis.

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

Os arquivos de áudio locais ficam em `data/audio/`. Guarde essa pasta no backup junto com o SQLite, caso ainda use o banco local. O servidor abre somente na máquina local por padrão.

## Administração no site publicado

Na Vercel, configure `STUDY_ADMIN_KEY` como segredo do ambiente Production. Para aceitar capas, áudios e documentos no **Cloudflare R2** (bucket privado no plano grátis, sem `r2.dev` público), configure as variáveis `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` e `R2_SECRET_ACCESS_KEY`. Após atualizar o deploy, entre em `/admin` e use **Novo estudo** ou **Editar** para enviar MP3 ou M4A de até 100 MB, capas JPG, PNG, WebP ou AVIF de até 5 MB e documentos PDF ou DOCX de até 10 MB. Os arquivos sobem direto do navegador para o R2 via URL pré-assinada e são servidos por `/arquivos/[id]/[kind]` com verificação de publicação, mantendo rascunhos privados.

No mesmo formulário, **Importar HTML** aceita arquivos completos `.html` ou `.htm` em UTF-8 de até 2 MB. Se enviar um HTML, as anotações ficam opcionais. O documento é salvo no Neon, aparece dentro do estudo e pode ser aberto em nova aba. Use um HTML autocontido, com estilos e scripts embutidos, pois o leitor bloqueia recursos externos.

Em **Capa do estudo**, escolha Aprendizagem, Ideias, Tecnologia, Áudio ou Liquid, ou envie uma imagem JPG, PNG, WebP ou AVIF de até 5 MB. As capas prontas ficam em `public/assets/`. Sem R2 configurado, o painel mantém suporte ao Vercel Blob (`BLOB_READ_WRITE_TOKEN` / `PRIVATE_BLOB_READ_WRITE_TOKEN`) ou ao disco local em `data/audio/` e `data/covers/`.

Na aba **Conteúdo**, classifique o estudo por categoria, subcategoria e tags separadas por vírgula. Em **Séries e playlists → Nova coleção**, escolha o tipo e adicione estudos na ordem desejada. Você pode reordenar, editar ou excluir a coleção pelo painel. Visitantes podem explorar as coleções publicadas e ouvir os áudios na sequência.

Em **Organizar**, crie ou renomeie categorias e subcategorias e continue rascunhos. Renomear atualiza os estudos que usam a classificação. Para excluir uma categoria em uso, mova os estudos primeiro.

Use **Salvar rascunho** com o título e o que já tiver preenchido. A aba **Documentos** aceita um PDF e um DOCX de até 10 MB cada. Com o Cloudflare R2 conectado, todos os anexos, capas e áudios ficam privados no bucket e o site controla o acesso de acordo com a publicação do estudo.

O Cloudflare R2 no plano grátis inclui 10 GB/mês de armazenamento, 1 milhão de operações Classe A, 10 milhões de operações Classe B e **zero custo de egress** (banda de saída). O disco em `data/audio/` continua disponível para desenvolvimento local sem variáveis R2.
