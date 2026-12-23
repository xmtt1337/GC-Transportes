"""XM - OnHold: junta os exports de pedidos do SPX da pasta Downloads, separa os pedidos em
OnHold e manda o relatorio por e-mail pelo sistema XMTT.

Sucessor do Sleen_OnHolds.exe (GerarOnHolds1.12.py, fora do repositorio), em 23/12/2026:
  - sem senha nenhuma aqui dentro: o repositorio e publico. Quem manda o e-mail e o sistema
    (POST /onhold/relatorio, pelo Brevo), para o destino que a empresa configurou em
    Macros > Relatorio de OnHold;
  - acha a coluna "Status" pelo nome. O antigo procurava na coluna W, que no export de hoje
    (export_forward_order) e "COD Amount";
  - le tambem os CSV de dentro do .zip (o SPX manda o export grande em partes de 10.000);
  - so le export de pedidos do SPX (tem Status, Order ID e SLS Tracking Number): outros
    relatorios da pasta Downloads tambem tem "Status" (CT-e, AT...) e ficam de fora;
  - tira o pedido repetido: o mesmo pedido em dois arquivos vale pelo arquivo mais novo (se la
    ele ja nao esta em OnHold, fica de fora);
  - avisa quando um arquivo vem com exatamente 10.000 linhas sem uma parte seguinte: e o
    limite do export do SPX, entao provavelmente faltou pedido;
  - nunca fica com a janela aberta para sempre: tudo que usa a rede tem prazo, deu certo fecha
    sozinha em 10 s, deu errado espera o ENTER no maximo 5 minutos.

So biblioteca padrao do Python (nada de pip): roda no Python que o vigia ja usa.

Login: o mesmo do XM Vigia (%APPDATA%\\XM_Vigia\\config.json), se este computador tiver; senao
pergunta uma vez e guarda em %APPDATA%\\XM_OnHold\\config.json (fora do repositorio).

Uso: duplo clique no atalho "XM - OnHold" (OnHold.bat), ou  python gerar_onholds.py [--pasta X]
"""

import argparse
import base64
import csv
import datetime
import getpass
import io
import json
import os
import re
import socket
import sys
import time
import unicodedata
import urllib.error
import urllib.request
import zipfile
from xml.sax.saxutils import escape

for _s in (sys.stdout, sys.stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")

BACKEND_PADRAO = "https://sistema-backend-i4uh.onrender.com"
LIMITE_SPX = 10000            # linhas por arquivo no export do SPX
VALOR_ONHOLD = "onhold"
ESPERA_FIM_OK_S = 10
ESPERA_FIM_ERRO_S = 300
TIMEOUT_LOGIN_S = 90          # o servidor pode estar acordando
TIMEOUT_ENVIO_S = 120

APPDATA = os.environ.get("APPDATA", os.path.expanduser("~"))
CONFIG_VIGIA = os.path.join(APPDATA, "XM_Vigia", "config.json")
CONFIG_ONHOLD = os.path.join(APPDATA, "XM_OnHold", "config.json")


class ErroDeConta(Exception):
    """Usuario ou senha recusados: tentar de novo nao muda nada."""


class ErroDoServidor(Exception):
    pass


# --------------------------------------------------------------------------- leitura

def chave_coluna(nome):
    """'Order ID' -> 'orderid'; sem acento, espaco nem caixa."""
    n = unicodedata.normalize("NFD", str(nome or ""))
    n = "".join(c for c in n if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", n.lower())


def indice(cabecalho, *nomes):
    chaves = [chave_coluna(c) for c in cabecalho]
    for n in nomes:
        k = chave_coluna(n)
        if k in chaves:
            return chaves.index(k)
    return None


def decodificar(dados):
    for cod in ("utf-8-sig", "cp1252"):
        try:
            return dados.decode(cod)
        except UnicodeDecodeError:
            continue
    return dados.decode("latin-1")


def separador(amostra):
    return ";" if amostra.count(";") > amostra.count(",") else ","


def ler_csv(dados):
    texto = decodificar(dados)
    return [linha for linha in csv.reader(io.StringIO(texto), delimiter=separador(texto[:4096]))]


def cabecalho_de(inicio):
    """A primeira linha de um CSV, so pelo comeco do arquivo (nao le o resto)."""
    texto = decodificar(inicio)
    primeira = texto.splitlines()[0] if texto else ""
    try:
        return next(csv.reader([primeira], delimiter=separador(primeira)))
    except (StopIteration, csv.Error):
        return []


# A "assinatura" do export de pedidos do SPX (export_forward_order). Outros relatorios tambem
# tem "Status" (CT-e, AT, recebidos...): sem as tres colunas, o arquivo nao e lido.
COLUNAS_DO_EXPORT = ("Status", "Order ID", "SLS Tracking Number")


def eh_export_de_pedidos(cabecalho):
    return all(indice(cabecalho, c) is not None for c in COLUNAS_DO_EXPORT)


def _ler_do_zip(caminho, info):
    with zipfile.ZipFile(caminho) as z:
        return ler_csv(z.read(info))


def tabelas_do_arquivo(caminho):
    """[(nome, cabecalho, carregar)] de um .csv, ou de cada .csv dentro de um .zip.
    carregar() le o arquivo inteiro: so e chamado para o que e export de pedidos."""
    if caminho.lower().endswith(".zip"):
        saida = []
        with zipfile.ZipFile(caminho) as z:
            for info in z.infolist():
                if info.is_dir() or not info.filename.lower().endswith(".csv"):
                    continue
                with z.open(info) as f:
                    cab = cabecalho_de(f.read(8192))
                saida.append((os.path.basename(info.filename), cab, lambda info=info: _ler_do_zip(caminho, info)))
        return saida
    with open(caminho, "rb") as f:
        cab = cabecalho_de(f.read(8192))

    def carregar():
        with open(caminho, "rb") as f:
            return ler_csv(f.read())
    return [(os.path.basename(caminho), cab, carregar)]


_PARTE = re.compile(r"^(.*?)(?:_(\d+))?\.csv$", re.IGNORECASE)


def parte(nome):
    """'export_x_2.csv' -> ('export_x', 2); 'export_x.csv' -> ('export_x', 0)."""
    m = _PARTE.match(nome)
    if not m:
        return nome, 0
    return m.group(1), int(m.group(2) or 0)


def processar(pasta):
    """Junta os exports da pasta. Devolve um dicionario com o resultado (ver o fim)."""
    try:
        nomes = os.listdir(pasta)
    except OSError as e:
        raise ErroDoServidor(f"nao consegui abrir a pasta {pasta}: {e}")
    caminhos = [os.path.join(pasta, n) for n in nomes if n.lower().endswith((".csv", ".zip"))]
    caminhos = [c for c in caminhos if os.path.isfile(c)]
    # O mais novo primeiro: quando o mesmo pedido aparece em dois arquivos, vale o mais novo.
    caminhos.sort(key=lambda c: os.path.getmtime(c), reverse=True)

    arquivos, ignorados, avisos = [], [], []
    cabecalho_saida = None
    # pedido -> True se a linha que vale (a do arquivo mais novo) esta em OnHold
    vistos = {}
    linhas_saida = []
    repetidos = 0
    mudaram = set()   # OnHold num arquivo velho, outro status no mais novo: fica de fora

    for caminho in caminhos:
        try:
            tabelas = tabelas_do_arquivo(caminho)
        except (OSError, zipfile.BadZipFile, csv.Error) as e:
            ignorados.append(f"{os.path.basename(caminho)} (nao abriu: {e})")
            continue
        # Partes do mesmo export (no mesmo .zip ou na mesma pasta): ('base', n)
        partes = {parte(nome) for nome, _, _ in tabelas}
        if not caminho.lower().endswith(".zip"):
            partes |= {parte(n) for n in nomes if n.lower().endswith(".csv")}
        quando = datetime.datetime.fromtimestamp(os.path.getmtime(caminho)).strftime("%d/%m/%Y %H:%M")
        for nome, cab, carregar in tabelas:
            rotulo = nome if caminho.lower().endswith(".csv") else f"{os.path.basename(caminho)} > {nome}"
            if not eh_export_de_pedidos(cab):
                ignorados.append(f"{rotulo} (nao e export de pedidos do SPX)")
                continue
            try:
                linhas = carregar()
            except (OSError, zipfile.BadZipFile, csv.Error) as e:
                ignorados.append(f"{rotulo} (nao abriu: {e})")
                continue
            cab = linhas[0]
            i_status = indice(cab, "Status")
            i_pedido = indice(cab, "Order ID")
            i_rastreio = indice(cab, "SLS Tracking Number", "Tracking Number")
            dados = [l for l in linhas[1:] if any(c.strip() for c in l)]

            base, n = parte(nome)
            # Exatamente o limite e sem parte seguinte: o SPX cortou ali.
            aviso = len(dados) == LIMITE_SPX and (base, n + 1) not in partes
            if aviso:
                qtd = f"{len(dados):,}".replace(",", ".")
                avisos.append(f"{rotulo} veio com {qtd} linhas, o limite do export do SPX: "
                              "pode ter faltado pedido. Exporte um periodo menor.")

            if cabecalho_saida is None:
                cabecalho_saida = list(cab)
            mapa = [indice(cab, c) for c in cabecalho_saida]
            onhold = 0
            for l in dados:
                status = l[i_status] if i_status < len(l) else ""
                esta = chave_coluna(status) == VALOR_ONHOLD
                onhold += esta
                pedido = l[i_pedido].strip() if i_pedido is not None and i_pedido < len(l) else ""
                rastreio = l[i_rastreio].strip() if i_rastreio is not None and i_rastreio < len(l) else ""
                chave = ("p", pedido) if pedido else (("r", rastreio) if rastreio else ("l", tuple(l)))
                if chave in vistos:
                    # Ja veio num arquivo mais novo: vale o status de la.
                    if esta:
                        if vistos[chave]:
                            repetidos += 1
                        else:
                            mudaram.add(chave)
                    continue
                vistos[chave] = esta
                if esta:
                    linhas_saida.append([rotulo] + [(l[j] if j is not None and j < len(l) else "") for j in mapa])
            arquivos.append({"nome": rotulo, "linhas": len(dados), "onhold": onhold, "no_limite": bool(aviso), "data": quando})

    return {
        "cabecalho": (["_arquivo"] + cabecalho_saida) if cabecalho_saida else [],
        "linhas": linhas_saida,
        "arquivos": arquivos,
        "ignorados": ignorados,
        "avisos": avisos,
        "repetidos": repetidos,
        "mudaram": len(mudaram),
    }


# --------------------------------------------------------------------------- planilha

_INVALIDO_XML = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f]")


def _coluna_letra(n):
    s = ""
    n += 1
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


def xlsx(cabecalho, linhas):
    """Bytes de um .xlsx simples (uma aba, tudo texto). Sem openpyxl."""
    def celula(ref, valor):
        v = escape(_INVALIDO_XML.sub("", str(valor if valor is not None else "")))
        return f'<c r="{ref}" t="inlineStr"><is><t xml:space="preserve">{v}</t></is></c>'

    partes = []
    for i, linha in enumerate([cabecalho] + list(linhas), start=1):
        cels = "".join(celula(f"{_coluna_letra(j)}{i}", v) for j, v in enumerate(linha))
        partes.append(f'<row r="{i}">{cels}</row>')
    folha = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
             '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
             '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
             f'<sheetData>{"".join(partes)}</sheetData></worksheet>')
    arquivos = {
        "[Content_Types].xml": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            '</Types>'),
        "_rels/.rels": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            '</Relationships>'),
        "xl/workbook.xml": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<sheets><sheet name="OnHold" sheetId="1" r:id="rId1"/></sheets></workbook>'),
        "xl/_rels/workbook.xml.rels": (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            '</Relationships>'),
        "xl/worksheets/sheet1.xml": folha,
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for nome, conteudo in arquivos.items():
            z.writestr(nome, conteudo)
    return buf.getvalue()


# --------------------------------------------------------------------------- sistema

def _pedir(url, corpo=None, token=None, timeout=60):
    dados = json.dumps(corpo, ensure_ascii=False).encode("utf-8") if corpo is not None else None
    req = urllib.request.Request(url, data=dados, method="POST" if dados is not None else "GET")
    req.add_header("Content-Type", "application/json")
    req.add_header("User-Agent", "xm-onhold")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode("utf-8") or "{}")
        except ValueError:
            return e.code, {}
    except (urllib.error.URLError, socket.timeout, OSError) as e:
        raise ErroDoServidor(f"nao alcancei o sistema: {getattr(e, 'reason', e)}")


def ler_config():
    """O login do vigia, se este computador tem; senao o do OnHold."""
    for caminho in (CONFIG_VIGIA, CONFIG_ONHOLD):
        try:
            with open(caminho, encoding="utf-8") as f:
                cfg = json.load(f)
            if cfg.get("usuario") and cfg.get("senha"):
                return cfg, caminho
        except (OSError, ValueError):
            continue
    return None, None


def guardar_config(cfg):
    os.makedirs(os.path.dirname(CONFIG_ONHOLD), exist_ok=True)
    with open(CONFIG_ONHOLD, "w", encoding="utf-8") as f:
        json.dump({"usuario": cfg["usuario"], "senha": cfg["senha"], "backend": cfg.get("backend") or BACKEND_PADRAO}, f)


def entrar(cfg):
    base = (cfg.get("backend") or BACKEND_PADRAO).rstrip("/")
    for tentativa in (1, 2):
        try:
            status, corpo = _pedir(f"{base}/login", {"username": cfg["usuario"], "password": cfg["senha"]}, timeout=TIMEOUT_LOGIN_S)
            break
        except ErroDoServidor:
            if tentativa == 2:
                raise
            time.sleep(5)
    if status >= 500:
        raise ErroDoServidor(f"o sistema respondeu {status} no login")
    if not corpo.get("success"):
        if corpo.get("inativo"):
            raise ErroDeConta("essa conta esta inativa no sistema")
        raise ErroDeConta("usuario ou senha nao confere")
    if corpo.get("require_password_change"):
        raise ErroDeConta("a senha dessa conta e temporaria: entre no site e troque")
    if not corpo.get("token"):
        raise ErroDoServidor("o login passou mas nao veio token")
    return corpo["token"]


def enviar(cfg, token, corpo):
    """POST /onhold/relatorio; relogar uma vez se o token venceu. Devolve o JSON da resposta."""
    base = (cfg.get("backend") or BACKEND_PADRAO).rstrip("/")
    for tentativa in (1, 2):
        status, resp = _pedir(f"{base}/onhold/relatorio", corpo, token=token, timeout=TIMEOUT_ENVIO_S)
        if status in (401, 403) and tentativa == 1 and not resp.get("codigo"):
            token = entrar(cfg)
            continue
        if status >= 400:
            raise ErroDoServidor(resp.get("error") or f"o sistema respondeu {status}")
        return resp
    raise ErroDoServidor("o sistema recusou a conta")


def pedir_login():
    print("\nPrimeira vez neste computador: entre com a sua conta do sistema XMTT.")
    usuario = input("  Usuario: ").strip()
    senha = getpass.getpass("  Senha (nao aparece ao digitar): ")
    return {"usuario": usuario, "senha": senha, "backend": BACKEND_PADRAO}


# --------------------------------------------------------------------------- janela

def esperar_e_fechar(segundos, pedir_enter):
    """Nunca segura a janela para sempre: ENTER fecha antes, o prazo fecha de qualquer jeito."""
    if pedir_enter:
        print(f"\nAperte ENTER para fechar (fecha sozinha em {segundos // 60} minutos).")
    else:
        print(f"\nEsta janela fecha sozinha em {segundos} segundos.")
    try:
        import msvcrt  # so no Windows
    except ImportError:
        time.sleep(segundos if not pedir_enter else 0)
        return
    fim = time.time() + segundos
    while time.time() < fim:
        if msvcrt.kbhit() and msvcrt.getwch() in ("\r", "\n"):
            return
        time.sleep(0.1)


# --------------------------------------------------------------------------- principal

def pasta_padrao():
    return os.path.join(os.path.expanduser("~"), "Downloads")


def area_de_trabalho():
    for p in (os.path.join(os.environ.get("USERPROFILE", os.path.expanduser("~")), "Desktop"),
              os.path.join(os.path.expanduser("~"), "Desktop")):
        if os.path.isdir(p):
            return p
    return os.path.expanduser("~")


def rodar(pasta, saida_dir, mandar=True, ler_cfg=ler_config, perguntar=pedir_login):
    """Faz tudo. Devolve 0 (ok) ou 1 (erro). Separado do main pra testar."""
    print("=" * 60)
    print("  XM - OnHold")
    print("=" * 60)
    print(f"  Pasta: {pasta}\n")

    r = processar(pasta)
    for a in r["arquivos"]:
        marca = "  <- 10.000 linhas" if a["no_limite"] else ""
        print(f"  {a['data']}  {a['nome'][:50]:50s} {a['onhold']:>5} OnHold de {a['linhas']}{marca}")
    if r["ignorados"]:
        print(f"  ({len(r['ignorados'])} arquivo(s) da pasta nao sao export de pedidos do SPX: ignorados)")
    if not r["arquivos"]:
        print("\nNenhum export de pedidos do SPX (com a coluna Status) nesta pasta.")
        return 1

    print(f"\n  Pedidos em OnHold: {len(r['linhas'])}")
    if r["repetidos"]:
        print(f"  Repetidos tirados (o mesmo pedido em mais de um arquivo): {r['repetidos']}")
    if r["mudaram"]:
        print(f"  Ficaram de fora {r['mudaram']} pedido(s) em OnHold num arquivo mais velho que ja mudaram de status no mais novo")
    for a in r["avisos"]:
        print(f"\n  ATENCAO: {a}")

    if not r["linhas"]:
        print("\nNenhum pedido em OnHold: nada para mandar.")
        return 0

    nome = f"onhold_{datetime.datetime.now():%d-%m-%Y_%H-%M}.xlsx"
    conteudo = xlsx(r["cabecalho"], r["linhas"])
    destino = os.path.join(saida_dir, nome)
    try:
        with open(destino, "wb") as f:
            f.write(conteudo)
        print(f"\n  Planilha salva: {destino}")
    except OSError as e:
        print(f"\n  Nao consegui salvar a planilha em {saida_dir}: {e}")

    if not mandar:
        return 0

    cfg, origem = ler_cfg()
    novo = cfg is None
    if novo:
        cfg = perguntar()
    print("\n  Mandando pelo sistema...")
    try:
        token = entrar(cfg)
        if novo:
            guardar_config(cfg)
        resp = enviar(cfg, token, {
            "arquivo": nome,
            "total": len(r["linhas"]),
            "repetidos": r["repetidos"],
            "mudaram": r["mudaram"],
            "avisos": r["avisos"],
            "arquivos": [{"nome": a["nome"], "linhas": a["linhas"], "onhold": a["onhold"], "data": a["data"]} for a in r["arquivos"]],
            "computador": socket.gethostname(),
            "xlsx_base64": base64.b64encode(conteudo).decode("ascii"),
        })
    except ErroDeConta as e:
        print(f"\n  A conta nao entrou: {e}.")
        if origem == CONFIG_ONHOLD:
            print(f"  Para entrar com outra conta, apague {CONFIG_ONHOLD} e abra de novo.")
        return 1
    except ErroDoServidor as e:
        print(f"\n  Nao mandei: {e}")
        return 1
    para = ", ".join(resp.get("destinos") or [])
    print(f"\n  E-mail enviado{f' para {para}' if para else ''}.")
    return 0


def main():
    p = argparse.ArgumentParser(description="XM - OnHold")
    p.add_argument("--pasta", default=pasta_padrao(), help="onde estao os exports (padrao: Downloads)")
    p.add_argument("--saida", default=area_de_trabalho(), help="onde salvar a planilha (padrao: Area de Trabalho)")
    p.add_argument("--sem-enviar", action="store_true", help="so gera a planilha")
    a = p.parse_args()
    try:
        codigo = rodar(a.pasta, a.saida, mandar=not a.sem_enviar)
    except KeyboardInterrupt:
        codigo = 1
    except Exception as e:  # noqa: BLE001 - a janela tem que dizer o que houve e fechar
        print(f"\nERRO: {e}")
        codigo = 1
    if codigo == 0:
        esperar_e_fechar(ESPERA_FIM_OK_S, pedir_enter=False)
    else:
        esperar_e_fechar(ESPERA_FIM_ERRO_S, pedir_enter=True)
    return codigo


if __name__ == "__main__":
    sys.exit(main())
