# XMTT Nutri

Diário alimentar para Android, feito para bulking: registrar o que comeu em poucos toques,
ver quanto falta para as metas do dia e acompanhar a evolução. Produto da XMTT Systems.

- Funciona 100% offline (SQLite no aparelho). A internet só é usada para buscar produtos
  no Open Food Facts.
- Base TACO completa (597 alimentos) embutida, mais alimentos iniciais com fonte declarada.
- Cada registro guarda uma cópia dos valores: editar um alimento não muda o passado.
- Valor que a fonte não informa fica **desconhecido**, nunca zero. Óleo de preparo só entra
  quando informado.

## O que tem

| Área | Funções |
|---|---|
| Diário | navegação por dia e calendário, calorias e P/C/G com meta e quanto falta, distribuição dos macros, refeições com horário, editar/mover/remover com desfazer, copiar outro dia |
| Adicionar | recentes (com a última quantidade), favoritos, refeições favoritas, busca local + TACO (offline) + Open Food Facts (online), código de barras, cadastro manual |
| Quantidade | gramas, ml, unidade ou medida caseira, atalhos, óleo de preparo, cálculo ao vivo |
| Alimentos | cadastrar/editar (100 g, 100 ml, porção da embalagem, unidade), ícone, categoria, origem, aviso de valores incoerentes, arquivar/restaurar |
| Favoritas | salvar uma refeição do diário, reaplicar com um toque ou revisando itens e quantidades |
| Histórico | calendário com progresso, resumo do dia, médias, gráficos de calorias, proteína e peso (7/30/90 dias) |
| Perfil | peso, metas com data de vigência, refeições e horários, tema escuro/claro/sistema, exportar CSV, backup e restauração, sobre |

Metas iniciais: 3.900 kcal · 190 g proteína · 520 g carboidrato · 110 g gordura (editáveis).

## Rodar

Requisitos: Node 22+ e npm.

```bash
cd xmtt-nutri
npm install
npm start          # Expo: abra no celular com o app Expo Go ou um development build
npm run web        # versão web (útil para testar telas; câmera só no app)
```

Verificações:

```bash
npm test           # 100 testes (node:test + node:sqlite): cálculos, banco, fontes, formulário, gráficos
npm run typecheck  # TypeScript
npx expo-doctor    # dependências do Expo
```

Os testes rodam o mesmo código de banco do app contra o SQLite do Node (`testes/helpers/db.ts`),
com dados fictícios marcados como TESTE.

## Instalar no celular

Abra no navegador do Android:

**https://github.com/xmtt1337/GC-Transportes/releases/download/xmtt-nutri/xmtt-nutri.apk**

O link é fixo e sempre baixa a versão mais nova. Na primeira vez o Android pede para permitir
a instalação pelo navegador ("fontes desconhecidas"). Para atualizar, abra o mesmo link e instale
por cima: os dados continuam no aparelho.

## Gerar o APK (Android)

### Pelo GitHub Actions (como está configurado)

O workflow `.github/workflows/xmtt-nutri-apk.yml` roda a cada push que mexe em `xmtt-nutri/` (menos arquivos `.md`)
ou à mão (Actions → *XMTT Nutri (APK)* → *Run workflow*):
testes → `expo prebuild` → `gradlew assembleRelease` (arm64 + armv7) → assinatura com a chave XM →
publicação no link fixo acima (release `xmtt-nutri`, que não mexe no "latest", que é do XM Conferência).

- O APK também fica em Actions → execução → *Artifacts* → `xmtt-nutri` por 30 dias.
- A assinatura usa os secrets `XM_KEYSTORE_BASE64` e `XM_KEYSTORE_PASSWORD` (alias `xm`), os mesmos do
  XM Conferência. Sem eles o APK sai com chave de debug: instala, mas não atualiza uma versão assinada.
- Versão: `1.0.<número da execução>`; o `versionCode` cresce sozinho, então dá para instalar por cima.

### Alternativas

- **EAS Build (nuvem da Expo):** `npx eas-cli@latest build -p android --profile preview` (precisa de conta Expo;
  gera um `eas.json` na primeira vez).
- **Na máquina:** com Android Studio (SDK + JDK 17) instalado, `npx expo run:android --variant release`
  ou `npx expo prebuild -p android` e `cd android && ./gradlew assembleRelease`.

## Estrutura

```
src/app/          telas (Expo Router): (tabs)/ diário, histórico, alimentos, perfil; adicionar,
                  alimento/[id], favorita/[id], copiar, scanner, metas, refeicoes, peso, dados, sobre
src/db/           banco: schema e migração, alimentos, registros, refeições, favoritas, metas/peso, backup
src/lib/          regras puras: cálculo nutricional, formatação pt-BR, datas, TACO, Open Food Facts
src/features/     componentes por área (diário, alimento, calendário, histórico, arquivos)
src/ui/           sistema visual: tema, tipografia, controles, painéis, ícones, marca XM
src/data/         TACO gerada (taco.ts) e alimentos iniciais (seed-foods.ts)
scripts/          importar_taco.py (PDF oficial → taco.ts), gerar-icones.mjs (ícones e abertura)
testes/           node:test
```

## Dados nutricionais

Origem e critérios de cada número: [docs/FONTES.md](docs/FONTES.md).
