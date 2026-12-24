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

Na Vercel, configure `STUDY_ADMIN_KEY` como segredo do ambiente Production. Para aceitar novos áudios, conecte um Vercel Blob **público** e habilite a variável `BLOB_READ_WRITE_TOKEN` na conexão. Após atualizar o deploy, entre em `/admin` e use **Novo estudo** ou **Editar** para enviar MP3 ou M4A de até 100 MB. O áudio vai direto do navegador para o Blob, e o Neon registra a URL.

No mesmo formulário, **Importar HTML** aceita arquivos completos `.html` ou `.htm` em UTF-8 de até 2 MB. Se enviar um HTML, as anotações ficam opcionais. O documento é salvo no Neon, aparece dentro do estudo e pode ser aberto em nova aba. Use um HTML autocontido, com estilos e scripts embutidos, pois o leitor bloqueia recursos externos.

Em **Capa do estudo**, escolha Aprendizagem, Ideias, Tecnologia, Áudio ou Liquid, ou envie uma imagem JPG, PNG, WebP ou AVIF de até 5 MB. As capas prontas ficam em `public/assets/`. Imagens próprias vão ao Vercel Blob em produção ou a `data/covers/` em desenvolvimento local.

Na aba **Conteúdo**, classifique o estudo por categoria, subcategoria e tags separadas por vírgula. Em **Séries e playlists → Nova coleção**, escolha o tipo e adicione estudos na ordem desejada. Você pode reordenar, editar ou excluir a coleção pelo painel. Visitantes podem explorar as coleções publicadas e ouvir os áudios na sequência.

Em **Organizar**, crie ou renomeie categorias e subcategorias e continue rascunhos. Renomear atualiza os estudos que usam a classificação. Para excluir uma categoria em uso, mova os estudos primeiro.

Use **Salvar rascunho** com o título e o que já tiver preenchido. A aba **Documentos** aceita um PDF e um DOCX de até 10 MB cada. Para anexos e mídia privados na Vercel, conecte um Blob privado com o prefixo `PRIVATE_BLOB` e habilite `PRIVATE_BLOB_READ_WRITE_TOKEN`. O site controla o acesso aos arquivos de acordo com a publicação do estudo.

O disco em `data/audio/` continua disponível para desenvolvimento local. Em produção, o Vercel Blob no plano Hobby opera dentro da [franquia gratuita](https://vercel.com/docs/vercel-blob/usage-and-pricing).
