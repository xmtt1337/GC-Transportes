/**
 * Página pública para excluir a conta sem abrir o app (a Play Store exige um link assim).
 * HTML simples, sem script; o formulário é enviado para a própria página.
 */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function paginaExclusao({ ok = false, erro = null } = {}) {
  const corpo = ok
    ? `<h1>Conta excluída</h1>
       <p>A conta, o cadastro, as sessões e o backup guardado no servidor foram apagados. Os dados que estiverem no celular continuam lá até você desinstalar o app.</p>`
    : `<h1>Excluir conta do XMTT Nutri</h1>
       <p>Apaga a conta, o cadastro (peso, idade, objetivo), as sessões e o backup guardado no servidor. Não dá para desfazer.</p>
       <p>No app também dá para excluir: Perfil › Conta › Excluir conta.</p>
       ${erro ? `<p class="erro">${esc(erro)}</p>` : ''}
       <form method="post" action="/excluir-conta">
         <label>E-mail<input type="email" name="email" autocomplete="email" required></label>
         <label>Senha<input type="password" name="senha" autocomplete="current-password" required></label>
         <button type="submit">Excluir minha conta</button>
       </form>`;
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Excluir conta · XMTT Nutri</title>
<style>
  body { margin: 0; background: #111315; color: #E8EAED; font: 16px/1.5 system-ui, sans-serif; }
  main { max-width: 440px; margin: 0 auto; padding: 48px 20px; }
  h1 { font-size: 22px; margin: 0 0 12px; }
  p { color: #A4A9B0; }
  label { display: block; margin-top: 16px; font-size: 14px; color: #A4A9B0; }
  input { display: block; width: 100%; box-sizing: border-box; margin-top: 6px; padding: 12px; border: 1px solid #2A2E33; border-radius: 8px; background: #181B1E; color: #E8EAED; font-size: 16px; }
  button { margin-top: 24px; width: 100%; padding: 14px; border: 0; border-radius: 8px; background: #E5484D; color: #fff; font-size: 16px; font-weight: 600; }
  .erro { color: #FF8A8D; }
  footer { margin-top: 40px; font-size: 13px; color: #6B7178; }
</style>
</head>
<body>
<main>
${corpo}
<footer>XMTT Nutri · XMTT Systems</footer>
</main>
</body>
</html>`;
}
