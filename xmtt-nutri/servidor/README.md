# XMTT Nutri — servidor

API das contas do app: cadastro (perfil), sessões, recuperação de senha por e-mail, backup do
diário e a página pública de exclusão de conta (exigida pela Play Store). Node puro
(`node:http`), Postgres (Neon) e e-mail pelo Brevo. Sem framework.

O app funciona sem este servidor: com "Usar sem conta", ou com o build feito com
`XM_API_URL=nenhum` (aí ele esconde tudo de conta), guarda os dados só no aparelho.

## Rotas

| Rota | O que faz |
|---|---|
| `GET /saude` | verificação do Render |
| `POST /v1/contas` | cria conta `{nome, email, senha}` → `{token, conta, perfil}` |
| `POST /v1/sessoes` / `DELETE /v1/sessoes` | entrar / sair |
| `GET /v1/conta`, `PUT /v1/conta`, `DELETE /v1/conta` | ler, renomear, excluir (pede a senha) |
| `PUT /v1/perfil` | cadastro: sexo, idade, altura, peso, atividade, objetivo, ritmo, refeições, metas |
| `PUT /v1/senha` | trocar senha (derruba os outros aparelhos) |
| `POST /v1/senha/codigo`, `POST /v1/senha/redefinir` | código de 6 dígitos por e-mail (15 min, 5 tentativas) |
| `PUT /v1/backup`, `GET /v1/backup`, `GET /v1/backup/info` | backup do diário (JSON, guardado com gzip, até 20 MB) |
| `GET/POST /excluir-conta` | página pública para excluir a conta sem o app |

Segurança: senha com scrypt; token de sessão aleatório (o banco guarda só o hash SHA-256);
limite de tentativas por IP e por e-mail; código de recuperação também guardado como hash; a
resposta do "esqueci a senha" é a mesma exista ou não a conta.

## Pôr no ar (Render + Neon)

1. **Banco (Neon):** crie um projeto e copie a *connection string* (com `?sslmode=require`).
   As tabelas (`nutri_*`) são criadas sozinhas na primeira subida.
2. **Render → New → Web Service** apontando para este repositório:
   - Root Directory: `xmtt-nutri/servidor`
   - Build Command: `npm ci --omit=dev`
   - Start Command: `npm start`
   - Health Check Path: `/saude`
   - Variáveis de ambiente:
     - `DATABASE_URL` — a connection string do Neon
     - `NODE_ENV` — `production`
     - `BREVO_API_KEY` e `EMAIL_REMETENTE` — para o código de recuperação de senha (o remetente
       precisa estar verificado no Brevo). Sem elas, "esqueci a senha" responde que está
       indisponível; o resto funciona.
3. **Brevo:** em *Security → Authorized IPs*, libere as faixas de saída do Render
   (hoje `74.220.48.0/24` e `74.220.56.0/24`), senão o envio é recusado.
4. **App:** o endereço `https://xmtt-nutri-api.onrender.com` já é o padrão em `app.config.ts`.
   Para apontar para outro, crie no GitHub (*Settings → Secrets and variables → Actions →
   Variables*) a variável `XMTT_NUTRI_API_URL`; com o valor `nenhum` o APK sai sem conta.
5. **Play Store:** o link de exclusão de conta é `<endereço>/excluir-conta`.

No plano gratuito do Render o serviço dorme sem uso: a primeira chamada depois disso leva
alguns segundos. O app não depende disso para funcionar (sincroniza quando conseguir).

## Rodar e testar

```bash
cd xmtt-nutri/servidor
npm install
DATABASE_URL=postgres://... npm start     # sem Brevo, o código de senha sai no terminal
npm test                                  # API + cliente do app contra Postgres em memória (PGlite)
```
