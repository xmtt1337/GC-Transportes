// ───── TELA ADMIN PAGAMENTOS ─────
let _pagMes      = new Date().getMonth() + 1;
let _pagAno      = new Date().getFullYear();
let _pagQuinzena = null;
let _pagRows     = []; // a quinzena inteira; a busca por entregador só recorta a tabela
let _pagReqId    = 0; // descarta resposta de período trocado antes do fetch anterior voltar

function abrirAdminPagamentos(event) {
    if (event) event.preventDefault();
    _pagQuinzena = null;
    _pagReqId++; // resposta ainda pendente não pode pintar a tela sem quinzena escolhida
    _pagMarcarQuinzena(null);
    document.getElementById("pag-empty").innerText = "Selecione o mês, ano e quinzena para ver os pagamentos.";
    document.getElementById("pag-empty").style.display = "";
    document.getElementById("pag-resultado").style.display = "none";
    _iniciarSelectsPag();
    mostrarTela("tela-admin-pagamentos");
}

function _iniciarSelectsPag() {
    xmPreencherAnos(document.getElementById("pag-ano"), 2, _pagAno); // até o ano que vem (js/anos.js)
    document.getElementById("pag-mes").value = _pagMes;
}

function selecionarQuinzenaPag(q) {
    _pagQuinzena = q;
    _pagMarcarQuinzena(q);
    buscarPagamentos();
}

/** Alternador reto 1ª/2ª quinzena: marca o botão escolhido (null = nenhum). */
function _pagMarcarQuinzena(q) {
    for (const n of [1, 2]) {
        const b = document.getElementById(`pag-btn-${n}q`);
        b.classList.toggle("active", q === n);
        b.setAttribute("aria-pressed", q === n ? "true" : "false");
    }
}

function _pagEsc(t) {
    return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** Chave Pix em texto, podendo quebrar só antes do @ e do ponto (e-mail não parte no meio). */
function _pagChavePix(chave) {
    return _pagEsc(chave).replace(/([@.])/g, "<wbr>$1");
}

// Tipo da chave Pix como vem de dados_entregadores (cpf, cnpj, email, telefone, aleatorio),
// escrito por extenso e sem pílula colorida.
const _PAG_TIPO_PIX = { cpf: "CPF", cnpj: "CNPJ", email: "E-mail", telefone: "Telefone", aleatorio: "Aleatória" };
function _pagTipoPix(tipo) {
    const t = String(tipo || "").trim();
    return _PAG_TIPO_PIX[t.toLowerCase()] || _pagEsc(t);
}

/** Conferência da NF em texto: só "Diverge" ganha cor (é erro). */
function _pagConferencia(d) {
    if (!d.emitiu_nf) return `<span class="pag-mudo">Não enviou</span>`;
    if (d.status_nf === "confere") return "Confere";
    if (d.status_nf === "diverge") return `<span class="pag-erro">Diverge</span>`;
    return `<span class="pag-mudo">—</span>`;
}

/** Linha do topo: quantos entregadores e os totais, rótulo apagado e valor na cor normal. */
function _pagContadorHtml(data) {
    const bruto = data.reduce((s, d) => s + (d.total_num || 0), 0);
    const ant   = data.reduce((s, d) => s + (d.antecipado_num || 0), 0);
    const liq   = data.reduce((s, d) => s + (d.liquido_num != null ? d.liquido_num : d.total_num || 0), 0);
    const item  = (rotulo, valor) => `<span>${rotulo} <strong>${moedaJS(valor)}</strong></span>`;
    return `<span><strong>${data.length}</strong> entregadores</span>` +
        item("Bruto", bruto) + (ant > 0 ? item("Antecipado", ant) : "") + item("Líquido", liq);
}

function buscarPagamentos() {
    if (!_pagQuinzena) {
        document.getElementById("pag-empty").innerText = "Selecione a quinzena (1ª ou 2ª) antes de buscar.";
        document.getElementById("pag-empty").style.display = "";
        return;
    }
    const mes = document.getElementById("pag-mes").value;
    const ano = document.getElementById("pag-ano").value;
    _pagMes = parseInt(mes); _pagAno = parseInt(ano);
    const reqId    = ++_pagReqId;
    const empty    = document.getElementById("pag-empty");
    const resultado = document.getElementById("pag-resultado");
    skMostrar(empty);
    empty.style.display = "";
    resultado.style.display = "none";
    _pagRows = [];

    fetch(`${API}/admin/pagamentos?mes=${mes}&ano=${ano}&quinzena=${_pagQuinzena}`, {
        headers: { "Authorization": "Bearer " + token }
    }).then(r => r.json())
    .then(data => {
        if (reqId !== _pagReqId) return; // período já mudou de novo — resposta desatualizada, ignora
        if (data.error) { skFim(empty, data.error); return; }
        if (!data.length) { skFim(empty, "Nenhum entregador com valor neste período."); return; }
        empty.style.display = "none";
        resultado.style.display = "";

        document.getElementById("pag-counter").innerHTML = _pagContadorHtml(data);

        _pagRows = data;
        _pagRenderTabela();
        _buscarStatusQuinzena();
    }).catch(() => { if (reqId === _pagReqId) skFim(empty, "Erro ao carregar pagamentos."); });
}

// Os totais do contador são da quinzena inteira; a busca só recorta as linhas.
function _pagRenderTabela() {
    const data = finFiltrarPorEntregador(_pagRows, finTermoBusca("pag-busca"), d => d.nome);
    const sem = `<span class="pag-sem-cad">—</span>`;
    document.getElementById("pag-tbody").innerHTML = !data.length ? finLinhaSemResultado(10) : data.map(d => {
        const temAnt = (d.antecipado_num || 0) > 0;
        const pdf = (d.nota_id && d.tem_pdf)
            ? `<button type="button" class="pag-acao" onclick="_pagBaixarNFPdf(${Number(d.nota_id)}, '${String(d.nome).replace(/[^\wÀ-ÿ .-]/g, "")}')" title="Baixar o PDF anexado">PDF</button>`
            : sem;
        return `<tr>
            <td class="adm-nf-entregador">${_pagEsc(d.nome)}</td>
            <td class="pag-num">${_pagEsc(d.total)}</td>
            <td class="pag-num${temAnt ? "" : " pag-mudo"}">${temAnt ? _pagEsc(d.antecipado) : "—"}</td>
            <td class="pag-num pag-liq">${_pagEsc(d.liquido || d.total)}</td>
            <td class="pag-doc">${d.documento ? _pagEsc(d.documento) : sem}</td>
            <td class="pag-pix">${d.chave_pix ? _pagChavePix(d.chave_pix) : sem}</td>
            <td class="pag-mudo">${_pagTipoPix(d.tipo_pix) || "—"}</td>
            <td>${_pagConferencia(d)}</td>
            <td>${finAnexadaEmHtml(d.anexada_em)}</td>
            <td>${pdf}</td>
        </tr>`;
    }).join("");
}

function _buscarStatusQuinzena() {
    const reqId = _pagReqId;
    const mes = document.getElementById("pag-mes").value;
    const ano = document.getElementById("pag-ano").value;
    fetch(`${API}/admin/pagamentos/quinzena?mes=${mes}&ano=${ano}&quinzena=${_pagQuinzena}`, {
        headers: { "Authorization": "Bearer " + token }
    }).then(r => r.json()).then(d => {
        // Sem isso o "Pago"/botão Pagar de uma quinzena aparece em cima da tabela da outra.
        if (reqId !== _pagReqId) return;
        _renderStatusPagBtn(d);
    }).catch(() => {});
}

function _renderStatusPagBtn(d) {
    const btn      = document.getElementById("pag-pagar-btn");
    const pagoDiv  = document.getElementById("pag-status-pago");
    const pagoData = document.getElementById("pag-pago-data");
    if (d.status === "pago") {
        btn.style.display   = "none";
        pagoDiv.style.display = "flex";
        const dt = d.data_pagamento ? new Date(d.data_pagamento).toLocaleDateString("pt-BR") : "—";
        pagoData.innerText  = dt;
    } else {
        btn.style.display   = "";
        pagoDiv.style.display = "none";
    }
}

function _pagarQuinzena() {
    if (!_pagQuinzena) return;
    gcConfirm("Marcar a quinzena inteira como PAGA?", () => {
        const mes = document.getElementById("pag-mes").value;
        const ano = document.getElementById("pag-ano").value;
        fetch(`${API}/admin/pagamentos/quinzena`, {
            method: "PATCH",
            headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
            body: JSON.stringify({ mes: parseInt(mes), ano: parseInt(ano), quinzena: _pagQuinzena, status: "pago" })
        }).then(r => r.json()).then(d => {
            if (d.error) return gcAlert(d.error);
            _renderStatusPagBtn(d);
        }).catch(() => gcAlert("Erro ao salvar status."));
    }, "Confirmar Pagamento", "Marcar como Pago");
}

function _desfazerPagamento() {
    if (!_pagQuinzena) return;
    gcConfirm("Desfazer o pagamento desta quinzena?", () => {
        const mes = document.getElementById("pag-mes").value;
        const ano = document.getElementById("pag-ano").value;
        fetch(`${API}/admin/pagamentos/quinzena`, {
            method: "PATCH",
            headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
            body: JSON.stringify({ mes: parseInt(mes), ano: parseInt(ano), quinzena: _pagQuinzena, status: "pendente" })
        }).then(r => r.json()).then(d => {
            if (d.error) return gcAlert(d.error);
            _renderStatusPagBtn(d);
        }).catch(() => gcAlert("Erro ao desfazer."));
    }, null, "Desfazer");
}

function _pagBaixarNFPdf(id, nome) {
    fetch(`${API}/nota/pdf/${id}`, { headers: { "Authorization": "Bearer " + token } })
    .then(r => { if (!r.ok) throw new Error(); return r.blob(); })
    .then(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `NF ${_pagQuinzena}Q ${String(_pagMes).padStart(2, "0")}-${_pagAno}${nome ? " - " + nome : ""}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    })
    .catch(() => gcAlert("PDF não disponível para esta nota. Notas anexadas antes desta atualização não têm o arquivo salvo."));
}

function _baixarCsvPagamentos() {
    const mes      = document.getElementById("pag-mes").value;
    const ano      = document.getElementById("pag-ano").value;
    const quinzena = _pagQuinzena;
    if (!quinzena) return;
    const url = `${API}/admin/pagamentos/csv?mes=${mes}&ano=${ano}&quinzena=${quinzena}`;
    const a   = document.createElement("a");
    a.href    = url;
    a.setAttribute("download", `pagamentos_${mes}_${ano}_q${quinzena}.csv`);
    const headers = new Headers({ "Authorization": "Bearer " + token });
    fetch(url, { headers })
        .then(r => {
            if (!r.ok) return r.json().then(d => { gcAlert(d.error || "Erro ao gerar CSV."); throw new Error(); });
            return r.blob();
        })
        .then(blob => {
            const link = document.createElement("a");
            link.href  = URL.createObjectURL(blob);
            link.download = `pagamentos_${mes}_${ano}_q${quinzena}.csv`;
            link.click();
            URL.revokeObjectURL(link.href);
        })
        .catch(() => {});
}

function _exportarNFsXlsx() {
    if (!_admNFRows.length) return;
    const hoje = new Date();
    const carimbo = `${hoje.getFullYear()}${String(hoje.getMonth()+1).padStart(2,"0")}${String(hoje.getDate()).padStart(2,"0")}`;

    const data = _admNFRows.map(nf => ({
        "Entregador":      nf.user_name || nf.username || "",
        "Status":          nf.status === "confere" ? "Confere" : nf.status === "diverge" ? "Diverge" : "Pendente",
        "Valor NF":        nf.valor || "",
        "Data Emissão":    nf.emissao || "",
        "CNPJ":            nf.cnpj || "",
        "Emissor":         nf.emissor || "",
        "Nº NF":           nf.numero_nf || "",
        "Chave de Acesso": nf.chave_acesso || "",
        "Tomador":         nf.tomador || "",
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Notas Fiscais");
    XLSX.writeFile(wb, `notas_fiscais_${carimbo}.xlsx`);
}
