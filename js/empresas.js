// ───── EMPRESAS (Sistema › Empresas) ─────
// Só o dono do sistema (a conta de todas as bases) vê: o servidor decide (GET /bases devolve
// pode_administrar e as rotas /admin/empresas* recusam o resto).
// Lista com busca à esquerda; a empresa escolhida abre à direita, em abas:
//   Dados      nome, sigla, razão social, CNPJ e logo;
//   O que usa  liga/desliga cada parte do sistema — desligado some do menu da empresa
//              (js/modulos.js); por enquanto o servidor não barra as rotas;
//   Cidades    só a principal tem cidades no sistema, e são fixas por enquanto.

let _empDados = null;   // { outras_ligadas, catalogo, empresas } de GET /admin/empresas/lista
let _empSel = null;     // id da empresa aberta (null: nenhuma; "nova": o formulário de criar)
let _empAba = "dados";
let _empBusca = "";
let _empErro = null;
let _empSalvando = false;

// Logo: a imagem é reduzida no navegador antes de subir (o servidor aceita até ~200 KB).
const _EMP_LOGO_LADO = 256;
const _EMP_LOGO_MAX = 280 * 1024;

const _EMP_SITUACOES = {
    ok:         { texto: "Funcionando",     classe: "ok" },
    pendente:   { texto: "Preparando…",     classe: "espera" },
    erro:       { texto: "Com erro",        classe: "erro" },
    sem_banco:  { texto: "Sem banco",       classe: "erro" },
    fora:       { texto: "Esperando ligar", classe: "espera" },
    desativada: { texto: "Desativada",      classe: "" },
};

function _empEsc(t) {
    return String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function _empSemAcento(t) {
    return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Texto e classe da situação da empresa neste servidor. */
function xmEmpSituacao(s) {
    return _EMP_SITUACOES[(s && s.status) || ""] || { texto: "—", classe: "" };
}

/** Busca por nome, sigla ou CNPJ, sem acento e sem maiúscula. */
function xmEmpFiltrar(empresas, termo) {
    const t = _empSemAcento(termo).trim();
    if (!t) return empresas;
    const digitos = t.replace(/\D/g, "");
    return empresas.filter(e => _empSemAcento(`${e.nome} ${e.sigla}`).includes(t)
        || (digitos.length >= 3 && String(e.cnpj || "").includes(digitos)));
}

/** O catálogo em grupos, na ordem em que vem do servidor. */
function xmEmpGrupos(catalogo) {
    const grupos = [];
    for (const m of catalogo || []) {
        let g = grupos.find(x => x.grupo === m.grupo);
        if (!g) { g = { grupo: m.grupo, itens: [] }; grupos.push(g); }
        g.itens.push(m);
    }
    return grupos;
}

/** "3 cidades", "1 cidade" ou nada. */
function _empCidadesTexto(e) {
    const n = (e.cidades || []).length;
    return n ? `${n} ${n === 1 ? "cidade" : "cidades"}` : "";
}

function _empSelo(e, grande) {
    const classe = "emp-selo" + (grande ? " emp-selo-g" : "");
    if (typeof xmLogoSeloHtml === "function") return xmLogoSeloHtml(classe, e.slug, e.logo_em, e.sigla || e.nome);
    return `<span class="${classe}">${_empEsc(String(e.sigla || e.nome || "?").slice(0, 3).toUpperCase())}</span>`;
}

function _empSituacaoHtml(e) {
    const s = xmEmpSituacao(e.situacao);
    const extra = _empCidadesTexto(e);
    return `<span class="emp-situ ${s.classe}">${_empEsc(s.texto)}${extra ? ` · ${_empEsc(extra)}` : ""}</span>`;
}

/** Uma linha da lista da esquerda. */
function xmEmpLinhaHtml(e, selecionada) {
    return `<button type="button" class="emp-item${selecionada ? " atual" : ""}" onclick="xmEmpAbrir(${Number(e.id)})"
                aria-current="${selecionada ? "true" : "false"}">
            ${_empSelo(e, false)}
            <span class="emp-item-texto"><span class="emp-item-nome">${_empEsc(e.nome)}</span>${_empSituacaoHtml(e)}</span>
        </button>`;
}

function _empListaHtml() {
    const lista = xmEmpFiltrar(_empDados.empresas, _empBusca);
    if (!lista.length) return `<div class="emp-vazio">Nenhuma empresa encontrada.</div>`;
    return lista.map(e => xmEmpLinhaHtml(e, e.id === _empSel)).join("");
}

function _empCampo(id, rotulo, valor, extra = "") {
    return `<label class="emp-campo"><span>${rotulo}</span>
            <input type="text" id="${id}" class="usr-modal-input" value="${_empEsc(valor || "")}" autocomplete="off" ${extra}></label>`;
}

/** Aba Dados (também o formulário da empresa nova, sem logo). */
function xmEmpDadosHtml(e) {
    const nova = !e;
    const v = e || {};
    const logo = nova ? "" : `
        <div class="emp-logo">
            ${_empSelo(v, true)}
            <div class="emp-logo-acoes">
                <label class="emp-link">Trocar logo<input type="file" accept="image/png,image/jpeg,image/webp" hidden onchange="xmEmpLogoEscolhida(this)"></label>
                ${v.logo_em ? `<button type="button" class="emp-link" onclick="xmEmpTirarLogo()">Tirar logo</button>` : ""}
                <span class="emp-nota">PNG, JPG ou WEBP. A imagem é reduzida antes de subir.</span>
            </div>
        </div>`;
    return `${logo}
        <div class="emp-form">
            ${_empCampo("emp-nome", "Nome", v.nome, 'maxlength="80"')}
            ${_empCampo("emp-sigla", "Sigla", v.sigla, 'maxlength="4" style="text-transform:uppercase"')}
            ${_empCampo("emp-razao", "Razão social", v.razao_social, 'maxlength="150"')}
            ${_empCampo("emp-cnpj", "CNPJ", v.cnpj, 'maxlength="18" inputmode="numeric"')}
        </div>
        <p class="emp-nota">A sigla tem até 4 letras ou números e vai no login gerado e nas numerações.${nova ? " O endereço interno da empresa sai do nome e não muda depois." : ""}</p>
        <div class="emp-botoes">
            ${nova ? `<button type="button" class="emp-link" onclick="xmEmpAbrir(null)">Cancelar</button>` : ""}
            <button type="button" class="emp-link emp-salvar" onclick="${nova ? "xmEmpCriar()" : "xmEmpSalvarDados()"}">${nova ? "Criar empresa" : "Salvar"}</button>
        </div>`;
}

/** Aba O que usa: um interruptor por parte do sistema, em grupos. */
function xmEmpModulosHtml(catalogo, modulos) {
    return xmEmpGrupos(catalogo).map(g => `
        <div class="emp-grupo">${_empEsc(g.grupo)}</div>
        <div class="emp-mods">${g.itens.map(m => {
            const on = !!(modulos && modulos[m.chave]);
            return `<label class="emp-mod${on ? "" : " off"}">
                    <button type="button" class="gc-toggle${on ? " gc-toggle--on" : ""}" role="switch" aria-checked="${on}"
                            title="${on ? "Desligar" : "Ligar"}" onclick="xmEmpModulo('${_empEsc(m.chave)}', ${!on})"><span class="gc-toggle__knob"></span></button>
                    <span>${_empEsc(m.nome)}</span>
                </label>`;
        }).join("")}</div>`).join("") +
        `<p class="emp-nota">Desligado some do menu da empresa. A GC começa com tudo ligado; empresa nova começa sem nada.</p>`;
}

/** Aba Cidades. */
function xmEmpCidadesHtml(e) {
    if (!e.cidades || !e.cidades.length) {
        return `<p class="emp-nota">Esta empresa ainda não tem cidades no sistema: ela é uma base só. Cidades por empresa entram numa próxima etapa.</p>`;
    }
    return `<ul class="emp-cidades">${e.cidades.map(c => `<li>${_empEsc(c)}</li>`).join("")}</ul>
        <p class="emp-nota">As cidades da ${_empEsc(e.nome)} são as de sempre e ainda não mudam por aqui.</p>`;
}

function _empAviso() {
    if (!_empDados || _empDados.outras_ligadas) return "";
    return `<div class="emp-aviso">As outras empresas ainda estão desligadas no servidor: dá pra criar e preparar tudo aqui,
        mas elas só entram no ar depois da etapa "Antes de ligar a segunda empresa".</div>`;
}

function _empPainelHtml() {
    if (_empSel === "nova") {
        return `<div class="emp-cab emp-cab-nova"><div class="emp-cab-nome">Nova empresa</div></div>${xmEmpDadosHtml(null)}`;
    }
    const e = _empDados.empresas.find(x => x.id === _empSel);
    if (!e) return `<div class="emp-vazio">Escolha uma empresa na lista.</div>`;
    const criada = e.criada_em ? `criada em ${new Date(e.criada_em).toLocaleDateString("pt-BR")}` : "";
    const abas = [["dados", "Dados"], ["modulos", "O que usa"], ["cidades", "Cidades"]];
    let corpo = "";
    if (_empAba === "modulos") corpo = xmEmpModulosHtml(_empDados.catalogo, e.modulos);
    else if (_empAba === "cidades") corpo = xmEmpCidadesHtml(e);
    else corpo = xmEmpDadosHtml(e);
    return `
        <div class="emp-cab">
            ${_empSelo(e, true)}
            <div><div class="emp-cab-nome">${_empEsc(e.nome)}${e.principal ? ` <span class="emp-tag">principal</span>` : ""}</div>
                 <div class="emp-cab-situ">${_empSituacaoHtml(e)}${criada ? `<span class="emp-situ">· ${_empEsc(criada)}</span>` : ""}</div></div>
        </div>
        <nav class="emp-abas">${abas.map(([k, t]) =>
            `<button type="button" class="emp-aba${_empAba === k ? " ativa" : ""}" onclick="xmEmpAba('${k}')">${t}</button>`).join("")}</nav>
        <div class="emp-aba-corpo">${corpo}</div>`;
}

function _empDesenhar() {
    const tela = document.getElementById("emp-conteudo");
    if (!tela) return;
    if (_empErro) {
        tela.innerHTML = `<div class="emp-vazio">${_empEsc(_empErro)}</div>`;
        return;
    }
    if (!_empDados) {
        tela.innerHTML = `<div class="fechamento-empty"><div class="xm-carregando xm-carregando-p" role="status"><span>Carregando</span></div></div>`;
        return;
    }
    tela.innerHTML = `${_empAviso()}
        <div class="emp-wrap">
            <div class="emp-lista">
                <div class="emp-lista-topo">
                    <input type="text" class="usr-modal-input emp-busca" placeholder="Buscar empresa…" autocomplete="off"
                           value="${_empEsc(_empBusca)}" oninput="xmEmpBuscar(this.value)">
                    <button type="button" class="emp-link emp-nova" onclick="xmEmpAbrir('nova')">Nova</button>
                </div>
                <div id="emp-itens">${_empListaHtml()}</div>
            </div>
            <div class="emp-painel" id="emp-painel">${_empPainelHtml()}</div>
        </div>`;
}

function _empApi(caminho, metodo, corpo) {
    return fetch(API + caminho, {
        method: metodo || "GET",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + localStorage.getItem("token") },
        body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
    }).then(async r => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Não deu certo. Tente de novo.");
        return d;
    });
}

async function _empCarregar() {
    try {
        _empDados = await _empApi("/admin/empresas/lista");
        _empErro = null;
        if (_empSel !== "nova" && !_empDados.empresas.some(e => e.id === _empSel)) {
            _empSel = _empDados.empresas.length ? _empDados.empresas[0].id : null;
        }
    } catch (e) {
        _empErro = e.message;
    }
    _empDesenhar();
}

function abrirEmpresas(event) {
    if (event) event.preventDefault();
    mostrarTela("tela-empresas");
    _empDesenhar();
    _empCarregar();
}

function xmEmpAbrir(id) {
    _empSel = id;
    if (id !== "nova") _empAba = "dados";
    _empDesenhar();
}

function xmEmpAba(aba) {
    _empAba = aba;
    const painel = document.getElementById("emp-painel");
    if (painel) painel.innerHTML = _empPainelHtml();
}

function xmEmpBuscar(termo) {
    _empBusca = termo;
    const itens = document.getElementById("emp-itens");
    if (itens) itens.innerHTML = _empListaHtml();
}

function _empLerForm() {
    const val = id => (document.getElementById(id) || {}).value || "";
    return { nome: val("emp-nome"), sigla: val("emp-sigla"), razao_social: val("emp-razao"), cnpj: val("emp-cnpj") };
}

async function _empGravar(fn) {
    if (_empSalvando) return;
    _empSalvando = true;
    try {
        await fn();
    } catch (e) {
        gcAlert(e.message, "Empresas");
    } finally {
        _empSalvando = false;
    }
}

function xmEmpCriar() {
    return _empGravar(async () => {
        const r = await _empApi("/admin/empresas", "POST", _empLerForm());
        _empSel = r.id;
        _empAba = "modulos"; // empresa nova nasce sem nada: o próximo passo é escolher o que usa
        await _empCarregar();
    });
}

function xmEmpSalvarDados() {
    return _empGravar(async () => {
        await _empApi(`/admin/empresas/${_empSel}`, "PUT", _empLerForm());
        await _empCarregar();
        if (typeof xmBasesCarregar === "function") xmBasesCarregar(); // nome/sigla no alto da barra lateral
    });
}

function xmEmpModulo(chave, ligado) {
    return _empGravar(async () => {
        await _empApi(`/admin/empresas/${_empSel}/modulos`, "PUT", { chave, ligado });
        const e = _empDados.empresas.find(x => x.id === _empSel);
        if (e) e.modulos = { ...e.modulos, [chave]: ligado };
        const painel = document.getElementById("emp-painel");
        if (painel) painel.innerHTML = _empPainelHtml();
    });
}

/** Lado maior até `lado`, sem aumentar imagem pequena. */
function xmEmpMedidas(largura, altura, lado = _EMP_LOGO_LADO) {
    const escala = Math.min(1, lado / Math.max(largura || 1, altura || 1));
    return { largura: Math.max(1, Math.round(largura * escala)), altura: Math.max(1, Math.round(altura * escala)) };
}

function _empReduzir(arquivo) {
    return new Promise((pronto, falhou) => {
        const img = new Image();
        const url = URL.createObjectURL(arquivo);
        img.onload = () => {
            URL.revokeObjectURL(url);
            const m = xmEmpMedidas(img.naturalWidth, img.naturalHeight);
            const canvas = document.createElement("canvas");
            canvas.width = m.largura;
            canvas.height = m.altura;
            canvas.getContext("2d").drawImage(img, 0, 0, m.largura, m.altura);
            // PNG guarda o fundo transparente; se ficar grande, WEBP.
            let dados = canvas.toDataURL("image/png");
            if (dados.length > _EMP_LOGO_MAX) dados = canvas.toDataURL("image/webp", 0.85);
            if (dados.length > _EMP_LOGO_MAX) return falhou(new Error("A imagem ficou grande demais mesmo reduzida. Tente outra."));
            pronto(dados);
        };
        img.onerror = () => { URL.revokeObjectURL(url); falhou(new Error("Não deu pra abrir essa imagem.")); };
        img.src = url;
    });
}

function xmEmpLogoEscolhida(input) {
    const arquivo = input.files && input.files[0];
    input.value = "";
    if (!arquivo) return;
    return _empGravar(async () => {
        const imagem = await _empReduzir(arquivo);
        await _empApi(`/admin/empresas/${_empSel}/logo`, "PUT", { imagem });
        await _empCarregar();
        if (typeof xmBasesCarregar === "function") xmBasesCarregar();
    });
}

function xmEmpTirarLogo() {
    gcConfirm("Tirar a logo desta empresa? No lugar dela aparece a sigla.", () => _empGravar(async () => {
        await _empApi(`/admin/empresas/${_empSel}/logo`, "PUT", { imagem: null });
        await _empCarregar();
        if (typeof xmBasesCarregar === "function") xmBasesCarregar();
    }), "Empresas", "Tirar");
}
