// XM - Atualizador: o que fazer com o xm-estado.json que o XM Espelho escreve nesta pasta.
//
// O Espelho (automacao/espelho/espelho.ps1) baixa do GitHub as extensoes XM deste computador e
// anota aqui, para cada uma, um "carimbo" (muda quando qualquer arquivo dela muda). Extensao
// "sem compactacao" nao recarrega sozinha quando o arquivo muda no disco: esta extensao compara
// o carimbo do disco com o ultimo que ja foi aplicado e manda recarregar a que mudou.
//
// Sem chrome.* aqui: so a decisao, para testar no node (testes/regras.test.js).

(function () {
  // Nome sem acento, espaco ou caixa: o mesmo nome pode chegar com acento trocado.
  function chave(nome) {
    return String(nome || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]/g, '')
      .toLowerCase();
  }

  // So endereco de site certo: um padrao que pega qualquer site daria F5 em todas as abas.
  function matchesSeguros(matches) {
    return (Array.isArray(matches) ? matches : []).filter((m) => {
      if (typeof m !== 'string' || !m) return false;
      if (m === '<all_urls>') return false;
      const host = (m.match(/^[a-z*]+:\/\/([^/]*)/i) || [])[1];
      return !!host && host !== '*';
    });
  }

  /**
   * @param {Object}   p
   * @param {Object}   p.estado      o xm-estado.json ({ extensoes: [{ nome, versao, carimbo, matches, pasta, nova }] })
   * @param {Object[]} p.instaladas  chrome.management.getAll() ({ id, name, version, enabled, installType })
   * @param {Object}   p.aplicados   chave(nome) -> carimbo ja aplicado
   * @param {Object}   p.avisadas    chave(nome) -> true (extensao nova ja avisada)
   * @param {string}   p.meuNome     nome desta extensao
   * @return {{ recarregar: Object[], aplicados: Object, euMesmo: boolean, novas: Object[] }}
   *   aplicados ja vem com o carimbo novo de quem vai ser recarregado.
   */
  function decidir({ estado, instaladas, aplicados, avisadas, meuNome }) {
    const saida = { recarregar: [], aplicados: Object.assign({}, aplicados || {}), euMesmo: false, novas: [] };
    const lista = estado && Array.isArray(estado.extensoes) ? estado.extensoes : [];
    const minha = chave(meuNome);
    const jaAvisadas = avisadas || {};

    for (const e of lista) {
      if (!e || !e.nome || !e.carimbo) continue;
      const k = chave(e.nome);

      if (k === minha) {
        // Eu mesma: so me recarrego se ja tinha anotado um carimbo e ele mudou (o primeiro e
        // anotado quando carrego, em anotarCarregadas).
        if (saida.aplicados[k] && saida.aplicados[k] !== e.carimbo) saida.euMesmo = true;
        continue;
      }

      // So as "sem compactacao": uma da Chrome Web Store com o mesmo nome nao e nossa.
      const doChrome = (instaladas || []).filter((x) => x && x.installType === 'development' && chave(x.name) === k);
      if (!doChrome.length) {
        if (e.nova && !jaAvisadas[k]) saida.novas.push(e);
        continue;
      }
      if (saida.aplicados[k] === e.carimbo) continue;

      for (const x of doChrome) {
        // Desligada: nao religo (seria ligar o que alguem desligou). Quando ela for ligada, o
        // Chrome ja le os arquivos novos do disco.
        if (!x.enabled) continue;
        saida.recarregar.push({ id: x.id, nome: e.nome, versao: e.versao || '', matches: matchesSeguros(e.matches) });
      }
      saida.aplicados[k] = e.carimbo;
    }
    return saida;
  }

  /**
   * Quando o Chrome acabou de abrir (ou eu acabei de carregar), tudo que esta carregado veio do
   * disco agora: anota os carimbos de hoje sem recarregar ninguem (senao o Chrome abria dando F5
   * nas abas restauradas).
   * @param {boolean} todas  true = todas as extensoes (Chrome abrindo); false = so eu
   */
  function anotarCarregadas({ estado, aplicados, meuNome, todas }) {
    const novo = Object.assign({}, aplicados || {});
    const lista = estado && Array.isArray(estado.extensoes) ? estado.extensoes : [];
    const minha = chave(meuNome);
    for (const e of lista) {
      if (!e || !e.nome || !e.carimbo) continue;
      const k = chave(e.nome);
      if (todas || k === minha) novo[k] = e.carimbo;
    }
    return novo;
  }

  const publico = { chave, matchesSeguros, decidir, anotarCarregadas };
  if (typeof module !== 'undefined') module.exports = publico;
  else self.XmAtualizador = publico;
})();
