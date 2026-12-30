// ───── CUSTOM MODALS ─────
const _gcOverlayStyle = "position:fixed;top:0;left:0;width:100%;height:100%;z-index:99999;background:rgba(1,4,9,0.78);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box";
const _gcCardStyle    = "background:#161b22;border:1px solid rgba(255,255,255,0.1);border-radius:2px;padding:26px 28px 22px;max-width:420px;width:100%;box-shadow:0 24px 48px rgba(0,0,0,0.7);font-family:Inter,system-ui,sans-serif";
const _gcTitleStyle   = "font-size:15px;font-weight:700;color:#e6edf3;margin-bottom:8px";
const _gcMsgStyle     = "font-size:14px;color:#8b949e;line-height:1.6;margin-bottom:22px;white-space:pre-line";
const _gcBtnsStyle    = "display:flex;gap:10px;justify-content:flex-end";
const _gcBtnOkStyle   = "background:#4493f8;color:#fff;border:none;border-radius:2px;padding:9px 22px;font-size:14px;font-weight:600;cursor:pointer;font-family:inherit";
const _gcBtnCxStyle   = "background:rgba(255,255,255,0.05);color:#8b949e;border:1px solid rgba(255,255,255,0.1);border-radius:2px;padding:9px 20px;font-size:14px;font-weight:600;cursor:pointer;font-family:inherit";

// Senha temporária aparece uma vez só — não fica guardada em lugar de onde dê pra consultar
// depois, de propósito. Por isso este modal existe separado do gcAlert: ele obriga a olhar,
// facilita copiar, e avisa que fechar sem anotar significa gerar outra.
// textoCopiar (opcional): o que o Copiar põe na área de transferência, no lugar do padrão.
function gcSenhaGerada(lista, titulo, textoCopiar) {
    const linhas = Array.isArray(lista) ? lista : [lista];
    const texto = textoCopiar || linhas.map(l => `${l.name || l.username}\nUsuário: ${l.username}\nSenha: ${l.senha_temporaria}`).join("\n\n");
    const umSo = linhas.length === 1;

    return new Promise(resolve => {
        const overlay = document.createElement("div");
        overlay.setAttribute("style", _gcOverlayStyle);
        const corpo = umSo
            ? `<div style="text-align:center;margin:18px 0 20px">
                   <div style="font-size:12px;color:#8b949e;margin-bottom:4px">${_gcEsc(linhas[0].name || "")}</div>
                   <div style="font-size:13px;color:#c9d1d9;margin-bottom:12px">Usuário <strong style="color:#e6edf3">${_gcEsc(linhas[0].username)}</strong></div>
                   <div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:26px;font-weight:700;letter-spacing:.06em;color:#4493f8;background:rgba(139,148,158,0.1);border:1px solid rgba(68,147,248,0.3);border-radius:2px;padding:14px 10px">${_gcEsc(linhas[0].senha_temporaria)}</div>
               </div>`
            : `<div style="max-height:260px;overflow-y:auto;margin:16px 0 18px;border:1px solid rgba(255,255,255,0.1);border-radius:2px">
                   ${linhas.map(l => `
                   <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 12px;border-bottom:1px solid rgba(255,255,255,0.06)">
                       <div style="min-width:0">
                           <div style="font-size:12.5px;color:#e6edf3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${_gcEsc(l.name || l.username)}</div>
                           <div style="font-size:11px;color:#8b949e">${_gcEsc(l.username)}</div>
                       </div>
                       <div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:14px;font-weight:700;color:#4493f8;flex-shrink:0">${_gcEsc(l.senha_temporaria)}</div>
                   </div>`).join("")}
               </div>`;

        overlay.innerHTML = `<div style="${_gcCardStyle};max-width:${umSo ? 420 : 520}px">
            <div style="${_gcTitleStyle}">${_gcEsc(titulo || (umSo ? "Senha temporária gerada" : `${linhas.length} senhas geradas`))}</div>
            <div style="font-size:13px;color:#8b949e;line-height:1.6">Anote agora e entregue ${umSo ? "à pessoa" : "a cada pessoa"}. Depois de fechar, esta senha não aparece mais — só resetando de novo.</div>
            ${corpo}
            <div style="${_gcBtnsStyle}">
                <button data-copiar style="${_gcBtnCxStyle}">Copiar</button>
                <button data-ok style="${_gcBtnOkStyle}">Anotei</button>
            </div>
        </div>`;

        const btnCopiar = overlay.querySelector("[data-copiar]");
        btnCopiar.addEventListener("click", () => {
            navigator.clipboard.writeText(texto).then(() => {
                btnCopiar.innerText = "Copiado!";
                setTimeout(() => { btnCopiar.innerText = "Copiar"; }, 1800);
            }).catch(() => { btnCopiar.innerText = "Não consegui copiar"; });
        });
        // Sem fechar clicando fora: aqui um clique errado custa a senha.
        overlay.querySelector("[data-ok]").addEventListener("click", () => { overlay.remove(); resolve(); });
        document.body.appendChild(overlay);
    });
}

function _gcEsc(t) {
    return String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function gcAlert(msg, titulo) {
    return new Promise(resolve => {
        const overlay = document.createElement("div");
        overlay.setAttribute("style", _gcOverlayStyle);
        overlay.innerHTML = `<div style="${_gcCardStyle}">
            ${titulo ? `<div style="${_gcTitleStyle}">${titulo}</div>` : ""}
            <div style="${_gcMsgStyle}">${msg}</div>
            <div style="${_gcBtnsStyle}">
                <button style="${_gcBtnOkStyle}">OK</button>
            </div>
        </div>`;
        overlay.querySelector("button").addEventListener("click", () => { overlay.remove(); resolve(); });
        overlay.addEventListener("click", e => { if (e.target === overlay) { overlay.remove(); resolve(); } });
        document.body.appendChild(overlay);
    });
}

function gcConfirm(msg, onConfirm, titulo, confirmLabel) {
    const overlay = document.createElement("div");
    overlay.setAttribute("style", _gcOverlayStyle);
    overlay.innerHTML = `<div style="${_gcCardStyle}">
        ${titulo ? `<div style="${_gcTitleStyle}">${titulo}</div>` : ""}
        <div style="${_gcMsgStyle}">${msg}</div>
        <div style="${_gcBtnsStyle}">
            <button style="${_gcBtnCxStyle}" data-action="cancel">Cancelar</button>
            <button style="${_gcBtnOkStyle}" data-action="confirm">${confirmLabel || "Confirmar"}</button>
        </div>
    </div>`;
    overlay.querySelector("[data-action=cancel]").addEventListener("click", () => overlay.remove());
    overlay.querySelector("[data-action=confirm]").addEventListener("click", () => { overlay.remove(); onConfirm(); });
    overlay.addEventListener("click", e => { if (e.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
}

// ───── MODAL TELEFONE ─────
let _mtUserId = null;

function _abrirModalTelefone(id, nome, telefone) {
    _mtUserId = id;
    document.getElementById("mt-sub").textContent   = "WhatsApp de " + nome;
    document.getElementById("mt-telefone").value    = telefone || "";
    document.getElementById("mt-erro").textContent  = "";
    _abrirModal("modal-telefone");
    setTimeout(() => document.getElementById("mt-telefone").focus(), 80);
}

function _salvarTelefone() {
    const tok      = localStorage.getItem("token");
    const telefone = document.getElementById("mt-telefone").value.trim();
    const btn      = document.getElementById("mt-btn-salvar");
    const erro     = document.getElementById("mt-erro");
    erro.textContent = "";
    btn.disabled    = true;
    btn.textContent = "Salvando...";

    fetch(`${API}/admin/usuarios/${_mtUserId}`, {
        method: "PATCH",
        headers: { "Authorization": "Bearer " + tok, "Content-Type": "application/json" },
        body: JSON.stringify({ telefone })
    }).then(r => r.json())
    .then(data => {
        btn.disabled    = false;
        btn.textContent = "Salvar";
        if (data.error) { erro.textContent = data.error; return; }
        _fecharModal("modal-telefone");
        _carregarUsuarios();
    }).catch(() => {
        btn.disabled    = false;
        btn.textContent = "Salvar";
        erro.textContent = "Erro ao salvar telefone.";
    });
}

let _admPainelReqId = 0; // descarta resposta de entregador/período trocado antes do fetch anterior voltar

function _carregarPainelAdmin() {
    const reqId = ++_admPainelReqId;
    const empty = document.getElementById("adm-fech-empty");
    const data  = document.getElementById("adm-fech-data");
    skMostrar(empty, "fech");
    empty.style.display = "";
    data.style.display = "none";

    fetch(`${API}/admin/painel?entregador=${encodeURIComponent(_admFEntregador)}&mes=${_admFMes}&ano=${_admFAno}&quinzena=${_admFQuinzena}`, {
        headers: { "Authorization": "Bearer " + token }
    })
    .then(res => res.json().then(body => ({ ok: res.ok, body })))
    .then(({ ok, body }) => {
        if (reqId !== _admPainelReqId) return; // entregador/período já mudou de novo — resposta desatualizada, ignora
        if (!ok) {
            skFim(empty, body.error || "Nenhum fechamento encontrado para este período.");
            return;
        }
        const d = body;

        // Quinzena no Criar Fechamento: a mesma tela detalhada do Meus Fechamentos
        // (fechamento-entregador.js), com os pedidos do entregador escolhido.
        _admMostrarSistema(d.fonte === "sistema");
        if (d.fonte === "sistema") {
            const ent = _admFEntregador, mes = _admFMes, ano = _admFAno, q = _admFQuinzena;
            _fsRender(d, { el: "adm-fech-sistema", mes: +mes, ano: +ano, quinzena: +q,
                pedidos: () => `${API}/admin/fechamento-pedidos?entregador=${encodeURIComponent(ent)}&mes=${mes}&ano=${ano}&quinzena=${q}` });
            empty.style.display = "none";
            data.style.display  = "";
            return;
        }

        const banner = document.getElementById("adm-pb-banner");
        banner.className = "painel-banner " + (d.total_receber_num < 0 ? "banner-negativo" : "banner-positivo");
        document.getElementById("adm-pb-total-receber").innerText   = d.total_receber;
        document.getElementById("adm-pb-total-entregues").innerText = d.total_entregues;

        document.getElementById("adm-paj-adicional").innerText    = d.adicional;
        document.getElementById("adm-paj-adicional-card").className = "paj-card " + (_parseMoeda(d.adicional) < 0 ? "negativo" : "positivo");
        document.getElementById("adm-paj-deslocamento").innerText = d.deslocamento;
        document.getElementById("adm-paj-grandes").innerText      = d.valor_grandes;
        if (document.getElementById("adm-paj-grandes-q")) document.getElementById("adm-paj-grandes-q").innerText = d.qtd_grandes + " pacotes";
        const _admDescTotal = [...(d.extravios_linhas||[]), ...(d.multas_linhas||[])]
            .filter(x => x.tem_valor)
            .reduce((a, x) => a + _parseMoeda(x.valor), 0);
        document.getElementById("adm-paj-descontos").innerText = _admDescTotal > 0
            ? "R$ " + _admDescTotal.toLocaleString("pt-BR", {minimumFractionDigits:2, maximumFractionDigits:2})
            : d.descontos;
        document.getElementById("adm-paj-descontos-card").className = "paj-card " + (_admDescTotal > 0 ? "negativo" : "");
        const _admTicketNum = _parseMoeda(d.desconto_ticket);
        document.getElementById("adm-paj-ticket").innerText = d.desconto_ticket;
        document.getElementById("adm-paj-ticket-card").className = "paj-card " + (_admTicketNum > 0 ? "negativo" : "");

        document.getElementById("adm-pt-loggi-v").innerText  = d.valor_loggi;
        document.getElementById("adm-pt-loggi-q").innerText  = d.entregues_loggi + " pacotes";
        document.getElementById("adm-pt-jt-v").innerText     = d.valor_jt;
        document.getElementById("adm-pt-jt-q").innerText     = d.entregues_jt + " pacotes";
        document.getElementById("adm-pt-imile-v").innerText  = d.valor_imile;
        document.getElementById("adm-pt-imile-q").innerText  = d.qtd_imile + " pacotes";
        document.getElementById("adm-pt-anjun-v").innerText  = d.valor_anjun;
        document.getElementById("adm-pt-anjun-q").innerText  = d.entregues_anjun + " pacotes";
        document.getElementById("adm-pt-shopee-v").innerText = d.valor_shopee;
        document.getElementById("adm-pt-shopee-q").innerText = d.entregues_shopee + " pacotes";
        document.getElementById("adm-pt-coletas-v").innerText = d.valor_coletas;
        document.getElementById("adm-pt-coletas-q").innerText = d.qtd_coletas + " coletas";
        document.getElementById("adm-pt-totalexpress-v").innerText = d.valor_total_express;
        document.getElementById("adm-pt-totalexpress-q").innerText = d.entregues_total_express + " pacotes";

        _renderExtravios(d.extravios_linhas, "adm-extravios-lista");

        _renderMultas(d.multas_linhas, "adm-multas-lista", false);

        empty.style.display = "none";
        data.style.display  = "";
        data.scrollIntoView({ behavior: "smooth", block: "start" });
    })
    .catch(() => {
        if (reqId !== _admPainelReqId) return;
        skFim(empty, "Erro ao conectar com o servidor.");
    });
}

// Visão do sistema: esconde os cards antigos (e o PDF deles) e mostra adm-fech-sistema.
function _admMostrarSistema(sistema) {
    const data = document.getElementById("adm-fech-data");
    for (const filho of data.children) {
        if (filho.id === "adm-fech-topbar" || filho.id === "adm-pdf-header") continue;
        if (filho.id === "adm-fech-sistema") filho.style.display = sistema ? "" : "none";
        else filho.style.display = sistema ? "none" : "";
    }
    const pdf = document.getElementById("adm-pdf-btn");
    if (pdf) pdf.style.display = sistema ? "none" : "";
}

function _baixarPainelAdminPDF() {
    const btn = document.getElementById("adm-pdf-btn");
    const MESES_PDF = ["","Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];

    btn.disabled = true;
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg> Gerando...`;

    const nome     = _admFEntregador;
    const mes      = MESES_PDF[_admFMes] || _admFMes;
    const quinzena = _admFQuinzena;
    const ano      = _admFAno;

    const g = id => (document.getElementById(id) || {innerText:"—"}).innerText;

    const bannerNeg  = document.getElementById("adm-pb-banner").className.includes("negativo");
    const mainColor  = bannerNeg ? "#ef4444" : "#22c55e";
    const adicNeg    = document.getElementById("adm-paj-adicional-card").className.includes("negativo");

    // Extravios
    const extEls    = Array.from(document.querySelectorAll("#adm-extravios-lista .extr-card"));
    const extVazio  = !!document.querySelector("#adm-extravios-lista .extr-vazio") || !extEls.length;

    // Multas
    const multasRows = Array.from(document.querySelectorAll("#adm-multas-lista .extr-card")).map(card => ({
        transp: card.querySelector(".extr-transp")?.innerText || "—",
        codigo: card.querySelector(".extr-codigo")?.innerText || "—",
        valor:  card.querySelector(".extr-valor")?.innerText  || "—",
        isNeg:  card.querySelector(".extr-valor")?.classList.contains("val-neg") || false
    }));
    const multasVazio = !multasRows.length;

    const pCard = (label, val, neg) =>
        `<div style="flex:1;min-width:120px;background:#161b22;border:1px solid rgba(139,148,158,0.13);border-radius:2px;padding:10px 12px">
            <div style="font-size:10px;color:#7d8590;margin-bottom:5px">${label}</div>
            <div style="font-size:14px;font-weight:700;color:${neg?"#f87171":"#4ade80"}">${val}</div>
        </div>`;

    const transpDefs = [
        ["Loggi","adm-pt-loggi-v","adm-pt-loggi-q"],
        ["J&T","adm-pt-jt-v","adm-pt-jt-q"],
        ["iMile","adm-pt-imile-v","adm-pt-imile-q"],
        ["Anjun","adm-pt-anjun-v","adm-pt-anjun-q"],
        ["Shopee","adm-pt-shopee-v","adm-pt-shopee-q"],
        ["Total Express","adm-pt-totalexpress-v","adm-pt-totalexpress-q"],
    ];

    const htmlStr = `
    <div style="background:#0f0f14;color:#e6edf3;font-family:Arial,Helvetica,sans-serif;padding:22px;width:760px;box-sizing:border-box">

        <div style="margin-bottom:16px;padding-bottom:12px;border-bottom:2px solid rgba(139,148,158,0.25)">
            <div style="font-size:9px;font-weight:700;color:#4493f8;letter-spacing:2px;text-transform:uppercase;margin-bottom:5px">GC TRANSPORTES · FECHAMENTO</div>
            <div style="font-size:18px;font-weight:700;color:#e6edf3;margin-bottom:3px">${nome}</div>
            <div style="font-size:12px;color:#7d8590">${quinzena}ª Quinzena &nbsp;·&nbsp; ${mes} / ${ano}</div>
        </div>

        <div style="background:${bannerNeg?"rgba(239,68,68,0.09)":"rgba(34,197,94,0.09)"};border:1px solid ${mainColor};border-radius:2px;padding:14px 18px;margin-bottom:14px;display:flex;gap:20px;align-items:center">
            <div>
                <div style="font-size:9px;font-weight:700;color:${mainColor};text-transform:uppercase;letter-spacing:1px;margin-bottom:3px">Valor líquido a receber</div>
                <div style="font-size:26px;font-weight:700;color:${mainColor}">${g("adm-pb-total-receber")}</div>
                <div style="font-size:10px;color:#7d8590;margin-top:3px">Resultado final após todos os descontos e acréscimos</div>
            </div>
            <div style="width:1px;background:rgba(139,148,158,0.2);height:48px"></div>
            <div>
                <div style="font-size:10px;color:#7d8590;margin-bottom:2px">Total entregues</div>
                <div style="font-size:22px;font-weight:700;color:#e6edf3">${g("adm-pb-total-entregues")}</div>
                <div style="font-size:9px;color:#7d8590;margin-top:2px">pacotes finalizados</div>
            </div>
        </div>

        <div style="display:flex;gap:7px;margin-bottom:14px;flex-wrap:wrap">
            ${pCard("Ajustes", g("adm-paj-adicional"), adicNeg)}
            ${pCard("Deslocamento", g("adm-paj-deslocamento"), false)}
            ${pCard("Pacotes Grandes", g("adm-paj-grandes"), false)}
            ${pCard("Extravios + Multas", g("adm-paj-descontos"), true)}
            ${pCard("Ticket Log", g("adm-paj-ticket"), true)}
        </div>

        <div style="font-size:10px;font-weight:700;color:#b1bac4;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px">Transportadoras</div>
        <div style="display:flex;gap:7px;margin-bottom:14px;flex-wrap:wrap">
            ${transpDefs.map(([label,vId,qId]) =>
                `<div style="flex:1;min-width:110px;background:#161b22;border:1px solid rgba(139,148,158,0.13);border-radius:2px;padding:10px 12px">
                    <div style="font-size:11px;font-weight:700;color:#e6edf3;margin-bottom:6px;padding-bottom:5px;border-bottom:1px solid rgba(139,148,158,0.1)">${label}</div>
                    <div style="font-size:9px;color:#7d8590;margin-bottom:2px">Valor</div>
                    <div style="font-size:13px;font-weight:700;color:#4ade80;margin-bottom:5px">${g(vId)}</div>
                    <div style="font-size:9px;color:#7d8590">${g(qId)}</div>
                </div>`).join("")}
        </div>

        <div style="font-size:10px;font-weight:700;color:#b1bac4;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px">Ocorrências</div>
        <div style="display:flex;gap:10px">
            <div style="flex:1;background:#161b22;border:1px solid rgba(139,148,158,0.13);border-radius:2px;padding:12px">
                <div style="font-size:11px;font-weight:700;color:#e6edf3;margin-bottom:8px">Extravios</div>
                ${extVazio
                    ? `<div style="font-size:11px;color:#8b949e;padding:6px 0">Nenhum extravio no período</div>`
                    : extEls.map(el => {
                        const tr   = el.querySelector(".extr-transp")?.innerText || "—";
                        const cod  = el.querySelector(".extr-codigo")?.innerText || "—";
                        const end  = el.querySelector(".extr-endereco")?.innerText || "—";
                        const vEl  = el.querySelector(".extr-valor");
                        const val  = vEl?.innerText || "—";
                        const neg  = vEl?.className?.includes("val-neg");
                        return `<div style="background:rgba(15,15,20,0.55);border-radius:2px;padding:7px 9px;margin-bottom:5px">
                            <div style="display:flex;justify-content:space-between;margin-bottom:2px">
                                <span style="font-size:10px;font-weight:700;color:#8b949e">${tr}</span>
                                <span style="font-size:9px;font-family:monospace;color:#8b949e">${cod}</span>
                            </div>
                            <div style="font-size:10px;color:#7d8590;margin-bottom:2px">${end}</div>
                            <div style="font-size:11px;font-weight:700;color:${neg?"#f87171":"#8b949e"}">${val}</div>
                        </div>`;
                    }).join("")}
            </div>
            <div style="flex:1;background:#161b22;border:1px solid rgba(139,148,158,0.13);border-radius:2px;padding:12px">
                <div style="font-size:11px;font-weight:700;color:#e6edf3;margin-bottom:8px">Multas</div>
                <table style="width:100%;border-collapse:collapse">
                    <thead><tr style="border-bottom:1px solid rgba(139,148,158,0.15)">
                        <th style="text-align:left;font-size:9px;color:#8b949e;padding:3px 5px;font-weight:600">Transportadora</th>
                        <th style="text-align:left;font-size:9px;color:#8b949e;padding:3px 5px;font-weight:600">Código</th>
                        <th style="text-align:right;font-size:9px;color:#8b949e;padding:3px 5px;font-weight:600">Valor</th>
                    </tr></thead>
                    <tbody>
                        ${multasVazio
                            ? `<tr><td colspan="3" style="font-size:10px;color:#8b949e;padding:6px 5px">Nenhuma multa no período</td></tr>`
                            : multasRows.map(m =>
                                `<tr style="border-bottom:1px solid rgba(139,148,158,0.08)">
                                    <td style="font-size:10px;font-family:monospace;color:#8b949e;padding:4px 5px">${m.transp}</td>
                                    <td style="font-size:10px;font-family:monospace;color:#8b949e;padding:4px 5px">${m.codigo}</td>
                                    <td style="font-size:10px;text-align:right;font-weight:700;color:${m.isNeg?"#f87171":"#8b949e"};padding:4px 5px">${m.valor}</td>
                                </tr>`).join("")}
                    </tbody>
                </table>
            </div>
        </div>
    </div>`;

    // Overlay de loading
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;background:rgba(1,4,9,0.88);display:flex;align-items:center;justify-content:center;z-index:9998;font-family:Inter,sans-serif";
    overlay.innerHTML = `<div style="width:min(420px,90vw)">${skLogo(false, "Gerando PDF")}</div>`;
    document.body.appendChild(overlay);

    // Conteúdo posicionado no viewport (z-index 1, atrás do overlay)
    const container = document.createElement("div");
    container.style.cssText = "position:fixed;top:0;left:0;z-index:1;";
    container.innerHTML = htmlStr;
    document.body.appendChild(container);

    const nomeArq  = nome.replace(/[<>:"/\\|?*]/g, "").trim();
    const filename = `${nomeArq}_${quinzena}Q ${mes} ${ano}.pdf`;

    const cleanup = () => {
        [overlay, container].forEach(el => { if (document.body.contains(el)) document.body.removeChild(el); });
        btn.disabled = false;
        btn.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg> Baixar PDF`;
    };

    setTimeout(() => {
        html2pdf().set({
            margin:      [6, 6, 6, 6],
            filename:    filename,
            image:       { type: "jpeg", quality: 0.95 },
            html2canvas: { scale: 2, useCORS: true, backgroundColor: "#0f0f14", logging: false },
            jsPDF:       { unit: "mm", format: "a4", orientation: "portrait" }
        }).from(container.firstElementChild).save().then(cleanup).catch(cleanup);
    }, 400);
}
