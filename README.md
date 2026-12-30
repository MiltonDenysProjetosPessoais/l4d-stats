# L4D Stats

Aplicação React/Vite para avaliar jogadores e balancear times. O cadastro exige
usuário, senha de pelo menos 6 caracteres e um e-mail único confirmado. Não há
recuperação automática de senha.

A página inicial apresenta atalhos públicos para ranking, jogadores, relatos e
balanceamento. Para votar ou registrar relatos é necessário entrar na conta.

## Desenvolvimento

1. Use uma branch de teste do Neon. Ela pode conter uma cópia dos dados da
   produção; a migração de autenticação não apaga jogadores nem votos.
2. Crie `.env.local` com `POSTGRES_URL` da branch, um `SESSION_SECRET` aleatório
   de pelo menos 32 caracteres, `SMTP_USER` (Gmail remetente) e
   `SMTP_APP_PASSWORD` (senha de app do Google). Nunca compartilhe ou versione
   essas credenciais.
3. Execute `npm install`, `npm run db:migrate-auth` e `npm run dev`. Acesse
   `http://localhost:5173`. O Vite executa também as rotas da API localmente.

Cada cadastro cria um jogador, e apenas contas cadastradas podem votar ou ser
votadas. Não é permitido votar em si mesmo. Jogadores antigos não recebem contas
automaticamente: o nome precisa estar disponível para o cadastro. Votos antigos
de visitantes também não são associados automaticamente a contas.
Administradores não aparecem como jogadores, não votam e não podem ser votados.
Os votos anteriores à promoção ficam ocultos enquanto a conta for administradora,
sem serem apagados.

Jogadores autenticados podem adicionar, trocar ou remover uma foto de perfil
pública pelo botão "Minha foto". São aceitos arquivos JPG, PNG ou WebP de até
3 MB; a imagem é recortada, reduzida e armazenada no banco sem metadados. Sem
foto, o ranking exibe a inicial do nome. Administradores podem adicionar,
trocar ou remover fotos dos jogadores na área administrativa, mas não possuem
a opção de foto no próprio perfil.

A antiga seção geral de comentários foi removida. A tabela e os comentários já
existentes em bancos antigos não são apagados pela migração.

Relatos da comunidade são públicos, mas indicam apenas suspeitas não verificadas.
Contas autenticadas podem registrar um relato por SteamID64 (17 dígitos) e votar
uma vez em cada relato, retirar seu voto e adicionar comentários ao relato.
Autores, votantes e comentaristas não são exibidos publicamente, mas suas contas
ficam registradas no banco; administradores podem excluir relatos e seus comentários.
Execute `npm run db:migrate-auth` para criar a tabela de comentários de relatos
em bancos existentes antes de disponibilizar a funcionalidade.

O cadastro só é concluído após informar o código enviado por e-mail, válido por
15 minutos. Cada endereço pode ser usado por uma conta. Todas as contas com
e-mail confirmado recebem avisos de novos jogadores. Contas antigas sem e-mail
confirmado continuam existindo e não recebem avisos; não são apagadas automaticamente.

Os avisos de novo jogador são enviados após a confirmação do cadastro. Se algum
envio falhar, o novo usuário verá um aviso e o erro será registrado no servidor;
não há reenvio automático. Os limites de envio do Gmail se aplicam.

## Primeiro administrador

Cadastre sua conta normalmente. No editor SQL do Neon, confirme que a branch
selecionada é a desejada e execute o comando abaixo, trocando o nome pelo usuário
cadastrado:

```sql
UPDATE auth_users SET is_admin = true WHERE username = 'seu_usuario';
```

Recarregue o site para ver a área administrativa. O administrador pode definir
uma nova senha pelo botão junto ao jogador; as sessões anteriores dessa conta são encerradas.
Como não há e-mail, confirme a identidade do jogador antes de redefinir a senha.
Na área administrativa também é possível excluir um jogador: após confirmação,
sua conta, sessões e votos feitos ou recebidos são removidos. Um administrador
não pode excluir a própria conta nessa tela.
Administradores também podem alterar o nome dos jogadores, preservando seus votos.

## Testes

- `npm test` executa os testes unitários seguros e os testes de interface.
- `npm run test:unit` executa somente os testes unitários Node.
- `npm run test:ui` executa somente os testes de interface com requisições simuladas.
- `npm run coverage:unit` mede a cobertura dos arquivos carregados pelos testes
  unitários Node; o resultado não representa o projeto inteiro.
- `npm run coverage:ui` mede a cobertura dos arquivos em `src` durante os testes
  de interface e gera um relatório em `coverage/index.html`.

## Versões e builds

- O canto inferior direito da aplicação exibe apenas `v<versão>`, usando
  o número semver de `package.json`.
- Para preparar uma mudança, atualize o tipo de versão antes do commit:
  `npm run version:patch`, `npm run version:minor` ou `npm run version:major`.

Esses comandos não substituem testes de integração com PostgreSQL nem testes
em navegadores e aparelhos reais. As requisições dos testes de interface são
simuladas; uma requisição não simulada é bloqueada.

## Implantação

Na Vercel, configure `POSTGRES_URL`, `SESSION_SECRET`, `APP_ORIGIN`, `SMTP_USER`
e `SMTP_APP_PASSWORD` para cada ambiente. `APP_ORIGIN` deve ser o endereço HTTPS
exato do site, sem barra final.
Use uma chave de sessão diferente para cada ambiente. Execute a migração no banco
correspondente antes de disponibilizar a nova versão. Não use a branch de
produção para testes.

Para validar o fluxo, configure `TEST_DATABASE_URL` em `.env.local` apontando
explicitamente para um banco de teste isolado e execute
`node --test tests\auth.integration.js`. O teste cria e remove suas próprias
contas, jogadores e votos; nunca aponte essa variável para produção.
