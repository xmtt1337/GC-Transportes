// XM - Export com CEP: contas (regras.js) e o pedido ao SPX (spx.js). Códigos e CEPs de TESTE;
// só os nomes de coluna imitam os arquivos reais da Shopee.
const test = require('node:test');
const assert = require('node:assert');
const R = require('../extensao/regras.js');
const S = require('../extensao/spx.js');

const ROMANEIO = '﻿ATs,ROTA,SEQ,PARADA,NÚMERO DO PEDIDO,ENDEREÇO COMPLETO,BAIRRO,CIDADE,CEP,TOTAL DE PEDIDOS\n'
  + 'AT0000000001,,,,,,,,,2\n'
  + 'AT0000000001,,1,1,BR0000000000001A,"Rua Teste, 10",Centro,Cidade Teste,89000-001,2\n'
  + 'AT0000000001,,2,2,BR0000000000002,Rua Teste 20,Centro,Cidade Teste,89000-002,2\n';
const PEDIDOS = '﻿Order ID,SLS Tracking Number,Driver Name,Delivered Time,Status\n'
  + 'BR0000000000001A,BR0000000000001A,Motorista Teste,01-12-2026 08:45,Delivered\n'
  + 'BR0000000000002,BR0000000000002,"Teste, Motorista",01-12-2026 09:10,Delivered\n'
  + 'BR0000000000003,BR0000000000003,Motorista Teste,01-12-2026 10:00,Delivered\n';

test('cepUnico: um CEP só; lista de CEPs da AT não vale', () => {
  assert.strictEqual(R.cepUnico('89000-001'), '89000001');
  assert.strictEqual(R.cepUnico('1234567'), '01234567');
  assert.strictEqual(R.cepUnico('89000001, 89000002'), '');
  assert.strictEqual(R.cepUnico(''), '');
  assert.strictEqual(R.cepComTraco('89000001'), '89000-001');
});

test('lerCsv + escreverCsv: o arquivo volta igual (BOM, aspas, fim de linha)', () => {
  const r = R.lerCsv(PEDIDOS);
  assert.deepStrictEqual([r.sep, r.eol, r.bom, r.linhas.length], [',', '\n', true, 4]);
  assert.strictEqual(r.linhas[2][2], 'Teste, Motorista');
  assert.strictEqual(R.escreverCsv(r.linhas, r.sep, r.eol, r.bom), PEDIDOS);
});

test('classificar: Romaneio, Exportar AT e Forward Order', () => {
  assert.deepStrictEqual(R.classificar(R.lerCsv(ROMANEIO).linhas), { tipo: 'romaneio', cab: 0, col: 4, colCep: 8 });
  assert.strictEqual(R.classificar([['Task ID', 'SPX tracking num', 'Zipcode'], ['AT1', 'BR0000000000001', '89000001']]).tipo, 'at');
  assert.deepStrictEqual(R.classificar(R.lerCsv(PEDIDOS).linhas), { tipo: 'pedidos', cab: 0, col: 0 });
  assert.strictEqual(R.classificar([['a'], ['1']]), null);
});

test('completar: Forward Order ganha Zipcode Name e Postal Code no fim; o resto fica igual', () => {
  const ped = R.lerCsv(PEDIDOS);
  const rom = R.lerCsv(ROMANEIO);
  const mapa = R.cepsDe(rom.linhas, R.classificar(rom.linhas));
  const c = R.completar(ped.linhas, { cab: 0, col: 0 }, mapa);
  assert.strictEqual(c.pedidos, 3);
  assert.deepStrictEqual(c.sem, ['BR0000000000003']);
  assert.strictEqual(R.escreverCsv(c.grid, ped.sep, ped.eol, true),
    '﻿Order ID,SLS Tracking Number,Driver Name,Delivered Time,Status,Zipcode Name,Postal Code\n'
    + 'BR0000000000001A,BR0000000000001A,Motorista Teste,01-12-2026 08:45,Delivered,89000001,89000-001\n'
    + 'BR0000000000002,BR0000000000002,"Teste, Motorista",01-12-2026 09:10,Delivered,89000002,89000-002\n'
    + 'BR0000000000003,BR0000000000003,Motorista Teste,01-12-2026 10:00,Delivered,,\n');
});

test('completar: arquivo que já tem as colunas só preenche o vazio', () => {
  const g = [['Order ID', 'Zipcode Name', 'Postal Code'], ['BR0000000000001', '', ''], ['BR0000000000002', '89000222', '89000-222']];
  const c = R.completar(g, { cab: 0, col: 0 }, new Map([['BR0000000000001', '89000001'], ['BR0000000000002', '89000002']]));
  assert.deepStrictEqual(c.grid, [['Order ID', 'Zipcode Name', 'Postal Code'], ['BR0000000000001', '89000001', '89000-001'], ['BR0000000000002', '89000222', '89000-222']]);
  assert.deepStrictEqual(c.sem, []);
});

test('faixaEntrega: igual ao filtro do SPX (01/12 → 1796094000,1796180400)', () => {
  const f = R.faixaEntrega('2026-12-01', '2026-12-01');
  assert.strictEqual(`${f.ini},${f.fim}`, '1796094000,1796180400');
  assert.strictEqual(f.iniTexto, '2026-12-01 00:00:00');
  assert.strictEqual(f.fimTexto, '2026-12-02 00:00:00');
  const q = R.faixaEntrega('2026-11-16', '2026-11-30');
  assert.strictEqual((q.fim - q.ini) / 86400, 15);
});

test('faixaAts: começa dias antes da 1ª entrega e vai até o fim do último dia', () => {
  const a = R.faixaAts('2026-12-01', '2026-12-01', 3);
  assert.strictEqual(a.ini, R.meiaNoite('2026-11-28'));
  assert.strictEqual(a.fim, R.meiaNoite('2026-12-02') - 1);
});

test('conferirDatas e nomeArquivo', () => {
  assert.strictEqual(R.conferirDatas('2026-12-01', '2026-12-01'), '');
  assert.match(R.conferirDatas('', '2026-12-01'), /Escolha/);
  assert.match(R.conferirDatas('2026-12-02', '2026-12-01'), /antes/);
  assert.match(R.conferirDatas('2026-10-01', '2026-12-01'), /No máximo/);
  assert.strictEqual(R.nomeArquivo('2026-12-01', '2026-12-01'), 'export_forward_order_com_CEP_01-12-2026.csv');
  assert.strictEqual(R.nomeArquivo('2026-11-16', '2026-11-30'), 'export_forward_order_com_CEP_16-11_a_30-11-2026.csv');
});

test('spx: corpo do export do Rastreio de pedidos igual ao da tela (sem cabeçalho anti-robô)', () => {
  const c = S.corpoForward(R.faixaEntrega('2026-12-01', '2026-12-01'));
  assert.strictEqual(c.delivered_time, '1796094000,1796180400');
  assert.strictEqual(c.bulky_type, '1,0,2');
  assert.match(c.format_condition, /^Status Log= 3PL_Assigned,.*; Bulky Type= Bulky,N\/A,Non-Bulky; Delivered Time= 2026-12-01 00:00:00,2026-12-02 00:00:00; Driver= All$/);
  assert.strictEqual(c.tracking_status.split(',').length, 230); // os 230 status que a tela manda
  assert.deepStrictEqual(S.HEADERS_DO_SITE, ['x-csrftoken', 'device-id', 'app', 'version']);
});

test('spx: espera a tarefa ficar pronta e pega o link; falha do SPX para', async () => {
  const chamadas = [];
  let vez = 0;
  const chamar = async (m, rota) => {
    chamadas.push(`${m} ${rota.split('?')[0]}`);
    if (rota.includes('list_for_portal')) return { task_list: [{ task_id: 7, export_status: ++vez >= 2 ? 2 : 1 }] };
    if (rota.includes('get_signed_download_url')) return { download_url: 'https://x.susercontent.com/a.csv' };
    if (rota.includes('forward/export')) return { task_id: 7 };
    return null;
  };
  const url = await S.exportarPedidos(chamar, R.faixaEntrega('2026-12-01', '2026-12-01'), () => {}, async () => {}, () => 0);
  assert.strictEqual(url, 'https://x.susercontent.com/a.csv');
  assert.strictEqual(chamadas[0], 'POST /api/admin/tracking/am_hub/forward/export');

  const falha = async (m, rota) => (rota.includes('list_for_portal') ? { task_list: [{ task_id: 7, failed_reason: 'erro de teste' }] } : { task_id: 7 });
  await assert.rejects(S.exportarPedidos(falha, R.faixaEntrega('2026-12-01', '2026-12-01'), () => {}, async () => {}, () => 0), /erro de teste/);
});

test('spx: Romaneio pelo mesmo GET da tela (ctime das ATs, is_export_romenio=1)', () => {
  const a = R.faixaAts('2026-12-01', '2026-12-02', 0);
  assert.strictEqual(S.urlRomaneio(a.ini, a.fim),
    '/spx_delivery/admin/assignment/assignment_task/export?ctime=1796094000,1796266799&assignment_task_id_list_str=&search_type=0'
    + '&pageno=1&count=20&is_export_romenio=1&unexpected_assignment_task_id_list_str=');
});

test('spx: período grande vira Romaneios de até 7 dias, sem buraco nem sobra', () => {
  const a = R.faixaAts('2026-11-16', '2026-11-30', 3); // 18 dias
  const p = S.pedacos(a);
  assert.strictEqual(p.length, 3);
  assert.strictEqual(p[0].ini, a.ini);
  assert.strictEqual(p[p.length - 1].fim, a.fim);
  for (let i = 1; i < p.length; i++) assert.strictEqual(p[i].ini, p[i - 1].fim + 1);
  assert.strictEqual(S.pedacos(R.faixaAts('2026-12-01', '2026-12-01', 3)).length, 1);
});

test('spx: Romaneio pede, espera e devolve os links; origem do link cai para a da tarefa', async () => {
  const chamadas = [];
  const chamar = async (m, rota) => {
    chamadas.push(rota.split('?')[0] + (rota.includes('source=') ? `?${rota.split('?')[1].split('&')[0]}` : ''));
    if (rota.includes('assignment_task/export')) return { task_id: 9 };
    if (rota.includes('list_for_portal')) return { task_list: [{ task_id: 9, export_status: 2, source: 'spx_delivery' }] };
    if (rota.includes('source=fms')) throw new Error('A Shopee recusou (retcode 1): origem errada');
    if (rota.includes('get_signed_download_url')) return { download_url: 'https://x.susercontent.com/r.csv' };
    return null;
  };
  const links = await S.exportarRomaneio(chamar, R.faixaAts('2026-12-01', '2026-12-01', 3), () => {}, async () => {}, () => 0);
  assert.deepStrictEqual(links, ['https://x.susercontent.com/r.csv']);
  assert.ok(chamadas.includes('/spxdata/api/export_platform/export_task/get_signed_download_url?source=spx_delivery'));
});

test('spx: idDaTarefa aceita os formatos possíveis da resposta', () => {
  assert.strictEqual(S.idDaTarefa({ task_id: 5 }), 5);
  assert.strictEqual(S.idDaTarefa({ taskId: 6 }), 6);
  assert.strictEqual(S.idDaTarefa(7), 7);
  assert.strictEqual(S.idDaTarefa(null), null);
  assert.strictEqual(S.idDaTarefa({}), null);
});

test('vários Romaneios somam no mesmo mapa (o primeiro CEP do código fica)', () => {
  const m = new Map();
  R.cepsDe([['NÚMERO DO PEDIDO', 'CEP'], ['BR0000000000001', '89000-001']], { cab: 0, col: 0, colCep: 1 }, m);
  R.cepsDe([['NÚMERO DO PEDIDO', 'CEP'], ['BR0000000000001', '89999-999'], ['BR0000000000002', '89000-002']], { cab: 0, col: 0, colCep: 1 }, m);
  assert.deepStrictEqual(Object.fromEntries(m), { BR0000000000001: '89000001', BR0000000000002: '89000002' });
});

// Zip mínimo (como o do SPX: deflate, com "data descriptor"), montado aqui com dados de teste.
function zipDeTeste(arquivos) {
  const zlib = require('node:zlib');
  const locais = [];
  const centrais = [];
  let pos = 0;
  for (const [nome, texto] of arquivos) {
    const bruto = Buffer.from(texto, 'utf8');
    const dados = zlib.deflateRawSync(bruto);
    const n = Buffer.from(nome, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(n.length, 26); // tamanhos zerados no cabeçalho local (vêm no descriptor)
    const desc = Buffer.alloc(16);
    desc.writeUInt32LE(0x08074b50, 0); desc.writeUInt32LE(dados.length, 8); desc.writeUInt32LE(bruto.length, 12);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 8);
    central.writeUInt16LE(8, 10); central.writeUInt32LE(dados.length, 20); central.writeUInt32LE(bruto.length, 24);
    central.writeUInt16LE(n.length, 28); central.writeUInt32LE(pos, 42);
    locais.push(local, n, dados, desc);
    centrais.push(central, n);
    pos += 30 + n.length + dados.length + 16;
  }
  const dir = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(dir.length, 12); fim.writeUInt32LE(pos, 16);
  return new Uint8Array(Buffer.concat([...locais, dir, fim]));
}

test('textosDoArquivo: zip do Romaneio com dois CSVs (o 2º só com cabeçalho), na ordem do nome', async () => {
  const cab = 'ATs,NÚMERO DO PEDIDO,CEP\n';
  const zip = zipDeTeste([['romaneio_1.csv', `\uFEFF${cab}`], ['romaneio.csv', `\uFEFF${cab}AT1,BR0000000000001,89000-001\n`]]);
  const textos = await R.textosDoArquivo(zip);
  assert.strictEqual(textos.length, 2);
  assert.ok(textos[0].includes('BR0000000000001')); // romaneio.csv antes de romaneio_1.csv
  const m = new Map();
  for (const t of textos) { const r = R.lerCsv(t); R.cepsDe(r.linhas, R.classificar(r.linhas), m); }
  assert.deepStrictEqual(Object.fromEntries(m), { BR0000000000001: '89000001' });
});

test('textosDoArquivo: CSV solto vira um texto só (BOM mantido); Windows-1252 também lê', async () => {
  const t = await R.textosDoArquivo(new Uint8Array(Buffer.from(PEDIDOS, 'utf8')));
  assert.deepStrictEqual(t, [PEDIDOS]);
  assert.strictEqual(R.textoDe(new Uint8Array([0x4e, 0xda, 0x4d])), 'NÚM');
});

test('juntarCsvs: export dividido vira um só; cabeçalho diferente não mistura', () => {
  const a = '\uFEFFOrder ID,Status\nBR0000000000001,Delivered\n';
  const b = '\uFEFFOrder ID,Status\nBR0000000000002,Delivered\n\n';
  const j = R.juntarCsvs([a, b, '\uFEFFOrder ID,Status\n']);
  assert.deepStrictEqual(j.linhas, [['Order ID', 'Status'], ['BR0000000000001', 'Delivered'], ['BR0000000000002', 'Delivered']]);
  assert.strictEqual(j.bom, true);
  assert.throws(() => R.juntarCsvs([a, 'Outra,Coluna\n1,2\n']), /colunas diferentes/);
});
