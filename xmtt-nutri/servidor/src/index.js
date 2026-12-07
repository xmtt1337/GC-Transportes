/**
 * Servidor do XMTT Nutri (Render). Variáveis de ambiente:
 *   DATABASE_URL      Postgres (Neon), com ?sslmode=require
 *   BREVO_API_KEY     chave da API do Brevo (e-mail do código de senha)
 *   EMAIL_REMETENTE   remetente verificado no Brevo
 *   PORT              porta (o Render define)
 */
import http from 'node:http';
import { bancoPg, migrar } from './banco.js';
import { criarApp } from './app.js';
import { emailBrevo, emailNoTerminal } from './email.js';

const { DATABASE_URL, BREVO_API_KEY, EMAIL_REMETENTE, NODE_ENV } = process.env;
const PORT = Number(process.env.PORT ?? 8080);

if (!DATABASE_URL) {
  console.error('Falta DATABASE_URL.');
  process.exit(1);
}

const db = bancoPg(DATABASE_URL);
await migrar(db);

const correio =
  BREVO_API_KEY && EMAIL_REMETENTE
    ? emailBrevo({ apiKey: BREVO_API_KEY, remetente: EMAIL_REMETENTE })
    : NODE_ENV === 'production'
      ? null // sem e-mail configurado, a recuperação de senha responde 503
      : emailNoTerminal();
if (!correio) console.warn('BREVO_API_KEY/EMAIL_REMETENTE ausentes: recuperação de senha desligada.');

const servidor = http.createServer(criarApp({ db, correio }));
servidor.headersTimeout = 30_000;
servidor.requestTimeout = 60_000;
servidor.listen(PORT, () => console.log(`XMTT Nutri API na porta ${PORT}`));

const sair = () => servidor.close(() => db.fechar().finally(() => process.exit(0)));
process.on('SIGTERM', sair);
process.on('SIGINT', sair);
