"""
Importa a Tabela 1 (composição centesimal) da TACO 4ª edição para src/data/taco.ts.

Fonte: Tabela Brasileira de Composição de Alimentos — TACO, 4ª ed. revisada e ampliada,
NEPA/Unicamp, 2011. PDF oficial:
https://nepa.unicamp.br/wp-content/uploads/sites/27/2023/10/taco_4_edicao_ampliada_e_revisada.pdf

Uso:
  pdftotext -enc UTF-8 -table taco.pdf taco_t.txt      (Xpdf 4 / Git for Windows)
  python scripts/importar_taco.py taco_t.txt taco.json
  python scripts/importar_taco.py --ts taco.json src/data/taco.ts

As colunas de cada linha são identificadas pela posição do valor na página (mediana das
linhas completas), porque há células em branco. Conferência: kcal × 4,184 ≈ kJ em todas.
Símbolos da TACO: "NA" (não aplicável) e "Tr" (traço) viram 0; "*" (em reavaliação) e
célula em branco (não analisado) viram null = desconhecido.
"""
import json, re, sys, statistics

if sys.argv[1] == "--ts":
    foods = json.load(open(sys.argv[2], encoding="utf-8"))
    groups = sorted({f["categoria"] for f in foods})
    def num(v):
        return "null" if v is None else ("%g" % v)
    lines = [
        "// Gerado por scripts/importar_taco.py a partir do PDF oficial da TACO 4ª ed. (NEPA/Unicamp).",
        "// Não editar à mão. Valores por 100 g de parte comestível; null = não analisado/em reavaliação.",
        "// [nº TACO, descrição, grupo, kcal, proteína, carboidrato, lipídeos, fibra]",
        "export type TacoRow = [number, string, number, number | null, number | null, number | null, number | null, number | null];",
        "export const TACO_GROUPS: string[] = " + json.dumps(groups, ensure_ascii=False) + ";",
        "export const TACO_ROWS: TacoRow[] = [",
    ]
    for f in foods:
        lines.append("  [%d, %s, %d, %s, %s, %s, %s, %s]," % (f["id"], json.dumps(f["nome"], ensure_ascii=False), groups.index(f["categoria"]),
            num(f["kcal"]), num(f["proteina"]), num(f["carboidrato"]), num(f["gordura"]), num(f["fibra"])))
    lines.append("];")
    open(sys.argv[3], "w", encoding="utf-8", newline="\n").write("\n".join(lines) + "\n")
    print("gravado", sys.argv[3], len(foods))
    sys.exit(0)

text = open(sys.argv[1], encoding="utf-8").read()
VAL = re.compile(r"^(\d+(,\d+)?|NA|Tr|\*)$")
CAT = re.compile(r"^[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+( [a-záéíóúâêôãõç,]+)*$")
CATS = {
    "Cereais e derivados": "Cereais e derivados",
    "Verduras, hortaliças e derivados": "Verduras, hortaliças e derivados",
    "Frutas e derivados": "Frutas e derivados",
    "Gorduras e óleos": "Gorduras e óleos",
    "Pescados e frutos do mar": "Pescados e frutos do mar",
    "Carnes e derivados": "Carnes e derivados",
    "Leite e derivados": "Leite e derivados",
    "Bebidas (alcoólicas e não alcoólicas)": "Bebidas",
    "Ovos e derivados": "Ovos e derivados",
    "Produtos açucarados": "Produtos açucarados",
    "Miscelâneas": "Miscelâneas",
    "Outros alimentos industrializados": "Outros industrializados",
    "Leguminosas e derivados": "Leguminosas e derivados",
    "Nozes e sementes": "Nozes e sementes",
    "Alimentos preparados": "Alimentos preparados",
}
COLS = ["umid", "kcal", "kj", "prot", "lip", "col", "carb", "fib", "cinz", "ca", "mg"]
rows, cat = {}, None
for page in text.split("\f"):
    if "Umidade" not in page or "Tabela 1" not in page:
        continue
    prow = []
    for line in page.split("\n"):
        m = re.match(r"^\s*(\d{1,3})\s{2,}", line)
        if not m:
            s = line.strip()
            s = re.sub(r"\s+", " ", s)
            if s in CATS:
                cat = CATS[s]
            continue
        toks = [(t.start(), t.group()) for t in re.finditer(r"\S+", line[m.end():])]
        toks = [(a + m.end(), t) for a, t in toks]
        k = len(toks)
        while k > 0 and VAL.match(toks[k - 1][1]) and len(toks) - k < 11:
            k -= 1
        prow.append((int(m.group(1)), " ".join(t for _, t in toks[:k]), toks[k:], cat))
    full = [r for r in prow if len(r[2]) == 11]
    centers = [statistics.median(r[2][i][0] for r in full) for i in range(11)]
    for num, desc, vals, c in prow:
        d = {}
        if len(vals) == 11:
            d = {COLS[i]: v for i, (_, v) in enumerate(vals)}
        else:
            for pos, v in vals:
                i = min(range(11), key=lambda j: abs(centers[j] - pos))
                d[COLS[i]] = v
        rows[num] = dict(num=num, desc=desc, cat=c, **d)

def conv(v):
    if v is None or v == "*":
        return None
    if v in ("NA", "Tr"):
        return 0.0
    return float(v.replace(",", "."))

foods = []
for n in sorted(rows):
    r = rows[n]
    f = dict(id=n, nome=r["desc"], categoria=r["cat"], kcal=conv(r.get("kcal")), proteina=conv(r.get("prot")),
             carboidrato=conv(r.get("carb")), gordura=conv(r.get("lip")), fibra=conv(r.get("fib")))
    kj = conv(r.get("kj"))
    if f["kcal"] is not None and kj is not None and abs(f["kcal"] * 4.184 - kj) > 3:
        print("KJ!", n, f["nome"], f["kcal"], kj)
    if None not in (f["kcal"], f["proteina"], f["carboidrato"], f["gordura"]):
        est = 4 * f["proteina"] + 4 * f["carboidrato"] + 9 * f["gordura"]
        if abs(est - f["kcal"]) > max(25, 0.15 * f["kcal"]):
            print("ATWATER?", n, f["nome"], f["kcal"], round(est), r.get("prot"), r.get("carb"), r.get("lip"))
    if any(f[k] is None for k in ("kcal", "proteina", "carboidrato", "gordura")):
        print("NULO", n, f["nome"], {k: f[k] for k in ("kcal", "proteina", "carboidrato", "gordura", "fibra")})
    foods.append(f)
print("total", len(foods), "faltando", [n for n in range(1, 598) if n not in rows])
json.dump(foods, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False)
cats = {}
for f in foods: cats[f["categoria"]] = cats.get(f["categoria"], 0) + 1
print(cats)
