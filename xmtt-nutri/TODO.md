# XMTT Nutri — progresso

## Etapas

- [x] 1. Configuração do projeto (Expo SDK 58, Expo Router em `src/app`, TypeScript, SQLite)
- [x] 2. Banco de dados e persistência (migração, repositórios, snapshot no diário, backup)
- [x] Base TACO 4ª ed. completa (597 alimentos) importada do PDF oficial
- [x] Alimentos iniciais com fonte (TACO, TBCA, rótulo)
- [x] Testes de cálculo, fontes e banco (node:test + node:sqlite)
- [ ] 3. Sistema visual e identidade XMTT
- [ ] 4. Interface principal (Diário)
- [ ] 5. Cadastro e busca de alimentos (local, TACO, Open Food Facts, código de barras)
- [ ] 6. Tela de quantidade com cálculo ao vivo, óleo de preparo
- [ ] 7. Histórico, calendário e gráficos (peso, calorias, proteína)
- [ ] 8. Configurações (metas, horários, tema, dados, sobre)
- [ ] 9. Testes no navegador, revisão visual e correções
- [ ] APK pelo GitHub Actions

## Decisões

- Projeto dentro do repositório GC-Transportes (pasta `xmtt-nutri/`), como o XM Conferência:
  o APK compila no GitHub Actions porque esta máquina não tem Android SDK.
- Valores desconhecidos ficam `null` e aparecem como "—"; o total do dia avisa quantos itens
  ficaram de fora.
- Excluir alimento = arquivar (o diário e as favoritas continuam íntegros).
- Metas têm data de vigência: mudar a meta hoje não altera a comparação de dias passados.
- Óleo de preparo: só entra quando informado; usa TACO nº 272 (884 kcal / 100 g).
