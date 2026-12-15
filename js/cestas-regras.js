// Entregas de cestas — regras da página cestas.html sem DOM (o teste carrega este arquivo
// sozinho): ler a planilha, casar as colunas com os campos, filtrar a grade, agrupar o mesmo
// endereço e montar as linhas do relatório. O desenho da tela fica em js/cestas.js.

// Campos que a página reconhece. `chaves`: como a coluna costuma se chamar (sem acento,
// minúsculo, só letra e número). As curtas só valem iguais; as longas também dentro do nome.
const CST_CAMPOS = [
    { id: "nome",        rotulo: "Destinatário", chaves: ["destinatario", "nome", "colaborador", "funcionario", "beneficiario", "cliente", "favorecido", "nomecompleto"] },
    { id: "endereco",    rotulo: "Endereço",     chaves: ["endereco", "logradouro", "rua", "end", "enderecocompleto"] },
    { id: "numero",      rotulo: "Número",       chaves: ["numero", "n", "no", "num", "nro"] },
    { id: "complemento", rotulo: "Complemento",  chaves: ["complemento", "compl", "comp", "pontoreferencia", "pontodereferencia", "referencia"] },
    { id: "bairro",      rotulo: "Bairro",       chaves: ["bairro"] },
    { id: "cidade",      rotulo: "Cidade",       chaves: ["cidade", "municipio"] },
    { id: "cep",         rotulo: "CEP",          chaves: ["cep"] },
    { id: "telefone",    rotulo: "Telefone",     chaves: ["telefone", "celular", "fone", "contato", "whatsapp", "tel"] },
    { id: "documento",   rotulo: "Documento",    chaves: ["cpf", "documento", "rg", "doc"] },
    { id: "motorista",   rotulo: "Motorista",    chaves: ["motorista", "entregador", "rota", "responsavel", "veiculo", "placa"] },
    { id: "quantidade",  rotulo: "Quantidade",   chaves: ["quantidade", "qtd", "qtde", "quant", "cestas", "volumes", "qt"] },
    { id: "codigo",      rotulo: "Código",       chaves: ["codigo", "cod", "matricula", "pedido", "id", "registro", "chapa"] },
    { id: "observacao",  rotulo: "Observação",   chaves: ["observacao", "observacoes", "obs"] },
];

function cstNormalizar(v) {
    return String(v == null ? "" : v).normalize("NFD").replace(/[̀-ͯ]/g, "")
        .toLowerCase().replace(/[^a-z0-9]/g, "");
}

function cstTexto(v) {
    return String(v == null ? "" : v).replace(/\s+/g, " ").trim();
}

// Quão bem um cabeçalho combina com um campo: 3 igual, 2 começa com, 1 contém, 0 nada.
function _cstNota(cabecalho, campo) {
    const h = cstNormalizar(cabecalho);
    if (!h) return 0;
    let nota = 0;
    for (const k of campo.chaves) {
        if (h === k) return 3;
        if (k.length >= 4 && h.startsWith(k)) nota = Math.max(nota, 2);
        else if (k.length >= 4 && h.includes(k)) nota = Math.max(nota, 1);
    }
    return nota;
}

// Qual linha é o cabeçalho: entre as 15 primeiras, a que mais casa com os campos. Planilha
// que chega com título em cima ("Relação de cestas — dezembro") não quebra a leitura.
function cstAcharCabecalho(aoa) {
    let melhor = -1, nota = 0;
    const limite = Math.min(aoa.length, 15);
    for (let i = 0; i < limite; i++) {
        const linha = aoa[i] || [];
        let n = 0;
        for (const cel of linha) if (CST_CAMPOS.some((c) => _cstNota(cel, c) >= 2)) n++;
        if (n > nota) { nota = n; melhor = i; }
    }
    if (melhor >= 0) return melhor;
    for (let i = 0; i < limite; i++) {
        if ((aoa[i] || []).filter((c) => cstTexto(c)).length >= 2) return i;
    }
    return 0;
}

// Nomes das colunas: vazio vira "Coluna N", repetido ganha " (2)".
function cstColunas(linhaCabecalho) {
    const vistos = {};
    return (linhaCabecalho || []).map((c, i) => {
        let nome = cstTexto(c) || `Coluna ${i + 1}`;
        if (vistos[nome]) { vistos[nome]++; nome = `${nome} (${vistos[nome]})`; }
        else vistos[nome] = 1;
        return nome;
    });
}

// Sugestão de qual coluna é cada campo (a gestão confere e troca na tela). Cada coluna serve
// um campo só; empate fica com a coluna mais à esquerda.
function cstSugerirMapeamento(colunas) {
    const pares = [];
    colunas.forEach((col, i) => {
        CST_CAMPOS.forEach((campo, ordem) => {
            const n = _cstNota(col, campo);
            if (n > 0) pares.push({ campo: campo.id, i, n, ordem });
        });
    });
    pares.sort((a, b) => b.n - a.n || a.ordem - b.ordem || a.i - b.i);
    const mapa = {}, usadas = new Set();
    for (const p of pares) {
        if (mapa[p.campo] !== undefined || usadas.has(p.i)) continue;
        mapa[p.campo] = p.i;
        usadas.add(p.i);
    }
    return mapa;
}

// Linhas da planilha → o que vai pro servidor. `mapa`: campo → índice da coluna.
function cstMontarLinhas(aoa, idxCabecalho, mapa) {
    const colunas = cstColunas(aoa[idxCabecalho]);
    const linhas = [];
    for (let r = idxCabecalho + 1; r < aoa.length; r++) {
        const linha = aoa[r] || [];
        if (!linha.some((c) => cstTexto(c))) continue;
        const dados = {};
        colunas.forEach((col, i) => { const v = cstTexto(linha[i]); if (v) dados[col] = v; });
        const campos = {};
        for (const campo of CST_CAMPOS) {
            const i = mapa[campo.id];
            if (i === undefined || i === null || i === "") continue;
            let v = cstTexto(linha[Number(i)]);
            // CEP guardado como número no Excel perde o zero da frente (São Paulo: 01403-010 vira 1403010).
            if (campo.id === "cep" && /^\d{7}$/.test(v)) v = "0" + v;
            if (v) campos[campo.id] = v;
        }
        if (!campos.nome && !campos.endereco) continue;
        // Linha de total no pé da planilha não é cesta.
        if (!campos.endereco && /^(sub)?total\b/i.test(campos.nome || "")) continue;
        linhas.push({ campos, dados });
    }
    return { colunas, linhas };
}

// Planilha com uma aba por cidade: junta todas numa tabela só. Cada aba acha a própria linha
// dos títulos e as colunas casam pelo nome (aba com coluna a mais acrescenta no fim). A última
// coluna, "Aba", leva o nome da aba — a tela usa ela como cidade (uma aba por cidade).
function cstJuntarAbas(abas) {
    const cabecalho = [];
    const linhas = [];
    for (const aba of abas) {
        const aoa = aba.aoa || [];
        if (!aoa.some((l) => (l || []).some((c) => cstTexto(c)))) continue;
        const idx = cstAcharCabecalho(aoa);
        const cols = cstColunas(aoa[idx]);
        const destino = cols.map((col) => {
            let i = cabecalho.indexOf(col);
            if (i < 0) { cabecalho.push(col); i = cabecalho.length - 1; }
            return i;
        });
        for (let r = idx + 1; r < aoa.length; r++) {
            const linha = aoa[r] || [];
            if (!linha.some((c) => cstTexto(c))) continue;
            const nova = [];
            destino.forEach((d, i) => { nova[d] = linha[i] == null ? "" : linha[i]; });
            nova.aba = aba.nome;
            linhas.push(nova);
        }
    }
    const iAba = cabecalho.length;
    const total = iAba + 1;
    const fixa = (l) => { const o = []; for (let i = 0; i < total; i++) o[i] = l[i] == null ? "" : l[i]; o[iAba] = l.aba; return o; };
    return [cabecalho.concat(["Aba"])].concat(linhas.map(fixa));
}

// "Rua A, 10 - Apto 2" (sem bairro e cidade, que têm coluna própria na grade).
function cstEndereco(c) {
    c = c || {};
    let s = cstTexto(c.endereco);
    if (c.numero && !new RegExp("\\b" + String(c.numero).replace(/[^0-9A-Za-z]/g, "") + "\\b").test(s)) {
        s += (s ? ", " : "") + cstTexto(c.numero);
    }
    if (c.complemento) s += (s ? " - " : "") + cstTexto(c.complemento);
    return s;
}

// Chave do endereço pra achar entregas no mesmo lugar (mesma casa, cestas de duas pessoas).
// Sem rua, vale o complemento: entrega na portaria da empresa ("PORTARIA 02") junta todas de lá.
function cstChaveEndereco(c) {
    c = c || {};
    if (cstNormalizar(c.endereco)) return [c.endereco, c.numero, c.cidade].map(cstNormalizar).join("|");
    if (cstNormalizar(c.complemento)) return ["", "ref:" + cstNormalizar(c.complemento), cstNormalizar(c.cidade)].join("|");
    return null;
}

function cstLinkEndereco(c) {
    c = c || {};
    const partes = [cstEndereco(c), c.bairro, c.cidade, c.cep].map(cstTexto).filter(Boolean);
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(partes.join(", "));
}

function cstLinkPonto(lat, lng) {
    return `https://www.google.com/maps?q=${lat},${lng}`;
}

// Sempre duas casas; 100,00% só quando é 100% mesmo (arredonda pra baixo).
function cstPorcentagem(parte, total) {
    if (!total) return "0,00%";
    return (Math.floor(parte * 10000 / total) / 100).toFixed(2).replace(".", ",") + "%";
}

function cstDataHora(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return { data: "", hora: "" };
    const fmt = (op) => d.toLocaleString("pt-BR", Object.assign({ timeZone: "America/Sao_Paulo" }, op));
    return {
        data: fmt({ day: "2-digit", month: "2-digit", year: "numeric" }),
        hora: fmt({ hour: "2-digit", minute: "2-digit" }),
    };
}

// Grade: busca (destinatário, endereço, bairro, cidade, código, documento, recebedor),
// situação (pendentes | entregues | todas), motorista e cidade.
function cstFiltrar(entregas, baixaPorId, f) {
    f = f || {};
    const busca = cstNormalizar(f.busca);
    return entregas.filter((e) => {
        const c = e.campos || {};
        const b = e.baixa_id ? baixaPorId[e.baixa_id] : null;
        if (f.situacao === "pendentes" && e.baixa_id) return false;
        if (f.situacao === "entregues" && !e.baixa_id) return false;
        if (f.motorista && cstTexto(c.motorista) !== f.motorista) return false;
        if (f.cidade && cstTexto(c.cidade) !== f.cidade) return false;
        if (busca) {
            const alvo = cstNormalizar([c.nome, c.endereco, c.numero, c.bairro, c.cidade, c.codigo, c.documento,
                b ? b.recebedor_nome : "", b ? b.recebedor_documento : ""].join(" "));
            if (!alvo.includes(busca)) return false;
        }
        return true;
    });
}

// Endereço → ids das entregas nele (só endereço com mais de uma).
function cstGruposEndereco(entregas) {
    const grupos = {};
    for (const e of entregas) {
        const k = cstChaveEndereco(e.campos);
        if (!k) continue;
        (grupos[k] = grupos[k] || []).push(e.id);
    }
    for (const k of Object.keys(grupos)) if (grupos[k].length < 2) delete grupos[k];
    return grupos;
}

// Valores distintos de um campo, em ordem alfabética (filtros e lista de motoristas).
function cstValores(entregas, campo) {
    const s = new Set();
    for (const e of entregas) { const v = cstTexto((e.campos || {})[campo]); if (v) s.add(v); }
    return [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

// "Listas deste aparelho": a lista criada ou aberta pelo link da gestão vai pro topo, sem
// repetir (o código da gestão é a chave), guardando a data da primeira vez. No máximo 30.
function cstGuardarListaLocal(listas, nova) {
    if (!nova || !nova.codigo_gestao) return listas || [];
    const antes = (listas || []).find((l) => l.codigo_gestao === nova.codigo_gestao);
    const item = {
        nome: cstTexto(nova.nome) || (antes && antes.nome) || "Lista",
        codigo_gestao: nova.codigo_gestao,
        codigo_motorista: nova.codigo_motorista || (antes && antes.codigo_motorista) || "",
        em: (antes && antes.em) || nova.criada_em || Date.now(),
    };
    return [item].concat((listas || []).filter((l) => l.codigo_gestao !== nova.codigo_gestao)).slice(0, 30);
}

// Relatório: a linha inteira da planilha + a baixa. Lista sem colunas guardadas usa os campos.
function cstLinhasRelatorio(estado) {
    const colunas = (estado.colunas && estado.colunas.length) ? estado.colunas : null;
    const camposUsados = CST_CAMPOS.filter((c) => estado.entregas.some((e) => (e.campos || {})[c.id]));
    const baixaPorId = {};
    for (const b of estado.baixas || []) baixaPorId[b.id] = b;

    const cabecalho = ["Nº"].concat(colunas || camposUsados.map((c) => c.rotulo), [
        "Situação", "Data da baixa", "Hora", "Recebedor", "Documento do recebedor",
        "O que é da pessoa", "Motorista da baixa", "Local da baixa (pelo GPS)", "Latitude", "Longitude", "Precisão (m)", "Localização",
    ]);
    const linhas = estado.entregas.map((e, i) => {
        const b = e.baixa_id ? baixaPorId[e.baixa_id] : null;
        const origem = colunas ? colunas.map((col) => (e.dados || {})[col] || "")
            : camposUsados.map((c) => (e.campos || {})[c.id] || "");
        const dh = b ? cstDataHora(b.baixada_em) : { data: "", hora: "" };
        const temPonto = b && b.lat !== null && b.lat !== undefined && b.lng !== null && b.lng !== undefined;
        return [i + 1].concat(origem, [
            b ? "Entregue" : "Pendente",
            dh.data, dh.hora,
            b ? b.recebedor_nome : "",
            b ? b.recebedor_documento : "",
            b ? b.parentesco : "",
            b ? (b.motorista || "") : "",
            temPonto ? (b.local_endereco || "") : "",
            temPonto ? b.lat : "",
            temPonto ? b.lng : "",
            temPonto && b.precisao_m !== null && b.precisao_m !== undefined ? b.precisao_m : "",
            b ? (temPonto ? cstLinkPonto(b.lat, b.lng) : "Sem localização") : "",
        ]);
    });
    return [cabecalho].concat(linhas);
}

// ───── Cidades ─────

// "SANTA CECÍLIA" → "Santa Cecília" pra mostrar (botões de cidade e PDF). Já escrito com
// minúsculas fica como está.
function cstNomeCidade(v) {
    const s = cstTexto(v);
    if (!s || /[a-zà-ÿ]/.test(s)) return s;
    const minusculas = ["de", "da", "do", "das", "dos", "e"];
    return s.toLowerCase().split(" ").map((p, i) =>
        i > 0 && minusculas.includes(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
}

// Números do topo (total, entregues, pendentes, porcentagem) de um conjunto de entregas.
function cstResumo(entregas) {
    const total = entregas.length;
    const ok = entregas.filter((e) => e.baixa_id).length;
    return { total, ok, pend: total - ok, pct: cstPorcentagem(ok, total) };
}

// Botões de cidade: uma por valor da coluna cidade, com quanto falta em cada. Menos de duas
// cidades → lista vazia (não tem o que escolher).
function cstCidades(entregas) {
    const valores = cstValores(entregas, "cidade");
    if (valores.length < 2) return [];
    return valores.map((valor) => {
        const r = cstResumo(entregas.filter((e) => cstTexto((e.campos || {}).cidade) === valor));
        return { valor, nome: cstNomeCidade(valor), total: r.total, ok: r.ok, pend: r.pend, pct: r.pct };
    });
}

// ───── PDF ─────

// A fonte padrão do PDF só tem os caracteres do Latin-1 (os acentos do português estão lá).
// Aspas curvas, travessão etc. viram o equivalente simples; o resto que não cabe vira "?".
function cstPdfTexto(v) {
    return cstTexto(v)
        .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
        .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
        .replace(/[\u2013\u2014\u2212]/g, "-")
        .replace(/\u2026/g, "...")
        .replace(/[\u2022\u25CF]/g, "\u00B7")
        .replace(/[^\u0000-\u00FF]/gu, "?");
}

function cstTemPonto(b) {
    return !!b && b.lat !== null && b.lat !== undefined && b.lng !== null && b.lng !== undefined;
}

// Tudo o que o PDF mostra, já em texto. cidade = "" é a lista inteira.
//   entregues: por cidade, cada uma na ordem em que foi baixada (o caminho do dia);
//   pendentes: por cidade, na ordem da planilha.
function cstDadosPdf(estado, cidade) {
    const baixaPorId = {};
    for (const b of estado.baixas || []) baixaPorId[b.id] = b;
    const todas = estado.entregas || [];
    const entregas = cidade ? todas.filter((e) => cstTexto((e.campos || {}).cidade) === cidade) : todas;
    const valores = cstValores(entregas, "cidade");
    const porCidade = (lista) => {
        const grupos = valores.map((v) => ({ cidade: cstNomeCidade(v), valor: v, linhas: [] }));
        const sem = { cidade: "Sem cidade", valor: "", linhas: [] };
        for (const l of lista) (grupos.find((g) => g.valor === l.cidadeValor) || sem).linhas.push(l);
        return grupos.concat(sem).filter((g) => g.linhas.length);
    };
    const endereco = (c) => [cstEndereco(c), cstTexto(c.bairro)].filter(Boolean).join(" - ");

    const feitas = entregas.filter((e) => e.baixa_id && baixaPorId[e.baixa_id]).map((e) => {
        const c = e.campos || {};
        const b = baixaPorId[e.baixa_id];
        const dh = cstDataHora(b.baixada_em);
        const ponto = cstTemPonto(b);
        return {
            cidadeValor: cstTexto(c.cidade),
            quando: new Date(b.baixada_em).getTime() || 0,
            num: e.ordem,
            destinatario: cstTexto(c.nome),
            endereco: endereco(c),
            recebedor: cstTexto(b.recebedor_nome),
            documento: cstTexto(b.recebedor_documento),
            parentesco: cstTexto(b.parentesco),
            data: dh.data,
            hora: dh.hora,
            motorista: cstTexto(b.motorista),
            local: ponto ? (cstTexto(b.local_endereco) || "Endereço ainda não encontrado") : "Sem localização",
            coordenadas: ponto ? `${Number(b.lat).toFixed(5)}, ${Number(b.lng).toFixed(5)}` +
                (b.precisao_m !== null && b.precisao_m !== undefined ? ` · precisão ${b.precisao_m} m` : "") : "",
            link: ponto ? cstLinkPonto(b.lat, b.lng) : "",
            semLocal: !ponto,
        };
    }).sort((a, b) => a.quando - b.quando || a.num - b.num);

    const faltam = entregas.filter((e) => !e.baixa_id).map((e) => {
        const c = e.campos || {};
        const cep = cstTexto(c.cep);
        return { cidadeValor: cstTexto(c.cidade), num: e.ordem, destinatario: cstTexto(c.nome), endereco: endereco(c), cep: /^\d{8}$/.test(cep) ? cep.slice(0, 5) + "-" + cep.slice(5) : cep };
    }).sort((a, b) => a.num - b.num);

    return {
        titulo: cstTexto(estado.nome) || "Entregas",
        cidade: cidade ? cstNomeCidade(cidade) : "",
        motorista: cstTexto((estado.motorista || {}).nome),
        resumo: cstResumo(entregas),
        cidades: valores.length > 1 ? cstCidades(entregas) : [],
        entregues: porCidade(feitas),
        pendentes: porCidade(faltam),
        semLocal: feitas.filter((l) => l.semLocal).length,
    };
}

// ───── Baixa sem internet ─────
// A baixa confirmada sem sinal fica guardada no aparelho (fila) e vai pro sistema quando a
// internet voltar. Enquanto isso a grade mostra as entregas dela como entregues, com a baixa
// marcada `guardada`. Item da fila: { cliente_id, feita_em, corpo } — corpo é o mesmo POST
// da baixa. Entrega que o servidor já mostra baixada fica como está: quem decide é ele, quando
// a guardada chegar (ver modules/cestas/rotas.js, da_fila).
function cstComFila(estado, fila) {
    if (!estado || !Array.isArray(fila) || !fila.length) return estado;
    const livre = {};
    for (const e of estado.entregas || []) if (!e.baixa_id) livre[e.id] = true;
    const baixas = (estado.baixas || []).slice();
    const marca = {};
    for (const item of fila) {
        const c = (item && item.corpo) || {};
        if (!item || !item.cliente_id || !Array.isArray(c.ids)) continue;
        const id = "g:" + item.cliente_id;
        const ids = c.ids.map(Number).filter((x) => livre[x] && !marca[x]);
        if (!ids.length) continue;
        const temPonto = c.lat !== null && c.lat !== undefined && c.lng !== null && c.lng !== undefined;
        baixas.push({
            id,
            recebedor_nome: cstTexto(c.recebedor_nome),
            recebedor_documento: cstTexto(c.recebedor_documento),
            parentesco: c.parentesco === "Outro" && cstTexto(c.parentesco_outro) ? "Outro: " + cstTexto(c.parentesco_outro) : cstTexto(c.parentesco),
            motorista: cstTexto(c.motorista),
            lat: temPonto ? Number(c.lat) : null,
            lng: temPonto ? Number(c.lng) : null,
            precisao_m: temPonto && c.precisao_m !== null && c.precisao_m !== undefined ? Number(c.precisao_m) : null,
            baixada_em: item.feita_em,
            local_endereco: null,
            guardada: true,
        });
        for (const x of ids) marca[x] = id;
    }
    const entregas = (estado.entregas || []).map((e) => (marca[e.id] ? Object.assign({}, e, { baixa_id: marca[e.id] }) : e));
    return Object.assign({}, estado, { entregas, baixas });
}

// Baixa que veio pela fila e chegou mais de 1 min depois de confirmada: o detalhe diz quando
// chegou ("feita sem internet").
function cstChegouDepois(b) {
    if (!b || !b.enviada_em || !b.baixada_em) return false;
    return new Date(b.enviada_em).getTime() - new Date(b.baixada_em).getTime() > 60000;
}
