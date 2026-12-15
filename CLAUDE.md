# XMTT Systems: regras do projeto

O sistema atende várias empresas (transportadoras clientes). A GC Transportes é só a primeira,
a empresa "principal". Tudo o que for feito de novo precisa funcionar para qualquer empresa,
não só para a GC.

## Toda coisa nova: pensar em várias empresas

Antes de implementar uma tela, rota, regra ou rotina nova, confira os pontos abaixo.

1. **Nada fixo da GC no código.** Nome, sigla, CNPJ, cidades ou polos, telefone, ID de
   planilha, e-mail, horário ou valor de regra não ficam chumbados.
   - Identidade da empresa (nome, sigla, razão social, CNPJ):
     `modules/empresas/identidade.js` (`identidade.ler(sql)`).
   - Regra que muda de empresa para empresa: item novo no catálogo
     `sistema-backend/modules/empresas/catalogo.js`, lido com `ler(sql, chave)` de
     `modules/empresas/config.js`. O padrão vale para quem não configurou.
   - O usuário configura pela tela; não se pede para ele digitar código. Quando há opções,
     ele escolhe numa lista.
2. **Os dados ficam na empresa de quem usa.** Cada empresa tem a sua "gaveta" (schema
   `eN`). A GC fica no `public`. Tabela nova vai para a gaveta sozinha: as consultas não
   precisam saber de qual empresa são. Só fica fora das gavetas o que é do sistema inteiro,
   como a tabela `empresas`. Isso está em `modules/empresas/gavetas.js` (FORA_DAS_GAVETAS).
3. **Parte do sistema que uma empresa pode ter ou não: entra na lista "O que usa".** Isso
   vale para uma transportadora nova, um módulo novo ou uma área nova do menu.
   - Backend: acrescente `{ chave, nome, grupo }` em `MODULOS`, no arquivo
     `sistema-backend/modules/empresas/modulos.js`. A principal começa com tudo ligado; as
     outras empresas começam desligadas.
   - Front: acrescente a mesma chave em `_XM_MODULOS_REGRAS`, no arquivo
     `meusite/js/modulos.js`. Ali entram os começos de rota (`data-rota` do menu) e os
     grupos do menu, para o menu sumir quando a empresa não tiver a parte.
   - Teste a parte desligada: o menu some e o endereço direto não abre.
   - Ver também `modules/empresas/PLANO.md`. Barrar as rotas no servidor ainda está
     pendente.
4. **Cargos.** Use `ehTopo` e `ehDev`, de `sistema-backend/modules/auth/cargos.js`.
   Nunca compare `role === "dev"` para coisa de dentro da empresa. Numa lista de cargos
   (`["admin", "dev"]`), o "diretor" entra junto com o "dev".
   - `dev` é o dono do sistema (XMTT). Vê todas as empresas e não aparece em nenhuma
     lista de pessoas.
   - `diretor` é o topo de uma empresa. Pode tudo, mas só dentro dela.
   - Coisa de dentro da empresa usa `ehTopo` (dev ou diretor). No servidor, isso é o
     `verificarDev`.
   - Coisa do sistema inteiro usa `ehDev`, no servidor o `verificarDevSistema`. Exemplos:
     cadastro de empresas, módulos, logo, e-mail, número do WhatsApp.
   - No front vale o mesmo: onde aparece `data-roles="dev"` ou uma lista de cargos com
     "dev", o "diretor" vai junto. Isso inclui as extensões, como a XM - Ativos.
   - A conta do dev não aparece para a empresa: lista de pessoas, vínculos e históricos
     filtram com `contaVisivelPara`.
5. **Cara pública = XMTT Systems**, nunca GC. Isso vale para login, páginas públicas e
   textos para fora.

Se a coisa nova não se encaixar em nenhum desses pontos, pergunte antes de chumbar.
