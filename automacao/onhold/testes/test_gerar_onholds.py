"""Testes do XM - OnHold (gerar_onholds.py).

O que se protege aqui:
  - a coluna Status e achada pelo NOME (no export de hoje a coluna W e "COD Amount", e o
    programa antigo nao achava OnHold nenhum por causa disso);
  - pedido repetido em dois arquivos (ou no .zip e no CSV tirado dele) sai uma vez so, a linha
    do arquivo mais novo;
  - arquivo com 10.000 linhas sem uma parte seguinte gera aviso (limite do export do SPX);
    a parte de 10.000 que tem continuacao no mesmo .zip nao;
  - o que nao e export de pedidos (sem Status) e ignorado sem quebrar;
  - o .xlsx abre;
  - o envio vai pro sistema com o login, reloga uma vez se o token venceu, e nunca leva senha
    nem endereco de e-mail dentro do programa.

Dados de TESTE, inventados.

    python -m unittest discover -s automacao/onhold/testes -t automacao/onhold
"""

import base64
import io
import json
import os
import sys
import tempfile
import threading
import time
import unittest
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(AQUI))
import gerar_onholds as g  # noqa: E402

# Cabecalho REAL do export_forward_order (conferido em 23/12/2026): Status na coluna U.
CABECALHO = ["Order ID", "SLS Tracking Number", "Shopee Order SN", "Longitude", "Latitude", "Sort Code Name",
             "Zipcode Name", "Buyer Address", "Location Type", "Postal Code", "Driver ID", "Driver Name",
             "Driver Phone", "Received Time", "Current Station Received Time", "Delivering Time",
             "Delivered Time", "OnHold Time", "OnHoldReason", "Reschedule Date", "Status", "Reject remark",
             "COD Amount", "Manifest Number"]


def linha(pedido, status, motorista="Entregador Teste"):
    l = [""] * len(CABECALHO)
    l[0] = pedido
    l[1] = "BR" + pedido
    l[11] = motorista
    l[20] = status
    l[22] = "0"
    return l


def csv_texto(linhas, cab=CABECALHO, sep=","):
    buf = io.StringIO()
    import csv
    w = csv.writer(buf, delimiter=sep, lineterminator="\n")
    w.writerow(cab)
    w.writerows(linhas)
    return "\ufeff" + buf.getvalue()


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.pasta = self.tmp.name
        self._t = time.time() - 1000

    def tearDown(self):
        self.tmp.cleanup()

    def gravar(self, nome, texto_ou_bytes):
        caminho = os.path.join(self.pasta, nome)
        modo = "wb" if isinstance(texto_ou_bytes, bytes) else "w"
        with open(caminho, modo, **({} if modo == "wb" else {"encoding": "utf-8", "newline": ""})) as f:
            f.write(texto_ou_bytes)
        # cada arquivo gravado depois e "mais novo"
        self._t += 10
        os.utime(caminho, (self._t, self._t))
        return caminho


class Leitura(Base):
    def test_acha_status_pelo_nome_e_nao_pela_letra(self):
        self.gravar("export_forward_order_a.csv", csv_texto([linha("P1", "OnHold"), linha("P2", "Delivered"), linha("P3", "OnHold")]))
        r = g.processar(self.pasta)
        self.assertEqual([l[1] for l in r["linhas"]], ["P1", "P3"])
        self.assertEqual(r["cabecalho"][0], "_arquivo")
        self.assertEqual(r["cabecalho"][1:], CABECALHO)
        self.assertEqual(r["arquivos"][0]["onhold"], 2)

    def test_status_com_outra_caixa_ou_espaco(self):
        self.gravar("e.csv", csv_texto([linha("P1", " onhold "), linha("P2", "On Hold"), linha("P3", "OnHolding")]))
        self.assertEqual([l[1] for l in g.processar(self.pasta)["linhas"]], ["P1", "P2"])

    def test_csv_com_ponto_e_virgula(self):
        self.gravar("e.csv", csv_texto([linha("P1", "OnHold")], sep=";"))
        self.assertEqual(len(g.processar(self.pasta)["linhas"]), 1)

    def test_ignora_o_que_nao_e_export_do_spx(self):
        self.gravar("recebedores.csv", "\ufeffnome;documento;telefone\nPessoa Teste;000;000\n")
        self.gravar("export.csv", csv_texto([linha("P1", "OnHold")]))
        r = g.processar(self.pasta)
        self.assertEqual(len(r["linhas"]), 1)
        self.assertTrue(any("recebedores.csv" in i for i in r["ignorados"]))

    def test_pedido_repetido_fica_uma_vez_com_a_linha_do_arquivo_mais_novo(self):
        self.gravar("velho.csv", csv_texto([linha("P1", "OnHold", "Motorista Velho"), linha("P2", "OnHold")]))
        self.gravar("novo.csv", csv_texto([linha("P1", "OnHold", "Motorista Novo")]))
        r = g.processar(self.pasta)
        self.assertEqual(sorted(l[1] for l in r["linhas"]), ["P1", "P2"])
        p1 = next(l for l in r["linhas"] if l[1] == "P1")
        self.assertEqual(p1[0], "novo.csv")
        self.assertEqual(p1[1 + 11], "Motorista Novo")
        self.assertEqual(r["repetidos"], 1)

    def test_le_os_csv_de_dentro_do_zip_e_nao_duplica_com_o_csv_extraido(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("export_x.csv", csv_texto([linha("P1", "OnHold"), linha("P2", "OnHold")]))
            z.writestr("export_x_1.csv", csv_texto([linha("P3", "OnHold")]))
        self.gravar("export_x.zip", buf.getvalue())
        self.gravar("export_x.csv", csv_texto([linha("P1", "OnHold"), linha("P2", "OnHold")]))
        r = g.processar(self.pasta)
        self.assertEqual(sorted(l[1] for l in r["linhas"]), ["P1", "P2", "P3"])
        self.assertEqual(r["repetidos"], 2)
        self.assertTrue(any(a["nome"] == "export_x.zip > export_x_1.csv" for a in r["arquivos"]))

    def test_relatorio_com_status_mas_sem_pedido_e_ignorado(self):
        # CT-e, AT e outros relatorios da pasta Downloads tambem tem "Status"
        self.gravar("ct-e-relatorio.csv", csv_texto([["35000", "OnHold"]], cab=["Chave", "Status"]))
        self.gravar("export.csv", csv_texto([linha("P1", "OnHold")]))
        r = g.processar(self.pasta)
        self.assertEqual([a["nome"] for a in r["arquivos"]], ["export.csv"])
        self.assertTrue(any("ct-e-relatorio.csv" in i for i in r["ignorados"]))

    def test_vale_o_status_do_arquivo_mais_novo(self):
        self.gravar("velho.csv", csv_texto([linha("P1", "OnHold"), linha("P2", "OnHold")]))
        self.gravar("novo.csv", csv_texto([linha("P1", "Delivered")]))
        r = g.processar(self.pasta)
        self.assertEqual([l[1] for l in r["linhas"]], ["P2"])
        self.assertEqual(r["mudaram"], 1)
        self.assertEqual(r["repetidos"], 0)

    def test_colunas_em_outra_ordem_entram_na_coluna_certa(self):
        self.gravar("velho.csv", csv_texto([["BRX1", "OnHold", "X1"]], cab=["SLS Tracking Number", "Status", "Order ID"]))
        self.gravar("novo.csv", csv_texto([linha("P1", "OnHold")]))
        r = g.processar(self.pasta)
        x1 = next(l for l in r["linhas"] if l[1] == "X1")
        self.assertEqual(x1[1 + 20], "OnHold")
        self.assertEqual(x1[1 + 11], "")


class Limite(Base):
    def dez_mil(self, prefixo, status="Delivered"):
        return [linha(f"{prefixo}{i}", status) for i in range(g.LIMITE_SPX)]

    def test_csv_solto_com_10000_linhas_avisa(self):
        self.gravar("export_forward_order_x.csv", csv_texto(self.dez_mil("A")))
        r = g.processar(self.pasta)
        self.assertEqual(len(r["avisos"]), 1)
        self.assertIn("10.000 linhas", r["avisos"][0])
        self.assertIn("limite do export do SPX", r["avisos"][0])
        self.assertTrue(r["arquivos"][0]["no_limite"])

    def test_parte_de_10000_com_continuacao_no_zip_nao_avisa(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("export_y.csv", csv_texto(self.dez_mil("A")))
            z.writestr("export_y_1.csv", csv_texto(self.dez_mil("B")))
            z.writestr("export_y_2.csv", csv_texto([linha("C1", "OnHold")]))
        self.gravar("export_y.zip", buf.getvalue())
        self.assertEqual(g.processar(self.pasta)["avisos"], [])

    def test_ultima_parte_do_zip_com_10000_avisa(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("export_z.csv", csv_texto(self.dez_mil("A")))
            z.writestr("export_z_1.csv", csv_texto(self.dez_mil("B")))
        self.gravar("export_z.zip", buf.getvalue())
        avisos = g.processar(self.pasta)["avisos"]
        self.assertEqual(len(avisos), 1)
        self.assertIn("export_z_1.csv", avisos[0])

    def test_mais_de_10000_nao_e_o_limite_do_spx(self):
        self.gravar("e.csv", csv_texto(self.dez_mil("A") + [linha("Z1", "OnHold")]))
        self.assertEqual(g.processar(self.pasta)["avisos"], [])

    def test_menos_de_10000_nao_avisa(self):
        self.gravar("e.csv", csv_texto([linha("P1", "OnHold")] * 3))
        self.assertEqual(g.processar(self.pasta)["avisos"], [])


class Planilha(unittest.TestCase):
    def test_xlsx_abre_com_texto_especial(self):
        dados = g.xlsx(["_arquivo", "Order ID", "Buyer Address"], [["a.csv", "P1", "Rua Ficticia, 1 & <2> \"3\""], ["a.csv", "P2", "São Teste\x01"]])
        with zipfile.ZipFile(io.BytesIO(dados)) as z:
            folha = z.read("xl/worksheets/sheet1.xml").decode("utf-8")
            self.assertIn("&amp; &lt;2&gt;", folha)
            self.assertIn("São Teste", folha)
            self.assertNotIn("\x01", folha)
        try:
            import openpyxl
        except ImportError:
            return
        wb = openpyxl.load_workbook(io.BytesIO(dados))
        ws = wb.active
        self.assertEqual(ws["B2"].value, "P1")
        self.assertEqual(ws["C3"].value, "São Teste")

    def test_letra_da_coluna(self):
        self.assertEqual([g._coluna_letra(n) for n in (0, 25, 26, 27, 51, 52, 701, 702)], ["A", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"])


class SistemaFalso(BaseHTTPRequestHandler):
    recebidos = []
    tokens_validos = {"tok-2"}
    proximo_token = ["tok-1", "tok-2"]
    resposta_relatorio = (200, {"ok": True, "destinos": ["destino@exemplo.com.br"]})

    def log_message(self, *a):
        pass

    def _json(self, codigo, corpo):
        dados = json.dumps(corpo).encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def do_POST(self):
        corpo = json.loads(self.rfile.read(int(self.headers["Content-Length"])).decode("utf-8"))
        SistemaFalso.recebidos.append((self.path, self.headers.get("Authorization"), corpo))
        if self.path == "/login":
            if corpo == {"username": "conta.teste", "password": "senha-teste"}:
                return self._json(200, {"success": True, "token": SistemaFalso.proximo_token.pop(0)})
            return self._json(200, {"success": False})
        if self.path == "/onhold/relatorio":
            tok = (self.headers.get("Authorization") or "").replace("Bearer ", "")
            if tok not in SistemaFalso.tokens_validos:
                return self._json(403, {"error": "Token inválido"})
            return self._json(*SistemaFalso.resposta_relatorio)
        self._json(404, {})


class Envio(Base):
    def setUp(self):
        super().setUp()
        SistemaFalso.recebidos = []
        SistemaFalso.proximo_token = ["tok-1", "tok-2"]
        SistemaFalso.resposta_relatorio = (200, {"ok": True, "destinos": ["destino@exemplo.com.br"]})
        self.srv = HTTPServer(("127.0.0.1", 0), SistemaFalso)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.cfg = {"usuario": "conta.teste", "senha": "senha-teste", "backend": f"http://127.0.0.1:{self.srv.server_port}"}
        self.saida = tempfile.mkdtemp(dir=self.pasta)
        self._config_onhold = g.CONFIG_ONHOLD
        g.CONFIG_ONHOLD = os.path.join(self.pasta, "cfg", "config.json")

    def tearDown(self):
        g.CONFIG_ONHOLD = self._config_onhold
        self.srv.shutdown()
        self.srv.server_close()
        super().tearDown()

    def test_manda_a_planilha_e_reloga_uma_vez_quando_o_token_venceu(self):
        self.gravar("export.csv", csv_texto([linha("P1", "OnHold"), linha("P1", "OnHold"), linha("P2", "Delivered")]))
        codigo = g.rodar(self.pasta, self.saida, ler_cfg=lambda: (self.cfg, "vigia"), perguntar=lambda: self.fail("nao devia perguntar"))
        self.assertEqual(codigo, 0)
        caminhos = [r[0] for r in SistemaFalso.recebidos]
        self.assertEqual(caminhos, ["/login", "/onhold/relatorio", "/login", "/onhold/relatorio"])
        corpo = SistemaFalso.recebidos[-1][2]
        self.assertEqual(SistemaFalso.recebidos[-1][1], "Bearer tok-2")
        self.assertEqual(corpo["total"], 1)
        self.assertEqual(corpo["repetidos"], 1)
        self.assertTrue(corpo["arquivo"].startswith("onhold_") and corpo["arquivo"].endswith(".xlsx"))
        xl = base64.b64decode(corpo["xlsx_base64"])
        self.assertEqual(xl[:2], b"PK")
        self.assertNotIn("destino", json.dumps({k: v for k, v in corpo.items() if k != "xlsx_base64"}))
        self.assertEqual(len(os.listdir(self.saida)), 1, "a planilha fica salva na Area de Trabalho")

    def test_primeira_vez_pergunta_o_login_e_guarda_so_se_entrou(self):
        self.gravar("export.csv", csv_texto([linha("P1", "OnHold")]))
        SistemaFalso.proximo_token = ["tok-2"]
        codigo = g.rodar(self.pasta, self.saida, ler_cfg=lambda: (None, None), perguntar=lambda: dict(self.cfg))
        self.assertEqual(codigo, 0)
        with open(g.CONFIG_ONHOLD, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["usuario"], "conta.teste")

    def test_senha_errada_nao_guarda_e_devolve_erro(self):
        self.gravar("export.csv", csv_texto([linha("P1", "OnHold")]))
        ruim = dict(self.cfg, senha="errada")
        codigo = g.rodar(self.pasta, self.saida, ler_cfg=lambda: (None, None), perguntar=lambda: ruim)
        self.assertEqual(codigo, 1)
        self.assertFalse(os.path.exists(g.CONFIG_ONHOLD))

    def test_sem_destino_configurado_mostra_o_erro_do_sistema(self):
        self.gravar("export.csv", csv_texto([linha("P1", "OnHold")]))
        SistemaFalso.proximo_token = ["tok-2"]
        SistemaFalso.resposta_relatorio = (400, {"error": "Nenhum e-mail de destino configurado.", "codigo": "SEM_DESTINO"})
        self.assertEqual(g.rodar(self.pasta, self.saida, ler_cfg=lambda: (self.cfg, "vigia")), 1)

    def test_sem_onhold_nao_manda_nada(self):
        self.gravar("export.csv", csv_texto([linha("P1", "Delivered")]))
        self.assertEqual(g.rodar(self.pasta, self.saida, ler_cfg=lambda: (self.cfg, "vigia")), 0)
        self.assertEqual(SistemaFalso.recebidos, [])

    def test_sistema_fora_do_ar_nao_trava(self):
        self.gravar("export.csv", csv_texto([linha("P1", "OnHold")]))
        porta_morta = dict(self.cfg, backend="http://127.0.0.1:9")
        inicio = time.time()
        self.assertEqual(g.rodar(self.pasta, self.saida, ler_cfg=lambda: (porta_morta, "vigia")), 1)
        self.assertLess(time.time() - inicio, 30)


class SemSegredo(unittest.TestCase):
    def test_programa_nao_tem_senha_nem_email(self):
        with open(os.path.join(os.path.dirname(AQUI), "gerar_onholds.py"), encoding="utf-8") as f:
            texto = f.read()
        self.assertNotRegex(texto, r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}")
        self.assertNotIn("smtplib", texto)
        self.assertNotRegex(texto.lower(), r"senha_app|b64decode\(")


class Janela(unittest.TestCase):
    def test_nunca_espera_para_sempre(self):
        inicio = time.time()
        g.esperar_e_fechar(1, pedir_enter=True)
        self.assertLess(time.time() - inicio, 5)


if __name__ == "__main__":
    unittest.main()
