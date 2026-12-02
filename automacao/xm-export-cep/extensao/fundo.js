// XM - Export com CEP: baixa os CSVs que o SPX gera (link assinado em *.susercontent.com, que a
// página não alcança por CORS) e devolve o texto para a aba. Nada sai do computador.

async function baixarCsv(url) {
  let destino;
  try { destino = new URL(String(url || '')); } catch { throw new Error('Link do export inválido.'); }
  if (destino.protocol !== 'https:' || !/\.susercontent\.com$/.test(destino.hostname)) throw new Error('Link do export fora da Shopee.');
  const r = await fetch(destino.href);
  if (!r.ok) throw new Error(`Não deu para baixar o arquivo do SPX (HTTP ${r.status}).`);
  return r.text();
}

chrome.runtime.onMessage.addListener((msg, remetente, responder) => {
  if (!msg || msg.tipo !== 'baixarCsv' || !remetente.tab) return false;
  baixarCsv(msg.url).then((texto) => responder({ texto }), (e) => responder({ erro: e.message }));
  return true;
});
