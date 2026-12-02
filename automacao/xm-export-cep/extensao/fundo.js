// XM - Export com CEP: baixa os arquivos que o SPX gera (link assinado em *.susercontent.com, que a
// página não alcança por CORS), abre o .zip se vier zipado e devolve o texto de cada CSV para a
// aba. Nada sai do computador e nada vai para a pasta Downloads daqui.

importScripts('regras.js');

const R = self.XMCep;

async function baixarCsvs(url) {
  let destino;
  try { destino = new URL(String(url || '')); } catch { throw new Error('Link do export inválido.'); }
  if (destino.protocol !== 'https:' || !/\.susercontent\.com$/.test(destino.hostname)) throw new Error('Link do export fora da Shopee.');
  const r = await fetch(destino.href);
  if (!r.ok) throw new Error(`Não deu para baixar o arquivo do SPX (HTTP ${r.status}).`);
  return R.textosDoArquivo(new Uint8Array(await r.arrayBuffer()));
}

chrome.runtime.onMessage.addListener((msg, remetente, responder) => {
  if (!msg || msg.tipo !== 'baixarCsv' || !remetente.tab) return false;
  baixarCsvs(msg.url).then((textos) => responder({ textos }), (e) => responder({ erro: e.message }));
  return true;
});
