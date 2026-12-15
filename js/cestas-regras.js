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
        "O que é da pessoa", "Motorista da baixa", "Latitude", "Longitude", "Precisão (m)", "Localização",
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
            temPonto ? b.lat : "",
            temPonto ? b.lng : "",
            temPonto && b.precisao_m !== null && b.precisao_m !== undefined ? b.precisao_m : "",
            b ? (temPonto ? cstLinkPonto(b.lat, b.lng) : "Sem localização") : "",
        ]);
    });
    return [cabecalho].concat(linhas);
}
