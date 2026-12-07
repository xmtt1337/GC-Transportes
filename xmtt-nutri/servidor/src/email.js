/**
 * Envio de e-mail (código para redefinir a senha) pela API do Brevo.
 * Lembrete: no Brevo, os IPs de saída do Render precisam estar autorizados.
 */
export function emailBrevo({ apiKey, remetente, nomeRemetente = 'XMTT Nutri' }) {
  return {
    async enviar({ para, assunto, texto }) {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { email: remetente, name: nomeRemetente }, to: [{ email: para }], subject: assunto, textContent: texto }),
      });
      if (!res.ok) throw new Error(`Brevo respondeu ${res.status}`);
    },
  };
}

/** Só para desenvolvimento local: mostra o e-mail no terminal em vez de enviar. */
export function emailNoTerminal() {
  return {
    async enviar({ para, assunto, texto }) {
      console.log(`[e-mail para ${para}] ${assunto}\n${texto}`);
    },
  };
}

export function textoCodigo(nome, codigo) {
  return [
    `Olá, ${nome}.`,
    '',
    `Seu código para criar uma nova senha no XMTT Nutri é: ${codigo}`,
    '',
    'Ele vale por 15 minutos. Se não foi você que pediu, ignore este e-mail: sua senha continua a mesma.',
    '',
    'XMTT Nutri · XMTT Systems',
  ].join('\n');
}
