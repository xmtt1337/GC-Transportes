// ───── SHOPEE → POLO DE QUEM BIPA ─────
// O polo (e o XPT que sai dele) é a primeira coisa que toda tela Shopee precisa saber: é
// ele que decide o que a pessoa enxerga e onde o bipe é gravado.
//
// A escolha morava dentro do Recebimento, então quem entrava por qualquer outra tela batia
// num aviso mandando abrir aquela primeiro. Agora a pergunta vem no primeiro clique em
// "Shopee", venha de onde vier — e a resposta fica guardada aqui, num lugar só, em vez de
// cada tela consultar e adivinhar por conta própria.

// Joaçaba consta porque tem gente lotada lá, mas não recebe Shopee — daí xpt null, em vez
// de um código inventado que criaria uma contagem fantasma.
const SHOPEE_POLOS = [
    { chave: "cacador", label: "Caçador", xpt: "XPT_CFC" },
    { chave: "videira", label: "Videira", xpt: "XPT_VIA" },
    { chave: "joacaba", label: "Joaçaba", xpt: null },
];
const gcPoloPorChave = chave => SHOPEE_POLOS.find(p => p.chave === chave) || null;

// { polo, polo_label, xpt } depois da primeira consulta. Guardado porque toda tela Shopee
// pergunta a mesma coisa e o valor só muda quando a própria pessoa escolhe — e ela só
// escolhe uma vez na vida.
let _gcPolo = null;
let _gcPoloPromessa = null;

const gcPoloAtual = () => _gcPolo;

// Esquece o que estava guardado: quando o servidor diz que o polo falta, o valor daqui já
// não vale (um administrador pode ter tirado o polo no meio da sessão).
const gcPoloInvalidar = () => { _gcPolo = null; };

// Pra quem precisa esperar a escolha sem ter sido quem abriu a pergunta. Ela pode já estar
// aberta — vinda do clique no menu — e aí o callback de gcPoloPerguntar() nem seria guardado.
const _gcPoloAoEscolher = [];
const gcPoloQuandoEscolher = fn => { _gcPoloAoEscolher.push(fn); };

function gcPoloCarregar(forcar) {
    if (!forcar && _gcPolo) return Promise.resolve(_gcPolo);
    // Dois cliques rápidos no menu não viram duas requisições — e, mais importante, não
    // viram dois overlays de escolha empilhados.
    if (!forcar && _gcPoloPromessa) return _gcPoloPromessa;
    _gcPoloPromessa = fetch(`${API}/shopee/meu-xpt`, { headers: { "Authorization": "Bearer " + token } })
        .then(r => r.json())
        .then(d => { _gcPolo = d || {}; _gcPoloPromessa = null; return _gcPolo; })
        .catch(err => { _gcPoloPromessa = null; throw err; });
    return _gcPoloPromessa;
}

// Garante que a pessoa tenha polo antes de seguir: sem polo abre a escolha, com polo segue
// direto. `onPronto` recebe { polo, polo_label, xpt } nos dois caminhos.
// Erro de rede não abre a escolha — cada tela mostra o próprio aviso, e perguntar o polo
// porque a internet caiu faria a pessoa gravar uma resposta que ela já tinha dado.
function gcPoloGarantir(onPronto) {
    return gcPoloCarregar()
        .then(info => {
            if (info && info.polo) { if (onPronto) onPronto(info); return info; }
            gcPoloPerguntar(onPronto);
            return info;
        })
        .catch(() => null);
}

// O topo (dev e diretor) atende os dois polos e troca sozinho, pelo card do perfil. O
// servidor confere de novo.
const GC_ROLES_TROCAM_POLO = ["dev", "diretor"];
const _gcPoloPodeTrocar = () => {
    const u = typeof window !== "undefined" ? window._gcUser : null;
    return GC_ROLES_TROCAM_POLO.includes(u && u.role);
};

// Troca o polo de quem pode (dev). Cada tela guardou dados do polo antigo — contagens,
// conversas, filtros —, então em vez de avisar uma por uma a página recarrega inteira.
function gcPoloTrocar(chave, onErro) {
    const polo = gcPoloPorChave(chave);
    if (!polo || !_gcPoloPodeTrocar()) return;
    if (_gcPolo && _gcPolo.polo === chave) return;

    gcConfirm(
        `Trocar seu polo para ${polo.label}${polo.xpt ? ` (${polo.xpt})` : ""}?\n\nA página recarrega e passa a mostrar os dados desse polo.`,
        () => {
            fetch(`${API}/shopee/meu-polo`, {
                method: "POST",
                headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ polo: chave })
            }).then(r => r.json().then(d => ({ ok: r.ok, d })))
            .then(({ ok, d }) => {
                if (!ok) { if (onErro) onErro(d.error || "Não foi possível trocar."); return; }
                // As outras abas recarregam também (js/bases.js): seguiriam no polo antigo.
                if (typeof xmBaseAvisarTroca === "function") xmBaseAvisarTroca();
                window.location.reload();
            })
            .catch(() => { if (onErro) onErro("Erro de conexão. Tente de novo."); });
        },
        "Trocar polo",
        "Trocar"
    );
}

// Escolha inicial, uma única vez. O aviso de que fica salvo é o ponto: sem ele a pessoa
// clica em qualquer um pra passar da tela e o erro dura até alguém reparar.
function gcPoloPerguntar(onEscolhido) {
    if (document.getElementById("gc-polo-overlay")) return; // já está aberta

    const overlay = document.createElement("div");
    overlay.id = "gc-polo-overlay";
    overlay.setAttribute("style", _gcOverlayStyle);
    overlay.innerHTML = `
        <div style="${_gcCardStyle}">
            <div style="${_gcTitleStyle}">Qual é o seu polo?</div>
            <div style="${_gcMsgStyle}">Escolha a base em que você trabalha. Ela fica salva no seu cadastro e decide o que você vê e onde fica o que você registra (Shopee, Custódia) — ${_gcPoloPodeTrocar() ? "dá pra trocar depois pelo seu perfil." : "se errar, só um administrador consegue trocar."}</div>
            <div class="shr-escolha-opcoes">
                ${SHOPEE_POLOS.map(p => `
                    <button type="button" class="shr-escolha-btn" data-polo="${p.chave}">
                        <span class="shr-escolha-cidade">${p.label}</span>
                        <span class="shr-escolha-cod">${p.xpt || "não recebe Shopee"}</span>
                    </button>`).join("")}
            </div>
            <div id="gc-polo-erro" style="display:none;font-size:12.5px;color:#ef4444;margin-bottom:12px"></div>
        </div>`;
    document.body.appendChild(overlay);

    overlay.querySelectorAll(".shr-escolha-btn").forEach(btn => {
        btn.addEventListener("click", () => _gcPoloConfirmar(btn.dataset.polo, overlay, onEscolhido));
    });
}

function _gcPoloConfirmar(chave, overlay, onEscolhido) {
    const polo = gcPoloPorChave(chave);
    if (!polo) return;
    const detalhe = polo.xpt
        ? `Você vai trabalhar com os pacotes da Shopee em ${polo.label} (${polo.xpt}).`
        : `${polo.label} não recebe Shopee — você não vai bipar pacotes nas telas da Shopee.`;

    // Confirmação antes de gravar: é escolha de uma vez só, e um clique errado aqui custa
    // uma ida ao administrador. Dev é a exceção — troca depois pelo próprio perfil.
    const depois = _gcPoloPodeTrocar()
        ? "Você pode trocar depois clicando no seu nome, no canto de cima."
        : "Depois, só um administrador pode alterar.";
    gcConfirm(
        `${detalhe}\n\nIsso fica salvo no seu cadastro. ${depois}`,
        () => {
            const erro = overlay.querySelector("#gc-polo-erro");
            const botoes = overlay.querySelectorAll(".shr-escolha-btn");
            botoes.forEach(b => b.disabled = true);

            fetch(`${API}/shopee/meu-polo`, {
                method: "POST",
                headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
                body: JSON.stringify({ polo: chave })
            }).then(r => r.json().then(d => ({ ok: r.ok, d })))
            .then(({ ok, d }) => {
                // 409 = já tinha polo (outra aba, ou o admin definiu). Segue com o que vale.
                if (!ok && !d.polo) {
                    botoes.forEach(b => b.disabled = false);
                    erro.style.display = "";
                    erro.innerText = d.error || "Não foi possível salvar. Tente de novo.";
                    return;
                }
                const escolhido = gcPoloPorChave(d.polo || chave);
                _gcPolo = {
                    polo: escolhido ? escolhido.chave : (d.polo || chave),
                    polo_label: escolhido ? escolhido.label : null,
                    xpt: escolhido ? escolhido.xpt : null,
                };
                overlay.remove();
                if (onEscolhido) onEscolhido(_gcPolo);
                _gcPoloAoEscolher.splice(0).forEach(fn => fn(_gcPolo));
            })
            .catch(() => {
                botoes.forEach(b => b.disabled = false);
                erro.style.display = "";
                erro.innerText = "Erro de conexão. Tente de novo.";
            });
        },
        "Confirmar polo",
        "Sim, é esse"
    );
}
