// Login › "Confirme seu e-mail": quem digitava o domínio errado ("gmial.com") recebia do
// servidor um 409 com "Você quis dizer ...gmail.com?". A tela montava a pergunta, mas o
// finally do envio repintava a etapa e o repinte escondia a caixa no mesmo instante: o
// botão parecia não fazer nada e a pessoa ficava presa ali sem saber o porquê.
//
// Roda o script de verdade do login.html num DOM de mentira.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "login.html"), "utf8");
// O script principal é o último <script> da página (o primeiro é o do HTTPS obrigatório).
const blocos = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const fonte = blocos[blocos.length - 1];

const SUGESTAO = "carlos.exemplo@gmail.com";

function montar(respostas) {
    const els = {};
    const el = id => els[id] || (els[id] = {
        id, style: {}, value: "", innerText: "", innerHTML: "", disabled: false, onclick: null,
        classList: { _c: new Set(), add(c) { this._c.add(c); }, remove(c) { this._c.delete(c); }, contains(c) { return this._c.has(c); } },
        focus() {}, addEventListener() {},
    });
    const memoria = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
    const pedidos = [];
    const ctx = {
        console, setTimeout, clearTimeout,
        navigator: {},
        localStorage: memoria(), sessionStorage: memoria(),
        window: { location: { href: "" } },
        document: { getElementById: el },
        fetch: async (url, opcoes) => {
            const corpo = opcoes && opcoes.body ? JSON.parse(opcoes.body) : {};
            pedidos.push({ url, corpo });
            const r = respostas(url, corpo);
            return { ok: r.status < 400, status: r.status, json: async () => r.corpo };
        },
    };
    vm.createContext(ctx);
    vm.runInContext(fonte + "\n;globalThis.__login = { _abrirEmailPanel, _emailEnviarCodigo, _emailVoltarEndereco, _emailLimparAviso };", ctx);
    return { api: ctx.__login, el, pedidos };
}

// Servidor: domínio parecido com um conhecido pede confirmação (server.js, /meu-email/solicitar).
const servidor = (url, corpo) => {
    if (url.endsWith("/meu-email/solicitar") && corpo.email.endsWith("@gmial.com") && !corpo.confirmado)
        return { status: 409, corpo: { error: `Você quis dizer ${SUGESTAO}?`, sugestao: SUGESTAO, confirmar: true } };
    return { status: 200, corpo: { ok: true, email: corpo.email } };
};

test("domínio parecido: a pergunta 'Você quis dizer' fica na tela depois do envio", async () => {
    const m = montar(servidor);
    m.api._abrirEmailPanel("tok", "Carlos Exemplo");
    m.el("e-email").value = "carlos.exemplo@gmial.com";
    await m.api._emailEnviarCodigo();
    assert.strictEqual(m.el("e-sugestao").style.display, "", "a caixa da sugestão sumiu logo depois de aparecer");
    assert.strictEqual(m.el("e-sugestao-texto").innerText, `Você quis dizer ${SUGESTAO}?`);
    assert.strictEqual(m.el("e-sugestao-usar").innerText, `Usar ${SUGESTAO}`);
    assert.strictEqual(m.el("emailBtn").innerHTML, "Enviar código", "o botão volta ao normal");
    assert.strictEqual(m.el("emailBtn").disabled, false);
});

test("'Usar' a sugestão troca o e-mail, esconde a caixa e manda o código", async () => {
    const m = montar(servidor);
    m.api._abrirEmailPanel("tok", "Carlos Exemplo");
    m.el("e-email").value = "carlos.exemplo@gmial.com";
    await m.api._emailEnviarCodigo();
    m.el("e-sugestao-usar").onclick();
    await new Promise(r => setImmediate(r));
    assert.strictEqual(m.el("e-email").value, SUGESTAO);
    assert.strictEqual(m.el("e-sugestao").style.display, "none");
    assert.strictEqual(m.el("emailTitle").innerText, "Digite o código");
    assert.strictEqual(m.pedidos.at(-1).corpo.email, SUGESTAO);
});

test("mexer no campo, voltar pro endereço ou abrir a tela de novo esconde a sugestão", async () => {
    const m = montar(servidor);
    const mostrarSugestao = async () => {
        m.api._abrirEmailPanel("tok", "Carlos Exemplo");
        m.el("e-email").value = "carlos.exemplo@gmial.com";
        await m.api._emailEnviarCodigo();
        assert.strictEqual(m.el("e-sugestao").style.display, "");
    };
    await mostrarSugestao();
    m.api._emailLimparAviso();
    assert.strictEqual(m.el("e-sugestao").style.display, "none");

    await mostrarSugestao();
    m.api._emailVoltarEndereco();
    assert.strictEqual(m.el("e-sugestao").style.display, "none");

    await mostrarSugestao();
    m.api._abrirEmailPanel("tok", "Carlos Exemplo");
    assert.strictEqual(m.el("e-sugestao").style.display, "none");
});

test("e-mail certo vai direto pro código, sem caixa de sugestão", async () => {
    const m = montar(servidor);
    m.api._abrirEmailPanel("tok", "Carlos Exemplo");
    m.el("e-email").value = SUGESTAO;
    await m.api._emailEnviarCodigo();
    assert.notStrictEqual(m.el("e-sugestao").style.display, "");
    assert.strictEqual(m.el("emailTitle").innerText, "Digite o código");
    assert.match(m.el("emailSucessoTexto").innerText, /15 minutos/);
});
