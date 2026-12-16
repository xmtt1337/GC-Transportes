/**
 * Uma empresa por navegador (js/core.js).
 *
 * O token guardado (localStorage) é um só pra todas as abas. Com o seletor de bases, uma aba
 * pode gravar ali o token de OUTRA empresa. O que se protege:
 *   - as outras abas recarregam na hora (evento storage), em vez de seguir mostrando uma
 *     empresa enquanto poderiam passar a ler a outra;
 *   - "sessão substituída" só adota o token guardado se for da mesma empresa; senão recarrega;
 *   - a renovação desta aba não passa por cima da troca de empresa feita noutra.
 * Só o trecho de sessão do core.js roda aqui (o resto dele precisa de tela de verdade).
 */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const CORE = fs.readFileSync(path.join(__dirname, "..", "js", "core.js"), "utf8");
const INICIO = CORE.indexOf("function _gcAdotarTokenDoNavegador");
const FIM = CORE.indexOf("// Pergunta de tempos em tempos");
const TRECHO = CORE.slice(INICIO, FIM);
// As funções do "entrar como" (js/entrar-como.js) que o trecho consulta; aqui a aba está na
// conta de quem entrou (sessionStorage vazio). O outro caso está em entrar-como.test.js.
const COMO = CORE.slice(CORE.indexOf("const GC_TOKEN_COMO"), CORE.indexOf("// `let` e não `const`"));

function tokenDe(empresa) {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    return `${b64({ alg: "HS256" })}.${b64({ id: 5, ...(empresa ? { empresa } : {}), n: Math.random() })}.assinatura`;
}

function carregar(tokenDaAba, guardado) {
    const ouvintes = {};
    const ctx = {
        atob: (s) => Buffer.from(s, "base64").toString("binary"),
        localStorage: {
            dados: { token: guardado },
            getItem(k) { return this.dados[k] ?? null; },
            setItem(k, v) { this.dados[k] = v; },
        },
        sessionStorage: { getItem: () => null },
        window: {
            addEventListener: (ev, fn) => { ouvintes[ev] = fn; },
            location: { recarregou: 0, reload() { this.recarregou++; } },
        },
    };
    vm.createContext(ctx);
    vm.runInContext(COMO, ctx);
    vm.runInContext(`let token = ${JSON.stringify(tokenDaAba)}; let _gcSaindo = false;`, ctx);
    vm.runInContext(TRECHO, ctx);
    return {
        ctx, ouvintes,
        token: () => vm.runInContext("token", ctx),
        saindo: () => vm.runInContext("_gcSaindo", ctx),
    };
}

test("o trecho de sessão foi achado no core.js", () => {
    assert.ok(INICIO > 0 && FIM > INICIO);
    assert.match(COMO, /function gcEstaComo/);
    assert.match(TRECHO, /function gcOutraEmpresa/);
});

test("empresa do token: lida do conteúdo; sem empresa ou token torto, não dá pra afirmar", () => {
    const a = carregar(tokenDe("gc"), null);
    assert.strictEqual(a.ctx.gcEmpresaDoToken(tokenDe("norte")), "norte");
    assert.strictEqual(a.ctx.gcEmpresaDoToken("lixo"), null);
    assert.strictEqual(a.ctx.gcOutraEmpresa(tokenDe("gc"), tokenDe("norte")), true);
    assert.strictEqual(a.ctx.gcOutraEmpresa(tokenDe("gc"), tokenDe("gc")), false);
    assert.strictEqual(a.ctx.gcOutraEmpresa(tokenDe(null), tokenDe("norte")), false);
});

test("outra aba trocou de empresa: esta recarrega; mesma empresa ou saída do sistema, não", () => {
    const a = carregar(tokenDe("gc"), tokenDe("gc"));
    a.ouvintes.storage({ key: "token", newValue: tokenDe("gc") });
    a.ouvintes.storage({ key: "token", newValue: null });
    a.ouvintes.storage({ key: "outra", newValue: tokenDe("norte") });
    assert.strictEqual(a.ctx.window.location.recarregou, 0);
    a.ouvintes.storage({ key: "token", newValue: tokenDe("norte") });
    assert.strictEqual(a.ctx.window.location.recarregou, 1);
    assert.strictEqual(a.saindo(), true, "trava o 'sessão expirou' enquanto recarrega");
});

test("sessão substituída: adota o token da mesma empresa; de outra, recarrega sem adotar", () => {
    const novoGc = tokenDe("gc");
    const mesma = carregar(tokenDe("gc"), novoGc);
    assert.strictEqual(mesma.ctx._gcAdotarTokenDoNavegador(), true);
    assert.strictEqual(mesma.token(), novoGc);

    const daAba = tokenDe("gc");
    const outra = carregar(daAba, tokenDe("norte"));
    assert.strictEqual(outra.ctx._gcAdotarTokenDoNavegador(), false);
    assert.strictEqual(outra.token(), daAba);
    assert.strictEqual(outra.ctx.window.location.recarregou, 1);
});

test("renovação: grava o token novo, salvo se outra aba já trocou de empresa", () => {
    const a = carregar(tokenDe("gc"), tokenDe("gc"));
    const renovado = tokenDe("gc");
    a.ctx._gcGuardarToken(renovado);
    assert.strictEqual(a.ctx.localStorage.dados.token, renovado);

    const daNorte = tokenDe("norte");
    const b = carregar(tokenDe("gc"), daNorte);
    b.ctx._gcGuardarToken(tokenDe("gc"));
    assert.strictEqual(b.ctx.localStorage.dados.token, daNorte);
});
