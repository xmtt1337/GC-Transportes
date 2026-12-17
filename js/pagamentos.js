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
    document.getElementById("pag-btn-1q").classList.remove("active");
    document.getElementById("pag-btn-2q").classList.remove("active");
    document.getElementById("pag-empty").innerText = "Selecione o mês, ano e quinzena para ver os pagamentos.";
    document.getElementById("pag-empty").style.display = "";
    document.getElementById("pag-resultado").style.display = "none";
    _iniciarSelectsPag();
    mostrarTela("tela-admin-pagamentos");
}

function _iniciarSelectsPag() {
    const selAno   = document.getElementById("pag-ano");
    const anoAtual = new Date().getFullYear();
    selAno.innerHTML = "";
    for (let a = anoAtual - 2; a <= anoAtual; a++) {
        const opt = document.createElement("option");
        opt.value = a; opt.textContent = a;
        if (a === _pagAno) opt.selected = true;
        selAno.appendChild(opt);
    }
    document.getElementById("pag-mes").value = _pagMes;
}

function selecionarQuinzenaPag(q) {
    _pagQuinzena = q;
    document.getElementById("pag-btn-1q").classList.toggle("active", q === 1);
    document.getElementById("pag-btn-2q").classList.toggle("active", q === 2);
    buscarPagamentos();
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

        const totalBruto  = data.reduce((s, d) => s + (d.total_num || 0), 0);
        const totalAnt    = data.reduce((s, d) => s + (d.antecipado_num || 0), 0);
        const totalLiq    = data.reduce((s, d) => s + (d.liquido_num != null ? d.liquido_num : d.total_num || 0), 0);
        document.getElementById("pag-counter").innerHTML =
            `${data.length} entregadores &nbsp;·&nbsp; Bruto: <strong>${moedaJS(totalBruto)}</strong>` +
            (totalAnt > 0 ? ` &nbsp;·&nbsp; Antecipado: <strong style="color:#fb923c">${moedaJS(totalAnt)}</strong>` : "") +
            ` &nbsp;·&nbsp; Líquido: <strong style="color:#22c55e">${moedaJS(totalLiq)}</strong>`;

        _pagRows = data;
        _pagRenderTabela();
        _buscarStatusQuinzena();
    }).catch(() => { if (reqId === _pagReqId) skFim(empty, "Erro ao carregar pagamentos."); });
}

// Os totais do contador são da quinzena inteira; a busca só recorta as linhas.
function _pagRenderTabela() {
    const data = finFiltrarPorEntregador(_pagRows, finTermoBusca("pag-busca"), d => d.nome);
    document.getElementById("pag-tbody").innerHTML = !data.length ? finLinhaSemResultado(10) : data.map(d => {
        const temAnt = (d.antecipado_num || 0) > 0;
        let confBadge;
        if (!d.emitiu_nf) {
            confBadge = `<span class="adm-nf-badge pendente">Não enviou</span>`;
        } else if (d.status_nf === "confere") {
            confBadge = `<span class="adm-nf-badge confere">✓ Confere</span>`;
        } else if (d.status_nf === "diverge") {
            confBadge = `<span class="adm-nf-badge diverge">⚠ Diverge</span>`;
        } else {
            confBadge = `<span class="adm-nf-badge pendente">—</span>`;
        }
        const pdfBtn = (d.nota_id && d.tem_pdf)
            ? `<button class="adm-nf-pdf-btn" onclick="_pagBaixarNFPdf(${d.nota_id}, '${String(d.nome).replace(/[^\wÀ-ÿ .-]/g, "")}')" title="Baixar o PDF anexado">
                   <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                   PDF
               </button>`
            : `<span class="pag-sem-cad">—</span>`;
        return `<tr>
            <td class="adm-nf-entregador">${d.nome}</td>
            <td class="pag-valor" style="color:#94a3b8">${d.total}</td>
            <td class="pag-valor" style="color:${temAnt ? '#fb923c' : '#7b98b5'}">${temAnt ? d.antecipado : '—'}</td>
            <td class="pag-valor" style="color:#22c55e;font-weight:700">${d.liquido || d.total}</td>
            <td class="pag-doc">${d.documento || '<span class="pag-sem-cad">—</span>'}</td>
            <td class="pag-pix">${d.chave_pix || '<span class="pag-sem-cad">—</span>'}</td>
            <td>${d.tipo_pix ? `<span class="pag-pix-badge">${d.tipo_pix}</span>` : '<span class="pag-sem-cad">—</span>'}</td>
            <td>${confBadge}</td>
            <td>${finAnexadaEmHtml(d.anexada_em)}</td>
            <td>${pdfBtn}</td>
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
