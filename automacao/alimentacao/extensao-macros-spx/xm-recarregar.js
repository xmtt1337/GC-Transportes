// Gancho da XM - Atualizador. Uma copia igual a esta fica na pasta "extensao" de cada extensao
// XM (o teste automacao/xm-atualizador/testes/gancho.test.js confere que todas sao iguais).
//
// Quando o XM Espelho baixa versao nova, a XM - Atualizador pede: "recarregue-se". Desligar e
// ligar pelo chrome.management so rele o codigo; o manifest (versao, permissao, arquivo novo na
// lista) so muda com o recarregar de verdade, que so a propria extensao pode fazer.
// So a XM - Atualizador pode pedir: o id dela e fixo (campo "key" do manifest dela).
(function () {
  const ATUALIZADOR = 'hpleehpoamadmkkgcpjaophljliomccp';
  // fora do Chrome (os testes rodam o fundo.js no node com um chrome falso): nao faz nada
  if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessageExternal) return;
  chrome.runtime.onMessageExternal.addListener((msg, remetente, responder) => {
    if (!msg || msg.xm !== 'recarregar' || !remetente || remetente.id !== ATUALIZADOR) return;
    responder({ ok: true, versao: chrome.runtime.getManifest().version });
    setTimeout(() => chrome.runtime.reload(), 300);
  });
})();
