# Como o app calcula as metas e as sugestões

Tudo aqui está no código em `src/lib/plan.ts` (metas) e `src/lib/coach.ts` + `src/lib/coach-foods.ts`
(sugestões), com testes em `testes/plano.test.ts` e `testes/coach.test.ts`.

## Metas diárias (cadastro)

1. **Gasto em repouso** — equação de Mifflin-St Jeor (1990), a que melhor estima o gasto de
   adultos saudáveis segundo a revisão da Academy of Nutrition and Dietetics (Frankenfield et al., 2005):
   - homens: `10 × peso + 6,25 × altura − 5 × idade + 5`
   - mulheres: `10 × peso + 6,25 × altura − 5 × idade − 161`
2. **Gasto do dia** — repouso × fator de atividade:

   | Rotina | Fator |
   |---|---|
   | Sedentário (trabalho sentado, sem treino) | 1,2 |
   | Pouco ativo (treina 1–3×/semana) | 1,375 |
   | Ativo (3–5×/semana) | 1,55 |
   | Muito ativo (6–7×/semana) | 1,725 |
   | Atleta (2×/dia ou trabalho braçal pesado) | 1,9 |

3. **Objetivo** — ajuste sobre o gasto do dia:

   | | Devagar | Moderado | Rápido |
   |---|---|---|---|
   | Ganhar massa | +10% | +15% | +20% |
   | Perder gordura | −10% | −20% | −25% |

   Manter: sem ajuste. Ao perder, as calorias nunca ficam abaixo do gasto em repouso nem de
   1.500 kcal (homens) / 1.200 kcal (mulheres). Arredonda para 50 kcal.
   A variação de peso mostrada usa ~7.700 kcal por kg.
4. **Proteína** — 2,0 g/kg (ganhar), 1,8 g/kg (manter), 2,2 g/kg (perder, para preservar
   músculo), dentro da faixa de 1,6–2,2 g/kg das revisões sobre treino de força (Morton et al.,
   2018; posição da ISSN, Jäger et al., 2017). Acima de IMC 30 usa o peso equivalente a IMC 30.
5. **Gordura** — 25% das calorias, com mínimo de 0,6 g/kg.
6. **Carboidrato** — o que sobra das calorias (mínimo de 50 g).

Sem cadastro, o app usa a referência de rótulo da ANVISA (IN 75/2020: 2.000 kcal) só como
valor neutro; o cadastro é obrigatório na primeira abertura.

As metas valem a partir de uma data: mudar o cadastro depois não altera a comparação dos dias
anteriores. Em Perfil › Metas diárias dá para recalcular pelo cadastro e o último peso, ou
ajustar à mão.

É uma estimativa para começar: o app orienta acompanhar o peso por 2–4 semanas e ajustar, e
avisa que não substitui um nutricionista (e que menores de 18 anos devem procurar um).

## Sugestões para fechar o dia

Aparecem abaixo do resumo do Diário só quando a meta não fecha.

1. **Projeção do dia** — o que já foi comido + o que a pessoa costuma comer nas refeições que
   ainda não aconteceram (média dos últimos 14 dias, com pelo menos 3 dias registrados; refeição
   pulada conta como zero). Sem histórico, cada refeição que falta conta com a sua fatia da meta
   (café 2 : principal 3 : lanche 1,5). Refeição com horário passado há mais de 1 h conta como feita.
2. **Tolerância** — proteína: 8% (mín. 10 g); calorias: 6% para menos; para mais, 3% (perder),
   6% (manter) ou 20% (ganhar, e só quando o dia acabou). Dentro disso, nada aparece.
3. **Falta** — prioridade: proteína, depois calorias/carboidrato, depois gordura. Para cada
   uma, escolhe uma refeição que ainda vai acontecer (ou, num dia que passou, a que mais ficou
   abaixo da sua fatia) e um alimento que faça sentido nela:
   - primeiro os da própria pessoa usados ao menos 2× nos últimos 45 dias, de preferência os
     que ela já come naquela refeição;
   - senão, básicos da TACO, cada um só no tipo de refeição em que faz sentido (frango e patinho
     em almoço/janta, ovo e queijo no café e lanches, aveia no café, etc.).
   - porções com mínimo, máximo e passo realistas; o máximo vale para a refeição inteira (o que
     já foi comido daquele alimento ali é descontado) e um alimento da pessoa nunca passa de uma
     porção habitual a mais. Uma sugestão por motivo em cada refeição (nada de dois tipos de carne
     no mesmo almoço) e no máximo 3 sugestões.
   - perdendo gordura, a sugestão de proteína não estoura as calorias e prefere alimentos magros.
4. **Sobra** — com refeições pela frente, limita as calorias delas; com o dia encerrado, aponta
   o item que mais pesou (exceto os proteicos) e uma porção menor para os próximos dias.
5. **Dia que passou** — só opina se ao menos metade das refeições tem registro (menos que isso
   costuma ser registro incompleto, não falta de comida). As sugestões viram "para os próximos
   dias" e não têm botão de adicionar.

Hoje, o botão **Adicionar** registra a sugestão na refeição indicada (com desfazer); um básico
da TACO é importado para "Meus alimentos" na primeira vez.
