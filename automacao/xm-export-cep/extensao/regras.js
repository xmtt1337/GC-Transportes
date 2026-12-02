// XM - Export com CEP: as contas, sem tela e sem SPX (testes em ../testes/regras.test.js).
//
// Desde 02/12/2026 o export do Rastreio de pedidos do SPX ("Forward Order") vem sem Zipcode Name,
// Postal Code, nome, endereço e lat/long: as colunas sumiram. O CEP de cada pedido continua no
// Romaneio das ATs ("Br AT Romaneio V2": NÚMERO DO PEDIDO + CEP). Aqui o Forward Order ganha de
// volta Zipcode Name (8 dígitos) e Postal Code (00000-000) no fim, pelo código do pedido. O resto
// do arquivo sai byte a byte igual.

(function (raiz) {
  const RE_COD = /^BR\d{8,}[A-Z]?$/i;
  const COL_PEDIDO = ['order id', 'sls tracking number', 'spx tracking number', 'spx tn'];
  const DIA = 86400;

  const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();

  /** Um CEP só, 8 dígitos ("89000-001" → "89000001"); lista de CEPs ou lixo → "". */
  function cepUnico(v) {
    const partes = String(v == null ? '' : v).split(/[,;|]+/).map((p) => p.replace(/\D/g, '')).filter(Boolean);
    if (partes.length !== 1) return '';
    const d = partes[0];
    if (d.length === 8) return d;
    if (d.length === 7) return `0${d}`; // o Excel come o zero da frente
    return '';
  }

  const cepComTraco = (c) => (c && c.length === 8 ? `${c.slice(0, 5)}-${c.slice(5)}` : c || '');

  /** CSV → linhas (aspas, aspas dobradas, quebra de linha dentro de aspas). Separador pela 1ª linha. */
  function lerCsv(texto) {
    let t = String(texto == null ? '' : texto);
    const bom = t.charCodeAt(0) === 0xFEFF;
    if (bom) t = t.slice(1);
    const fim = t.search(/\r?\n/);
    const primeira = fim < 0 ? t : t.slice(0, fim);
    const sep = (primeira.match(/;/g) || []).length > (primeira.match(/,/g) || []).length ? ';' : ',';
    const eol = /\r\n/.test(t.slice(0, (fim < 0 ? 0 : fim) + 2)) ? '\r\n' : '\n';
    const linhas = [];
    let linha = [];
    let campo = '';
    let aspas = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (aspas) {
        if (c === '"') {
          if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false;
        } else campo += c;
      } else if (c === '"') aspas = true;
      else if (c === sep) { linha.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && t[i + 1] === '\n') i++;
        linha.push(campo); linhas.push(linha); linha = []; campo = '';
      } else campo += c;
    }
    if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
    return { linhas, sep, eol, bom };
  }

  /** Linhas → CSV, com aspas só onde precisa. */
  function escreverCsv(linhas, sep = ',', eol = '\r\n', bom = true) {
    const q = (v) => {
      const s = String(v == null ? '' : v);
      return /["\r\n]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return (bom ? '﻿' : '') + linhas.map((l) => l.map(q).join(sep)).join(eol) + eol;
  }

  /** O que é o arquivo, pelo cabeçalho (procura nas 10 primeiras linhas). */
  function classificar(grid) {
    for (let i = 0; i < Math.min(grid.length, 10); i++) {
      const cab = (grid[i] || []).map(norm);
      const pedido = cab.indexOf('numero do pedido');
      const cep = cab.indexOf('cep');
      if (pedido >= 0 && cep >= 0) return { tipo: 'romaneio', cab: i, col: pedido, colCep: cep };
      const spx = cab.indexOf('spx tracking num');
      const zip = cab.indexOf('zipcode');
      if (spx >= 0 && zip >= 0) return { tipo: 'at', cab: i, col: spx, colCep: zip };
      for (const nome of COL_PEDIDO) {
        const col = cab.indexOf(nome);
        if (col < 0) continue;
        const temBR = grid.slice(i + 1, i + 60).some((l) => RE_COD.test(String((l || [])[col] == null ? '' : l[col]).trim()));
        if (temBR) return { tipo: 'pedidos', cab: i, col };
      }
    }
    return null;
  }

  /** Romaneio (ou "Exportar AT", só AT de um CEP) → Map(código → CEP). Acumula em `m`, se vier. */
  function cepsDe(grid, pos, m = new Map()) {
    for (let i = pos.cab + 1; i < grid.length; i++) {
      const l = grid[i] || [];
      const cod = String(l[pos.col] == null ? '' : l[pos.col]).trim().toUpperCase();
      const cep = cepUnico(l[pos.colCep]);
      if (cod && cep && !m.has(cod)) m.set(cod, cep);
    }
    return m;
  }

  /**
   * O Forward Order com o CEP de volta: preenche (ou cria no fim) "Zipcode Name" e "Postal Code",
   * como o export trazia antes. Célula que já tinha CEP fica como está.
   */
  function completar(grid, pos, mapa) {
    const out = grid.map((l) => (l || []).slice());
    const cab = out[pos.cab];
    const nomes = cab.map(norm);
    let largura = 0;
    for (const l of out) largura = Math.max(largura, l.length);
    let iZip = nomes.indexOf('zipcode name');
    if (iZip < 0) { iZip = largura; largura++; }
    let iPostal = nomes.indexOf('postal code');
    if (iPostal < 0) { iPostal = largura; largura++; }
    for (const l of out) while (l.length < largura) l.push('');
    cab[iZip] = cab[iZip] || 'Zipcode Name';
    cab[iPostal] = cab[iPostal] || 'Postal Code';
    const sem = [];
    let pedidos = 0;
    for (let i = pos.cab + 1; i < out.length; i++) {
      const l = out[i];
      const cod = String(l[pos.col] == null ? '' : l[pos.col]).trim().toUpperCase();
      if (!cod) continue;
      pedidos++;
      const cep = mapa.get(cod);
      if (!cep) { if (!String(l[iZip]).trim()) sem.push(cod); continue; }
      if (!String(l[iZip]).trim()) l[iZip] = cep;
      if (!String(l[iPostal]).trim()) l[iPostal] = cepComTraco(cep);
    }
    return { grid: out, iZip, iPostal, pedidos, sem };
  }

  /** "AAAA-MM-DD" → segundos da meia-noite de São Paulo. */
  const meiaNoite = (dia) => Math.floor(Date.parse(`${dia}T00:00:00-03:00`) / 1000);

  /** AAAA-MM-DD + n dias. */
  function somarDias(dia, n) {
    const d = new Date(`${dia}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  /**
   * Entregas de `de` até `ate` (os dois dias inteiros), como o filtro "Data da entrega" do SPX:
   * meia-noite do primeiro dia até a meia-noite do dia seguinte ao último.
   */
  function faixaEntrega(de, ate) {
    const ini = meiaNoite(de);
    const fimDia = somarDias(ate, 1);
    const fim = meiaNoite(fimDia);
    return { ini, fim, de, ate, iniTexto: `${de} 00:00:00`, fimTexto: `${fimDia} 00:00:00` };
  }

  /** ATs a ler para as entregas do intervalo: começa `folga` dias antes (pedido que ficou de um dia pro outro). */
  function faixaAts(de, ate, folga) {
    const ini = meiaNoite(somarDias(de, -folga));
    return { ini, fim: meiaNoite(somarDias(ate, 1)) - 1 };
  }

  /** Dias válidos e na ordem; no máximo `max` dias. Devolve a mensagem de erro, ou "". */
  function conferirDatas(de, ate, max = 31) {
    const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
    if (!ok(de) || !ok(ate)) return 'Escolha a data de início e a de fim.';
    if (ate < de) return 'A data de fim é antes da de início.';
    if ((meiaNoite(ate) - meiaNoite(de)) / DIA + 1 > max) return `No máximo ${max} dias de uma vez.`;
    return '';
  }

  /** Nome do arquivo: Forward Order com CEP, DD-MM a DD-MM-AAAA. */
  function nomeArquivo(de, ate) {
    const br = (d) => `${d.slice(8, 10)}-${d.slice(5, 7)}`;
    return de === ate
      ? `export_forward_order_com_CEP_${br(de)}-${de.slice(0, 4)}.csv`
      : `export_forward_order_com_CEP_${br(de)}_a_${br(ate)}-${ate.slice(0, 4)}.csv`;
  }

  // ── arquivo baixado do SPX: CSV solto ou .zip com um ou mais CSVs ──────────
  // O Romaneio vem em .zip (02/12/2026: br_assignment_task_romaneio_<dia>.csv e um _1.csv). Lido
  // sem biblioteca: diretório central do zip + DecompressionStream('deflate-raw').

  /** Bytes → texto: UTF-8 (o BOM fica, para o arquivo voltar igual); se não for UTF-8, Windows-1252. */
  function textoDe(u8) {
    try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(u8); } catch { /* segue */ }
    return new TextDecoder('windows-1252').decode(u8);
  }

  /** Entradas do zip pelo diretório central (vale também com "data descriptor"). */
  function entradasDoZip(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let fim = -1;
    for (let p = u8.length - 22; p >= Math.max(0, u8.length - 65557); p -= 1) {
      if (dv.getUint32(p, true) === 0x06054b50) { fim = p; break; }
    }
    if (fim < 0) throw new Error('O arquivo do SPX veio como .zip, mas não deu para abrir.');
    const qtd = dv.getUint16(fim + 10, true);
    let p = dv.getUint32(fim + 16, true);
    const saida = [];
    for (let i = 0; i < qtd && p + 46 <= u8.length; i += 1) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const metodo = dv.getUint16(p + 10, true);
      const compactado = dv.getUint32(p + 20, true);
      const nLen = dv.getUint16(p + 28, true);
      const xLen = dv.getUint16(p + 30, true);
      const cLen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const nome = new TextDecoder('utf-8').decode(u8.subarray(p + 46, p + 46 + nLen));
      const ini = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      saida.push({ nome, metodo, dados: u8.subarray(ini, ini + compactado) });
      p += 46 + nLen + xLen + cLen;
    }
    return saida;
  }

  async function abrirEntrada(e) {
    if (e.metodo === 0) return e.dados;
    if (e.metodo !== 8) throw new Error(`O zip do SPX veio compactado de um jeito que a extensão não lê (${e.nome}).`);
    const fluxo = new Blob([e.dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(fluxo).arrayBuffer());
  }

  /** Os CSVs de um arquivo baixado (zip → cada .csv de dentro, na ordem do nome; senão o próprio texto). */
  async function textosDoArquivo(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (!(u8[0] === 0x50 && u8[1] === 0x4b)) return [textoDe(u8)];
    // "x.csv" antes de "x_1.csv", "x_2.csv"... (compara sem a extensão)
    const semExt = (e) => e.nome.replace(/\.csv$/i, '');
    const csvs = entradasDoZip(u8).filter((e) => /\.csv$/i.test(e.nome)).sort((a, b) => semExt(a).localeCompare(semExt(b), 'en', { numeric: true }));
    if (!csvs.length) throw new Error('O zip do SPX não tinha nenhum .csv.');
    const textos = [];
    for (const e of csvs) textos.push(textoDe(await abrirEntrada(e)));
    return textos;
  }

  /**
   * Vários CSVs do mesmo export (o SPX divide arquivo grande) → um só: o cabeçalho do primeiro e as
   * linhas de todos. Arquivo com cabeçalho diferente do primeiro dá erro (não mistura colunas).
   */
  function juntarCsvs(textos) {
    let base = null;
    for (const t of textos) {
      const r = lerCsv(t);
      if (!r.linhas.length) continue;
      if (!base) { base = r; continue; }
      if (r.linhas[0].join('\u0001') !== base.linhas[0].join('\u0001')) throw new Error('O SPX dividiu o export em arquivos com colunas diferentes.');
      base.linhas.push(...r.linhas.slice(1).filter((l) => l.some((v) => String(v).trim())));
    }
    return base || { linhas: [], sep: ',', eol: '\n', bom: true };
  }

  const api = {
    cepUnico, cepComTraco, lerCsv, escreverCsv, classificar, cepsDe, completar,
    meiaNoite, somarDias, faixaEntrega, faixaAts, conferirDatas, nomeArquivo,
    textoDe, entradasDoZip, textosDoArquivo, juntarCsvs,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.XMCep = api;
})(typeof self !== 'undefined' ? self : this);
