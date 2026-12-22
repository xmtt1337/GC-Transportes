// ───── ENTRAR NA CONTA (só o dev) ─────
// O dev (dono do sistema) abre a conta de outra pessoa (entregador, motorista, admin...) pra ver
// e fazer o que ela vê e faz, SEM derrubá-la do aparelho dela: o servidor não mexe na sessão
// dela (sistema-backend/modules/auth/entrarComo.js). Vale só nesta aba (core.js:
// GC_TOKEN_COMO); as outras abas seguem na conta do dev. Uma faixa no alto diz em que conta se
// está, com o "Voltar para a minha conta". O que se faz lá fica no nome da pessoa.

const _GC_COMO_CARGOS = {
    diretor: "Diretor", admin: "Admin", finance: "Financeiro", fechamento: "Fechamento", sac: "SAC",
    user: "Usuário", entregador: "Entregador", motorista: "Motorista",
};

function _gcComoEsc(t) {
    return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/** O conteúdo do token (nome e cargo de quem ele abre), ou {}. */
function _gcComoPayload(t) {
    try {
        return JSON.parse(decodeURIComponent(escape(atob(String(t).split(".")[1].replace(/-/g, "+").replace(/_/g, "/")))));
    } catch { return {}; }
}

/**
 * O item "Entrar na conta" do menu Editar de uma pessoa, ou "". Só o dev vê, e só fora de outra
 * conta; conta de dev e conta inativa não abrem (o servidor recusa do mesmo jeito).
 * @param {Object} u a pessoa da lista ({id, name, username, role, active})
 * @param {string} fechar nome da função que fecha o menu da lista
 */
function gcEntrarComoItemHtml(u, fechar) {
    const eu = (window._gcUser && window._gcUser.role) || "";
    if (eu !== "dev" || gcEstaComo()) return "";
    if (!u || u.role === "dev" || !u.active) return "";
    return `<button class="adm-usr-editar-item" data-nome="${_gcComoEsc(u.name || u.username)}"
        onclick="${fechar}();gcEntrarComo(${Number(u.id)}, this.dataset.nome)">Entrar na conta</button>`;
}

// Depois de trocar de conta, a tela abre do Início: a rota de agora (Cadastros, por exemplo)
// quase nunca existe pra quem se entrou, e o contrário também.
function _gcComoIrProInicio() {
    const hostComRotas = typeof _ROTA_HOSTS !== "undefined" && _ROTA_HOSTS.includes(location.hostname);
    if (hostComRotas) location.replace((typeof _ROTA_BASE !== "undefined" ? _ROTA_BASE : "") + "/");
    else location.reload();
}

function gcEntrarComo(id, nome) {
    gcConfirm(
        `Abrir a conta de <b>${_gcComoEsc(nome)}</b> nesta aba?<br><br>`
        + `A pessoa continua conectada no aparelho dela. O que você fizer lá fica no nome dela. `
        + `As outras abas seguem na sua conta.`,
        async () => {
            try {
                const r = await fetch(`${API}/admin/usuarios/${Number(id)}/entrar-como`, {
                    method: "POST", headers: { "Authorization": "Bearer " + token },
                });
                const d = await r.json().catch(() => ({}));
                if (!r.ok || !d.token) throw new Error(d.error || "Não deu pra entrar na conta.");
                sessionStorage.setItem(GC_TOKEN_COMO, d.token);
                _gcComoIrProInicio();
            } catch (e) {
                gcAlert(_gcComoEsc(e.message || "Não deu pra entrar na conta."), "Entrar na conta");
            }
        },
        "Entrar na conta", "Entrar");
}

function gcVoltarDaConta() {
    try { sessionStorage.removeItem(GC_TOKEN_COMO); } catch {}
    _gcComoIrProInicio();
}

/** A faixa do alto: em que conta se está e o caminho de volta. */
function gcComoFaixaHtml(payload) {
    const nome = payload.name || payload.username || "outra pessoa";
    const cargo = _GC_COMO_CARGOS[payload.role] || payload.role || "";
    return `<div class="gc-como-faixa" id="gc-como-faixa" role="status">
        <span class="gc-como-texto">Você está na conta de <b>${_gcComoEsc(nome)}</b>${cargo ? ` · ${_gcComoEsc(cargo)}` : ""}.
            <span class="gc-como-aviso">O que fizer aqui fica no nome dessa pessoa.</span></span>
        <button type="button" class="gc-como-voltar" onclick="gcVoltarDaConta()">Voltar para a minha conta</button>
    </div>`;
}

function _gcComoMostrarFaixa() {
    const conteudo = document.querySelector(".content");
    if (!conteudo || document.getElementById("gc-como-faixa")) return;
    conteudo.insertAdjacentHTML("afterbegin", gcComoFaixaHtml(_gcComoPayload(gcTokenComo())));
}

// Ao abrir a página: na conta de alguém, a faixa; de volta porque a entrada acabou (a pessoa
// foi desativada, a sessão do dev mudou...), o motivo.
(function () {
    if (typeof document === "undefined" || !document.querySelector) return;
    if (gcEstaComo()) { _gcComoMostrarFaixa(); return; }
    let fim = null;
    try { fim = sessionStorage.getItem("gc_como_fim"); sessionStorage.removeItem("gc_como_fim"); } catch {}
    if (fim && typeof gcAlert === "function") gcAlert(_gcComoEsc(fim), "Você voltou para a sua conta");
})();
