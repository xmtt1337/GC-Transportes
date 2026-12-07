# Fontes dos dados nutricionais

Regra do app: **nenhum número inventado**. Todo valor tem origem declarada no cadastro
(campo "Origem dos valores" + referência). O que a fonte não informa fica desconhecido
(`null`, aparece como "—") e não entra nos totais; o diário avisa quantos itens ficaram de fora.

## TACO — base offline completa

- Tabela Brasileira de Composição de Alimentos, 4ª edição revisada e ampliada,
  NEPA/Unicamp, 2011.
  PDF oficial: <https://nepa.unicamp.br/wp-content/uploads/sites/27/2023/10/taco_4_edicao_ampliada_e_revisada.pdf>
- Importada da Tabela 1 (composição centesimal) por `scripts/importar_taco.py`: 597 alimentos,
  15 grupos, valores por 100 g de parte comestível → `src/data/taco.ts`.
- Conversão dos símbolos: `NA` (não aplicável) e `Tr` (traço) = 0; `*` (em reavaliação) e
  célula vazia (não analisado) = desconhecido.
- Na importação, cada linha foi conferida pela coluna de kJ (kcal × 4,184 ≈ kJ). Nos testes:
  597 itens numerados de 1 a 597, itens de referência iguais ao PDF, nenhum valor impossível
  e item "em reavaliação" como desconhecido.
- Um alimento da TACO só vira cadastro do usuário quando ele o registra pela primeira vez.

## TBCA — itens que a TACO não traz

Tabela Brasileira de Composição de Alimentos, FoRC/USP (<https://www.tbca.net.br/>).
Consultada item a item, pelo código indicado na referência do cadastro.

## Rótulos

Produtos industrializados usam a tabela nutricional da embalagem (porção declarada).
Lotes e versões mudam: o cadastro pode ser editado, e editar não altera registros antigos.

## Open Food Facts — busca online

- API pública (<https://world.openfoodfacts.org>), dados de colaboradores, licença ODbL.
- Busca prioriza produtos vendidos no Brasil; até ~10 buscas por minuto (o app espera a
  digitação parar e guarda resultados em cache).
- Validação antes de mostrar: nome presente, energia em kcal (ou convertida de kJ), valores
  dentro do possível por 100 g. Produtos com campos faltando aparecem como **Incompleto**;
  com energia que não bate com os macros, como **Conferir**. Nada é preenchido por suposição.

## Alimentos iniciais

Valores por porção de referência (kcal · proteína · carboidrato · gordura · fibra, em g).

| Alimento | Referência | kcal | P | C | G | Fibra | Origem | Observação |
|---|---|---|---|---|---|---|---|---|
| Arroz Chinês cozido | 100 g | 128 | 2,5 | 28,1 | 0,2 | 1,6 | TACO (estimado) | Referência TACO nº 3 (arroz tipo 1, cozido). Substitua pelos dados da embalagem do Chinês. |
| Arroz Chinês cru | 100 g | 358 | 7,2 | 78,8 | 0,3 | 1,6 | TACO (estimado) | Referência TACO nº 4 (arroz tipo 1, cru). Substitua pelos dados da embalagem do Chinês. |
| Frango sassami cru | 100 g | 119 | 21,5 | 0 | 3 | 0 | TACO (estimado) | Referência TACO nº 409 (peito de frango sem pele, cru). |
| Frango sassami grelhado | 100 g | 159 | 32 | 0 | 2,5 | 0 | TACO (estimado) | Referência TACO nº 410 (peito de frango sem pele, grelhado). |
| Ovo cozido | 100 g | 146 | 13,3 | 0,6 | 9,5 | 0 | TACO | TACO nº 488 (ovo de galinha inteiro, cozido 10 min). Unidade de 50 g estimada — ajuste ao seu ovo. |
| Ovo frito | 100 g | 143 | 13 | 1,6 | 8,9 | 0 | TACO | TACO nº 489 (ovo cru) — só o ovo. O óleo do preparo é informado à parte a cada registro. |
| Batata-doce cozida | 100 g | 77 | 0,6 | 18,4 | 0,1 | 2,2 | TACO | TACO nº 88 (batata-doce cozida). |
| Batata-doce assada | 100 g | 145 | 2,19 | 35,3 | 0,28 | 3,9 | TBCA | TBCA BRC0302B (batata-doce sem casca, assada, sem óleo, sem sal). |
| Banana prata | 100 g | 98 | 1,3 | 26 | 0,1 | 2 | TACO | TACO nº 182 (banana prata, crua). |
| Banana nanica | 100 g | 92 | 1,4 | 23,8 | 0,1 | 1,9 | TACO | TACO nº 179 (banana nanica, crua). |
| Aveia em flocos | 100 g | 394 | 13,9 | 66,6 | 8,5 | 9,1 | TACO | TACO nº 7 (aveia, flocos, crua). |
| Pão de forma | 100 g | 256 | 10,1 | 49,6 | 2,49 | 2,63 | TBCA | TBCA BRC0003A (pão de forma tradicional, média de marcas). Cadastre o peso da fatia da sua marca. |
| Leite integral | 100 g | 65 | 2,35 | 7,16 | 3,04 | 0 | TBCA | TBCA BRC0044G (leite de vaca integral UHT). Valores por 100 g; 100 ml ≈ 103 g. |
| Pasta de amendoim | 100 g | 615 | 26,5 | 21,6 | 48,4 | 6,5 | TBCA | TBCA BRC0290T (pasta de amendoim integral). Troque pelo rótulo da sua marca se for diferente. |
| Farinha de arroz | 100 g | 363 | 1,3 | 85,5 | 0,3 | 0,6 | TACO | TACO nº 31 (farinha de arroz enriquecida). |
| Snickers | 45 g | 217 | 4 | 27 | 10 | 1,2 | Rótulo | Tabela da barra de 45 g, conferida no Open Food Facts (EAN 7896423420180). |
| Dark Mass | 150 g | 588 | 20 | 125 | 0,9 | 0 | Rótulo | Tabela oficial Dark Lab, preparo com água: porção de 150 g (4 dosadores). Leite do preparo: registre à parte. |

Notas:

- **Arroz Chinês** e **frango sassami** usam a referência genérica da TACO marcada como
  *estimado* até serem trocados pelos dados da embalagem/corte. Cru e cozido são cadastros
  separados e nunca se misturam.
- **Ovo frito**: só o ovo (TACO nº 489). A gordura do preparo é informada a cada registro;
  o app usa óleo vegetal genérico (TACO nº 272: 884 kcal e 100 g de gordura por 100 g).
- **Leite integral** está por 100 g (a TACO marca o leite integral como "em reavaliação").
- **Dark Mass**: porção de 150 g (4 dosadores de 37,5 g) preparada com água; leite ou outro
  líquido do preparo é registrado à parte.
