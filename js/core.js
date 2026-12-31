const API   = "https://sistema-backend-i4uh.onrender.com";
// "Entrar como" (js/entrar-como.js): o dev abre a conta de outra pessoa SÓ nesta aba. O token
// dela fica no sessionStorage, que é de cada aba; o do dev segue no localStorage — as outras
// abas continuam na conta dele, e é pra ele que se volta.
const GC_TOKEN_COMO = "gc_token_como";
function gcTokenComo() {
    try { return sessionStorage.getItem(GC_TOKEN_COMO); } catch { return null; }
}
/** Esta aba está na conta de outra pessoa (o dev entrou como ela)? */
function gcEstaComo() { return !!gcTokenComo(); }

// `let` e não `const`: a sessão se renova enquanto a pessoa trabalha, e todos os arquivos
// leem esta mesma variável na hora de montar o cabeçalho (o fetch abaixo troca o token de
// toda chamada pra API por ela — é o que faz o "entrar como" valer em todas as telas).
let token = gcTokenComo() || localStorage.getItem("token");

// Link direto pra uma tela (o do WhatsApp, por exemplo) aberto sem sessão: o login volta pra
// "index.html" e a pessoa caía na tela inicial. O caminho espera nesta aba e o roteador
// (_rotaAbrirAtual) abre a tela depois da entrada.
const GC_LINK = "gc_link";
function gcLinkGuardar() {
    try {
        if (!/^\/($|index\.html$|login\.html$|GC-Transportes\/($|index\.html$))/.test(location.pathname)) sessionStorage.setItem(GC_LINK, location.pathname);
    } catch {}
}
function gcLinkRetomar() {
    let caminho = null;
    try { caminho = sessionStorage.getItem(GC_LINK); sessionStorage.removeItem(GC_LINK); } catch {}
    // Só caminho deste site ("//outro.com" não), e nunca por cima de um link que já está aberto.
    if (!caminho || !/^\/[^\/\\]/.test(caminho) || !/^\/(GC-Transportes\/)?(index\.html)?$/.test(location.pathname)) return;
    history.replaceState(null, "", caminho);
}

if (!token) gcLinkGuardar();
if (!token) window.location.href = "login.html";

// ───── SESSÃO EXPIRADA ─────
// O token vale 8 horas. Quando vence no meio do expediente, cada tela mostrava um
// "Token inválido" solto e o sistema seguia como se nada tivesse acontecido — a pessoa
// ficava clicando sem entender por que nada respondia. Aqui a sessão morta derruba pro
// login de uma vez, com o motivo explicado lá.
let _gcSaindo = false;

function _gcForcarSaida(motivo, texto) {
    // Várias telas disparam requisição junto; sem esta trava seriam vários redirects.
    if (_gcSaindo) return;
    _gcSaindo = true;
    // Na conta de outra pessoa, quem acabou foi a entrada: volta pra conta do dev. Se a sessão
    // dele também tiver acabado, é ela que manda pro login, com o motivo dela.
    if (gcEstaComo()) {
        try {
            sessionStorage.removeItem(GC_TOKEN_COMO);
            sessionStorage.setItem("gc_como_fim", texto || "A entrada na conta acabou.");
        } catch {}
        window.location.reload();
        return;
    }
    try { localStorage.removeItem("token"); } catch {}
    try {
        sessionStorage.setItem("gc_saida", motivo || "expirou");
        // Motivo específico (conta desativada, senha redefinida) vale mais que o genérico.
        if (texto) sessionStorage.setItem("gc_saida_texto", texto);
    } catch {}
    // Caiu antes de o menu montar: foi um link aberto com a sessão já vencida. No meio do uso não
    // guarda, porque quem entra em seguida no mesmo aparelho pode ser outra pessoa.
    if (typeof _gcMenuFiltrado !== "undefined" && !_gcMenuFiltrado) gcLinkGuardar();
    // replace e não href: voltar pra uma tela sem sessão não leva a lugar nenhum.
    window.location.replace("login.html");
}

const _gcFetchOriginal = window.fetch.bind(window);
window.fetch = async function (entrada, opcoes) {
    const alvo = typeof entrada === "string" ? entrada : (entrada && entrada.url) || "";
    // Troca o token do cabeçalho pelo atual. Várias telas montam a requisição com o valor
    // que leram quando carregaram; depois de uma renovação esse valor está velho, e sem
    // esta linha a pessoa seria deslogada justamente por estar trabalhando.
    if (alvo.startsWith(API) && opcoes && opcoes.headers && token) {
        const h = opcoes.headers;
        if (h instanceof Headers) {
            if (h.has("Authorization")) h.set("Authorization", "Bearer " + token);
        } else if (h.Authorization || h.authorization) {
            delete h.authorization;
            h.Authorization = "Bearer " + token;
        }
    }
    const resp = await _gcFetchOriginal(entrada, opcoes);
    if (resp.status === 401 || resp.status === 403) {
        if (alvo.startsWith(API) && !alvo.includes("/renovar-token")) {
            try {
                // clone porque ler o corpo aqui consumiria o que a tela ainda vai ler.
                const { error, sessao_substituida, motivo } = await resp.clone().json();
                if (sessao_substituida) {
                    // Login novo NESTE navegador (outra aba): adota e refaz o pedido, em vez
                    // de expulsar quem só tinha duas abas abertas.
                    if (_gcAdotarTokenDoNavegador()) return window.fetch(entrada, opcoes);
                    _gcForcarSaida("substituida", motivo);
                    return resp;
                }
                // Só sessão derruba. "Acesso negado" é falta de permissão pra aquela tela —
                // a sessão está viva, e deslogar aí seria expulsar quem clicou no lugar errado.
                // Com motivo (acesso às outras bases retirado, por exemplo), o login mostra ele.
                if (/token/i.test(error || "")) _gcForcarSaida(motivo ? "revogada" : "expirou", motivo);
            } catch { /* corpo não-JSON não permite afirmar que é a sessão */ }
        }
    }
    return resp;
};

// A conta só fica aberta num aparelho por vez (servidor). Quando outro aparelho entra, este
// sai — mas antes vê se não foi uma aba deste mesmo navegador que entrou de novo: aí o login
// novo está no localStorage e serve aqui também.
function _gcAdotarTokenDoNavegador() {
    // O token do navegador é o do dev: adotar tiraria esta aba da conta em que ele entrou.
    if (gcEstaComo()) return false;
    let salvo = null;
    try { salvo = localStorage.getItem("token"); } catch {}
    if (!salvo || salvo === token) return false;
    // Token de outra empresa (troca de base noutra aba, js/bases.js): adotar faria esta tela,
    // montada pra uma empresa, ler e gravar no banco da outra. Recarrega inteira na base nova.
    if (gcOutraEmpresa(salvo, token)) { _gcRecarregarNaBaseNova(); return false; }
    token = salvo;
    return true;
}

// ───── UMA EMPRESA POR NAVEGADOR ─────
// O token guardado (localStorage) é um só pra todas as abas. Quem troca de empresa pelo
// seletor de bases grava um token de outra empresa ali; as outras abas recarregam na hora, em
// vez de continuar mostrando uma empresa enquanto a tela inteira poderia passar a ler a outra.
function gcEmpresaDoToken(t) {
    try {
        const payload = JSON.parse(atob(String(t).split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
        return payload.empresa || null;
    } catch { return null; }
}

/** Os dois tokens são de empresas diferentes? (Sem empresa num deles, não dá pra afirmar.) */
function gcOutraEmpresa(a, b) {
    const ea = gcEmpresaDoToken(a), eb = gcEmpresaDoToken(b);
    return !!ea && !!eb && ea !== eb;
}

function _gcRecarregarNaBaseNova() {
    if (_gcSaindo) return;
    _gcSaindo = true; // e nenhum "sessão expirou" no meio do caminho
    window.location.reload();
}

/** Guarda o token renovado, salvo se outra aba já trocou de empresa (a troca dela vale). */
function _gcGuardarToken(t) {
    // Na conta de outra pessoa, o renovado é o dela: fica na aba, longe do token do dev.
    if (gcEstaComo()) { try { sessionStorage.setItem(GC_TOKEN_COMO, t); } catch {} return; }
    let salvo = null;
    try { salvo = localStorage.getItem("token"); } catch {}
    if (salvo && gcOutraEmpresa(salvo, t)) return;
    try { localStorage.setItem("token", t); } catch {}
}

window.addEventListener("storage", e => {
    if (e.key !== "token" || !e.newValue || !token || gcEstaComo()) return;
    if (gcOutraEmpresa(e.newValue, token)) _gcRecarregarNaBaseNova();
});

// Pergunta de tempos em tempos se esta ainda é a sessão da conta. É o que derruba o aparelho
// antigo NA HORA, mesmo parado na tela — sem isso ele só sairia no próximo clique. Só com a
// aba visível: aba escondida não está sendo usada, e ao voltar a pergunta sai na hora.
const _GC_PING_MS = 20 * 1000;
function _gcPingSessao() {
    if (_gcSaindo || !token || document.hidden) return;
    fetch(API + "/sessao/ping", { headers: { "Authorization": "Bearer " + token } }).catch(() => {});
}
setInterval(_gcPingSessao, _GC_PING_MS);
document.addEventListener("visibilitychange", _gcPingSessao);

// ───── RENOVAÇÃO DA SESSÃO ─────
// Renova só enquanto a pessoa está de fato usando. Renovar por relógio faria uma aba
// esquecida aberta manter a sessão viva pra sempre — pior que o problema original.
let _gcUltimaAtividade = Date.now();
let _gcRenovando = false;

["click", "keydown", "scroll", "touchstart"].forEach(ev =>
    window.addEventListener(ev, () => { _gcUltimaAtividade = Date.now(); }, { passive: true, capture: true }));
document.addEventListener("visibilitychange", () => {
    if (!document.hidden) { _gcUltimaAtividade = Date.now(); _gcChecarSessao(); }
});

// Quando o token vence, lido do próprio token. Evita guardar a data em paralelo e ela
// dessincronizar do que o servidor realmente emitiu.
function _gcTokenExpiraEm(t) {
    try {
        const payload = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
        return (payload.exp || 0) * 1000;
    } catch { return 0; }
}

const _GC_ATIVIDADE_MS = 30 * 60 * 1000;  // "está trabalhando" = mexeu na última meia hora
const _GC_MARGEM_MS    = 2 * 60 * 60 * 1000; // renova faltando 2h, com folga pra falha de rede

async function _gcChecarSessao() {
    if (_gcRenovando || _gcSaindo || !token) return;
    const expira = _gcTokenExpiraEm(token);
    if (!expira) return;
    if (expira - Date.now() > _GC_MARGEM_MS) return;                       // ainda tem prazo
    if (Date.now() - _gcUltimaAtividade > _GC_ATIVIDADE_MS) return;        // parou de usar

    _gcRenovando = true;
    try {
        const resp = await fetch(API + "/renovar-token", {
            method: "POST",
            headers: { "Authorization": "Bearer " + token },
        });
        if (resp.ok) {
            const d = await resp.json();
            if (d.token) { token = d.token; _gcGuardarToken(d.token); }
        } else if (resp.status === 401) {
            // Teto de 24h, conta desativada, senha resetada ou aberta em outro aparelho: a
            // sessão acabou pra valer (salvo login novo neste mesmo navegador).
            const d = await resp.json().catch(() => ({}));
            if (d.sessao_substituida && _gcAdotarTokenDoNavegador()) return;
            _gcForcarSaida(d.error === "sessao_max" ? "expirou" : "revogada", d.motivo);
        }
        // Outros erros (500, rede) ficam quietos: tenta de novo no próximo ciclo, e ainda
        // sobra prazo justamente por causa da margem de 2h.
    } catch { /* rede caiu; próxima tentativa */ }
    finally { _gcRenovando = false; }
}

setInterval(_gcChecarSessao, 5 * 60 * 1000);
_gcChecarSessao();

// O /perfil pode voltar antes de o navegador terminar de carregar os scripts de baixo deste
// (aba nova, cache vencido): aí montar o menu ou abrir a tela da URL chamava uma função que
// ainda não existia. Era o "clique com a rodinha abre a aba nova no login".
function _gcPaginaCarregada() {
    if (typeof document === "undefined" || document.readyState !== "loading") return Promise.resolve();
    return new Promise(ok => document.addEventListener("DOMContentLoaded", () => ok(), { once: true }));
}

// O /perfil respondeu com a pessoa: a sessão está boa. Daí em diante, um erro é de tela
// (JavaScript), não de sessão, e não pode deslogar nem apagar o token de todas as abas.
let _gcPerfilOk = false;
// O menu já foi filtrado pelo cargo (data-roles) e pelo que a empresa usa (js/modulos.js).
let _gcMenuFiltrado = false;

fetch(API + "/perfil", { headers: { "Authorization": "Bearer " + token } })
.then(res => { if (!res.ok) throw new Error(); return res.json(); })
.then(data => _gcPaginaCarregada().then(() => data))
.then(data => {
    const username    = data.usuario.username;
    const name        = data.usuario.name;
    const displayName = name || username;
    const role        = data.usuario.role;
    _gcPerfilOk = true;

    // antecipa_fora_prazo: liberação do dev pra pedir antecipação depois da data limite.
    window._gcUser = { name, username, displayName, role, antecipaForaPrazo: !!data.usuario.antecipa_fora_prazo };
    const chipNome = document.getElementById("perfil-chip-nome");
    if (chipNome) chipNome.innerText = displayName;
    // perfil-conta.js carrega depois deste arquivo; o perfil chega por fetch, então na
    // prática já existe — o typeof é só pra não derrubar o resto se faltar.
    if (typeof gcPerfilChipAvatar === "function") { gcPerfilChipAvatar(null); gcPerfilChipCarregarFoto(); }
    document.getElementById("welcome-name").innerText = displayName;

    // Todo cargo abre o card: foto, senha e e-mail são de todo mundo (o que muda por cargo
    // fica dentro do card, em nav.js).
    {
        const trigger = document.getElementById("username-trigger");
        if (trigger) {
            trigger.classList.add("perfil-trigger");
            trigger.onclick = (e) => abrirPerfilCard(e);
        }
    }

    const show = (id) => { const el = document.getElementById(id); if (el) el.style.display = ""; };
    const hide = (id) => { const el = document.getElementById(id); if (el) el.style.display = "none"; };
    // Troca o rótulo de um menu (e o tooltip da barra recolhida). Serve pros casos em que
    // dois menus só convivem na tela de alguém — aí um deles precisa de outro nome.
    const _renomearMenu = (id, texto) => {
        const el = document.getElementById(id);
        if (!el) return;
        const label = el.querySelector(".label");
        const tip   = el.querySelector(".menu-tooltip");
        if (label) label.innerText = texto;
        if (tip)   tip.innerText = texto;
    };

    // ── Menus comuns para roles com acesso operacional ──
    const _showOperacional = () => {
        show("menu-desempenho-bip");
    };
    const _showFechamentosAdmin = () => {
        show("menu-fechamento");
        show("submenu-fechamento");
    };
    const _showPlanejamento = () => {
        show("menu-planejamento");
        show("submenu-planejamento");
    };
    const _showFinanceiroFiscal = () => {
        show("menu-financeiro");
        show("submenu-financeiro");
    };
    // Consulta de NFs é leitura: user e admin veem só ela no Financeiro e Fiscal
    // (o servidor libera os mesmos papéis em modules/fiscal/shopee/consulta-nfs.js).
    const _showSoConsultaNfs = () => {
        _showFinanceiroFiscal();
        document.querySelectorAll("#submenu-financeiro .fin-restrito").forEach(el => { el.style.display = "none"; });
    };
    // Sistema só aparece junto de um item dele: o menu em si não diz nada.
    const _showSistema = (item) => {
        show("menu-sistema");
        show("submenu-sistema");
        show(item);
    };
    const _showCadastros = () => {
        show("menu-cadastros");
        show("submenu-cadastros");
    };
    const _showExtravios = () => {
        show("menu-extravios");
        show("submenu-extravios");
    };
    const _showTorreControle = () => {
        show("menu-torrecontrole");
        show("submenu-torrecontrole");
    };

    if (role === "entregador") {
        hide("menu-operacao");
        hide("submenu-operacao");
        show("menu-ent-rota");
        show("submenu-ent-rota");
        show("menu-ent-tickets");
        show("submenu-ent-tickets");
        show("menu-ent-desempenho");
        show("submenu-ent-desempenho");
        show("menu-ent-pagamentos");
        show("submenu-ent-pagamentos");
        // Repasse para a equipe: só o dono de empresa — o servidor responde (js/repasses.js).
        if (typeof rpCarregarMenu === "function") rpCarregarMenu();
        // Pacotes Faltantes: só aparece pro entregador liberado
        // (toggle em Cadastros → Entregadores, "Editar" → Ativar formulário de faltante)
        if (data.usuario.pode_pacote_faltante) show("menu-ocorrencias");
        // Anotações de Quantidade: só aparece pro entregador liberado
        // (toggle em Cadastros → Entregadores, "Editar" → Ativar Anotações de Quantidade).
        if (data.usuario.pode_anotar_quantidade) show("menu-anotacoes");
        // "Na rua hoje" na tela inicial: só pro entregador liberado
        // (toggle em Cadastros → Entregadores, "Editar" → Ativar Na rua hoje).
        if (data.usuario.pode_ver_na_rua && typeof _enrCarregar === "function") _enrCarregar();
        // Mesma liberação abre a Performance (o registro por dia).
        if (data.usuario.pode_ver_na_rua) show("menu-ent-performance");
        // POD Shopee: todo entregador; a tela inicial mostra a semana mais recente dele.
        show("menu-pod-shopee");
        // Aviso "não temos seus dados de pagamento" na tela inicial (dados-pagamento.js).
        if (typeof dpgCarregarAviso === "function") dpgCarregarAviso();
        if (typeof _pdsCarregarHome === "function") _pdsCarregarHome();
        // Quem leva rota e também roda transferência ganha as duas telas do motorista
        // (toggle em Cadastros → Entregadores, "Editar" → Liberar telas de motorista).
        // Continua sendo entregador: fechamento, NF e conferência de rota seguem iguais.
        if (data.usuario.faz_motorista) {
            show("menu-transferencias");
            show("submenu-transferencias");
            show("menu-devolucoes-motorista");
            show("submenu-devolucoes-motorista");
            // Os dois menus se chamam "Devoluções" e têm o mesmo ícone, mas são coisas
            // opostas: no do entregador ele REGISTRA o pacote que não entregou; no do
            // motorista ele RECOLHE as devoluções que os outros registraram. Lado a lado
            // viravam dois itens idênticos, e a pessoa escolheria no chute.
            _renomearMenu("menu-devolucoes-motorista", "Coleta de devoluções");
        }
        // Enquete do planejamento (00:00–14:00, só entregador fixo): o quadro abre sozinho
        // e só sai quando ele responde. Quem não tem enquete pendente não vê nada.
        if (typeof _peVerificar === "function") _peVerificar();
        document.getElementById("welcome-name").innerText = displayName.split(" ")[0];
    }

    if (role === "motorista") {
        hide("menu-operacao");
        hide("submenu-operacao");
        show("menu-transferencias");
        show("submenu-transferencias");
        show("menu-devolucoes-motorista");
        show("submenu-devolucoes-motorista");
        document.getElementById("welcome-name").innerText = displayName.split(" ")[0];
    }

    if (role === "user") {
        _showOperacional();
        _showCadastros();
        show("bip-sync-btn");
        _showSoConsultaNfs();
        // sem: fechamentos admin, resto do financeiro, extravios
    }

    if (role === "admin") {
        show("btn-add-entregador"); // admin cria entregador e motorista
        show("btn-add-motorista");
        _showOperacional();
        _showPlanejamento();
        _showCadastros();
        _showExtravios();
        _showTorreControle();
        show("bip-sync-btn");
        _showSistema("menu-macros"); // só a seção Colador aparece pra admin (macros.js filtra o resto)
        _showSoConsultaNfs();
        // sem: financeiro, fechamento (só o topo e finance)
    }

    // Topo: dev (dono do sistema) e diretor (topo da empresa) veem o mesmo dentro da empresa.
    const topo = role === "dev" || role === "diretor";
    if (role === "finance" || topo) {
        _showOperacional();
        _showFechamentosAdmin();
        _showPlanejamento();
        _showFinanceiroFiscal();
        _showCadastros();
        _showExtravios();
        _showTorreControle();
        show("bip-sync-btn");
        _showSistema("menu-item-agency-router");
        if (topo || role === "finance") {
            show("btn-add-entregador"); // topo/finance criam entregador e motorista
            show("btn-add-motorista");
        }
        if (role === "finance") {
        }
        if (topo) {
            show("menu-item-anotacoes-relatorio"); // relatório consolidado de Anotações de Quantidade — só o topo
            show("menu-macros"); // liga/desliga e configura tarefas automáticas — só o topo
            show("menu-item-ticketlog"); // cartões Ticketlog e valor de cada um — só o topo
            show("menu-item-log-valores"); // log das mudanças de valor dos entregadores — só o topo
        }
    }

    // Fechamento (o topo dá o cargo): faz o fechamento inteiro e aprova as viagens. Vê Fechamento,
    // Financeiro e, de Cadastros, Entregadores (cria e edita só entregador) e o que é de pagamento
    // (Dados entregadores, Trampay, TicketLog); Motoristas e Usuários somem pelo data-roles. Sem
    // Sistema e Macros.
    if (role === "fechamento") {
        _showOperacional();
        _showFechamentosAdmin();
        _showFinanceiroFiscal();
        _showCadastros();
        show("menu-item-ticketlog");
        show("menu-item-log-valores");
        show("btn-add-entregador");
    }

    if (role === "sac") {
        _showExtravios();
        _showCadastros(); // sac fica acima do admin na gestão de entregadores
        _showTorreControle(); // pacotes faltantes/transferências: admin, dev, sac e finance veem
        hide("menu-item-etiquetas"); // etiquetas é só do pessoal operacional (user até dev)
    }

    if (role === "ADM Videira") {
        hide("menu-operacao");
        hide("submenu-operacao");
        show("menu-videira");
        show("submenu-videira");
        // Alimentar só para dev
    }

    // Registro de Pacotes Faltantes: entregador usa o menu Ocorrências, com toggle liberado
    // (acima). Os demais cargos (user, admin, finance, dev, sac, motorista, ADM Videira) já têm
    // acesso direto, como item dentro de Operação — entra na mesma lista/tabela compartilhada.
    if (role !== "entregador") {
        show("menu-item-pacotes-faltantes-op");
    }

    // Cadastros > Dados entregadores (dados-entregadores.js): quem paga a quinzena.
    if (["admin", "finance", "fechamento", "dev", "diretor"].includes(role)) show("menu-item-dados-entregadores");

    // Ativos (disparo e conversas): sac e o topo fazem acareação, com prazo e funil;
    // admin vê só os demais ativos. A própria tela decide o que mostrar por cargo.
    if (["sac", "dev", "diretor", "admin"].includes(role)) {
        show("menu-ativos");
        show("submenu-ativos");
    }

    // Central de Atendimento: o balãozinho do canto, pra todo cargo. Quem decide
    // se esta conta o vê ou vê o menu do suporte é o servidor — ver js/atendimento.js.
    if (typeof atdIniciar === "function") atdIniciar();

    // Item de menu limitado a alguns cargos. É só o que aparece: quem manda é o servidor.
    document.querySelectorAll("#sidebar [data-roles]").forEach(el => {
        if (!el.dataset.roles.split(" ").includes(role)) el.style.display = "none";
    });

    renderHomeActions(role);

    // O que a empresa não usa (Sistema › Empresas) some do menu — depois do menu do cargo
    // montado e antes de abrir a tela da URL, que também respeita isso (js/modulos.js).
    if (typeof xmModulosAplicar === "function") xmModulosAplicar(data.modulos);
    _gcMenuFiltrado = true;

    const badgeLabels = {
        dev: "Dev", diretor: "Diretor", admin: "Administrador", finance: "Financeiro", fechamento: "Fechamento",
        user: "Usuário", entregador: "Entregador", sac: "SAC", motorista: "Motorista"
    };
    // O cargo embaixo do "Olá": texto simples, sem bolinha nem fundo colorido.
    const badge = document.getElementById("home-role-badge");
    if (badge) badge.textContent = badgeLabels[role] || role;

    // Abre direto a tela indicada na URL (ex.: /GC-Transportes/Baixas/TotalExpress),
    // se houver uma — feito só depois dos menus do cargo estarem prontos.
    if (typeof _rotaAbrirAtual === "function") _rotaAbrirAtual();

})
.catch((erro) => {
    // A sessão caiu e _gcForcarSaida já cuidou (login, ou de volta pra conta do dev): não faz
    // de novo. Na conta de outra pessoa, apagar o token aqui tiraria o dev de todas as abas.
    if (_gcSaindo) return;
    // Sessão boa, erro ao montar a página: fica logado e o erro vai pro console.
    if (_gcPerfilOk) {
        console.error("Erro ao montar a página:", erro);
        // O erro veio antes de o menu ser filtrado pelo cargo e pelo que a empresa usa: o que
        // ficou montado pode ter item que esta pessoa não deve ver. O menu some e pede o F5.
        if (!_gcMenuFiltrado) {
            const menu = document.getElementById("sidebar");
            if (menu) menu.style.display = "none";
            if (typeof gcAlert === "function") gcAlert("Não foi possível carregar o menu. Recarregue a página (F5).");
        }
        return;
    }
    // Na conta de outra pessoa (js/entrar-como.js), o que falhou foi a entrada: volta pra conta
    // do dev, sem mexer no token dele.
    if (gcEstaComo()) {
        try { sessionStorage.removeItem(GC_TOKEN_COMO); } catch {}
        window.location.reload();
        return;
    }
    localStorage.removeItem("token");
    window.location.href = "login.html";
});

// ───── CARREGANDO (uso geral) ─────
// Logo XM quicando sobre um fundo fosco, no lugar do skeleton cinza. A imagem vem do CSS
// (.xm-carregando::before), não de um <img>: o caminho no CSS conta a partir do style.css,
// e um "img/..." no HTML quebraria nas URLs fundas (/Operacao/Shopee/...).
//   skLogo()        — bloco de tela (tabelas, cards, dashboards)
//   skLogo(true)    — compacto, pra modal/popover/linha de tabela
//   skLogo(c, "Transmitindo para a SEFAZ") — texto do passo no lugar de "Carregando".
//     O texto entra como HTML: quem passa dado do usuário escapa antes.
// Os nomes antigos (skTabela, skCards, skDash, skHTML, skLinhas) continuam, pra quem já
// chamava; o "n" de linhas não importa mais.
function skLogo(compacto = false, texto = "Carregando") {
    return `<div class="xm-carregando${compacto ? " xm-carregando-p" : ""}" role="status"><span>${texto}</span></div>`;
}
function skLinhas() { return skLogo(true); }
function skHTML()   { return skLogo(); }
function skTabela() { return skLogo(); }
function skCards()  { return skLogo(); }
function skDash()   { return skLogo(); }
function skMostrar(el) {
    if (!el) return;
    el.classList.add("sk-mode");
    el.style.display = "";
    el.innerHTML = skLogo();
}
function skFim(el, texto) {
    if (!el) return;
    el.classList.remove("sk-mode");
    if (texto !== undefined) el.innerText = texto;
}
