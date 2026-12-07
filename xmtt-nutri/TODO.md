# XMTT Nutri — progresso

## Etapas

- [x] 1. Configuração do projeto (Expo SDK 58, Expo Router em `src/app`, TypeScript, SQLite)
- [x] 2. Banco de dados e persistência (migração, repositórios, snapshot no diário, backup)
- [x] Base TACO 4ª ed. completa (597 alimentos) importada do PDF oficial
- [x] Alimentos iniciais com fonte (TACO, TBCA, rótulo) — ver docs/FONTES.md
- [x] 3. Sistema visual e identidade XMTT (tema escuro/claro, Geist, controles, painéis, marca XM)
- [x] 4. Diário (dia, calendário, metas e quanto falta, refeições, editar/mover/remover com desfazer)
- [x] 5. Busca e cadastro (local, TACO offline, Open Food Facts, código de barras, formulário)
- [x] 6. Quantidade com cálculo ao vivo, medida caseira, óleo de preparo
- [x] 7. Histórico (calendário, resumo do dia, médias, gráficos de calorias, proteína e peso)
- [x] 8. Perfil (peso, metas com vigência, refeições/horários, tema, CSV, backup/restauração, sobre)
- [x] 9. Testes no navegador (puppeteer + Chrome), revisão visual escuro/claro e correções
- [x] Ícones e abertura gerados do monograma XM (`npm run icones`)
- [x] Workflow do APK (`.github/workflows/xmtt-nutri-apk.yml`)
- [x] Primeira execução do workflow no GitHub (06/12/2026): testes, compilação e assinatura com a
      chave XM ok; APK de 29 MB nos artefatos da execução
- [x] Link fixo para instalar pelo celular (release `xmtt-nutri`, atualizada a cada build)
- [ ] Instalar no celular e conferir câmera (código de barras) e compartilhamento (CSV/backup),
      que só funcionam no aparelho
- [x] Crash ao tocar nas abas (Expo Router 58 não passa `navigation` para a barra de abas)
      corrigido; teste no emulador Android antes de publicar o APK
- [x] Open Food Facts: valores duvidosos (porção digitada como 100 g) marcados e recolhidos;
      embalagens iguais agrupadas
- [x] Cadastro da pessoa (nome, sexo, idade, altura, peso, rotina, objetivo, ritmo, refeições)
      e metas calculadas por ele — sem metas fixas no código
- [x] Sugestões para fechar o dia (alimentos que fazem sentido em cada refeição, porções reais)
- [x] Conta online opcional: servidor em `servidor/` (Node + Postgres), backup automático,
      recuperação de senha, exclusão de conta (página pública para a Play Store)
- [x] Alimentos iniciais só genéricos (sem marcas)
- [x] API no ar: https://xmtt-nutri-api.onrender.com (Render Free, Virginia + Neon próprio)
- [ ] Brevo: remetente verificado + `BREVO_API_KEY`/`EMAIL_REMETENTE` no Render (sem isso o
      "esqueci a senha" responde indisponível) — passo a passo em `servidor/README.md`
- [ ] Para publicar na Play Store: política de privacidade (página pública), ficha da loja,
      conta de desenvolvedor, e trocar o APK por AAB (`bundleRelease`)

## Ideias para depois

- Lembrete por notificação no horário das refeições.
- Avisar quando o peso mudar bastante desde o cálculo das metas e oferecer recalcular.
- Água e micronutrientes (a TACO tem sódio, cálcio, ferro…; a importação atual só traz o necessário).
- Leitura do rótulo por foto (OCR) para preencher o cadastro.

## Decisões

- Projeto dentro do repositório GC-Transportes (pasta `xmtt-nutri/`), como o XM Conferência:
  o APK compila no GitHub Actions porque esta máquina não tem Android SDK.
- APK: push gera artefato; release só rodando o workflow à mão com "publicar" (não usa o
  "latest" do repositório, que é o link fixo do XM Conferência).
- Valores desconhecidos ficam `null` e aparecem como "—"; o total do dia avisa quantos itens
  ficaram de fora.
- Excluir alimento = arquivar (o diário e as favoritas continuam íntegros). Refeição idem.
- Metas têm data de vigência: mudar a meta hoje não altera a comparação de dias passados.
- Óleo de preparo: só entra quando informado; usa TACO nº 272 (884 kcal / 100 g).
- "Bateu a meta de calorias" no histórico = 95% ou mais da meta do dia.
- Gráficos: uma série por gráfico, meta em linha (em degraus se mudou no período), dia sem
  registro fica sem coluna (não vira zero).
- Licença do template do Expo removida: a licença do produto é decisão da XMTT Systems.
- Conta é opcional: o app inteiro funciona sem ela (e sem o servidor no ar). Com conta, o
  backup completo vai para o servidor alguns segundos depois de cada alteração; ao entrar num
  aparelho que já tem diário, a pessoa escolhe qual fica.
- O cadastro é obrigatório na primeira abertura: as metas saem dele (docs/CALCULO.md).
