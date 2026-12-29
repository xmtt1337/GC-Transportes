// XM - Perdas Anjun, no mundo da pagina.
//
// Busca o rastreio de um pacote do mesmo jeito que a janela "Consulta de rastreamentos"
// da Anjun: GET /supplier/track/{codigo} (antes /admin/track/), com o token e o idioma que o
// proprio site manda. O token e lido no momento em que o site chama a API e nao fica guardado
// em lugar nenhum alem desta pagina.
//
// Em 29/12/2026 a Anjun trocou /admin/... por /supplier/... ("Resource not found" no endereco
// velho). O rastreio tenta /supplier/, depois /admin/, e lembra qual respondeu.

(() => {
  const PREFIXOS_ANJUN = ['/supplier/', '/admin/'];
  const naoExiste = (msg) => /resource not found/i.test(msg || '');

  /**
   * Rastreio de um codigo. buscar(url, opcoes) e o fetch; headers, o token/idioma do site;
   * memoria guarda o comeco de endereco que respondeu ({ track: '/supplier/' }).
   */
  async function rastreio(codigo, headers, buscar, memoria = {}) {
    if (!headers.token) {
      return { ok: false, semToken: true, erro: 'A Anjun ainda não fez nenhuma consulta nesta aba. Clique em Buscar em qualquer tela dela e tente de novo.' };
    }
    let resposta;
    for (const p of [...new Set([memoria.track, ...PREFIXOS_ANJUN].filter(Boolean))]) {
      const r = await buscar(`${p}track/${encodeURIComponent(codigo)}`, { headers: { ...headers, accept: 'application/json' } });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.code === 200) {
        memoria.track = p;
        return { ok: true, eventos: Array.isArray(j.data) ? j.data : [] };
      }
      const motivo = (j && j.msg) || 'sem mensagem';
      resposta = {
        ok: false,
        frequente: /frequent/i.test(motivo),
        sessao: r.status === 401 || /login|token|expir/i.test(motivo),
        erro: `A Anjun recusou (HTTP ${r.status}, code ${j ? j.code : '?'}): ${motivo}`,
      };
      if (!naoExiste(motivo)) break; // outra recusa: nao tenta o outro endereco
    }
    return resposta;
  }

  if (typeof module !== 'undefined') {
    module.exports = { rastreio };
    return;
  }

  const headers = {};
  const original = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function (nome, valor) {
    const n = String(nome).toLowerCase();
    if (n === 'token' || n === 'accept-language') headers[n] = valor;
    return original.apply(this, arguments);
  };
  const memoria = {};

  window.addEventListener('message', async (e) => {
    if (e.source !== window || !e.data || e.data.xmPerdas !== 'pedido') return;
    let resposta;
    try {
      resposta = await rastreio(String(e.data.codigo || ''), headers, (...a) => window.fetch(...a), memoria);
    } catch (erro) {
      resposta = { ok: false, erro: `Falha de rede: ${erro.message}` };
    }
    window.postMessage({ xmPerdas: 'resposta', id: e.data.id, resposta }, window.location.origin);
  });
})();
