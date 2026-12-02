// XM - Export com CEP, no mundo da página (spx.shopee.com.br).
//
// Pede ao SPX os dois exports que a operação faria à mão e devolve o link de cada um:
//   1. Rastreio de pedidos › Exportar, com "Data da entrega" = o intervalo → tarefa "Forward Order"
//      (POST /api/admin/tracking/am_hub/forward/export; payload igual ao da tela, visto na aba Rede
//      em 02/12/2026);
//   2. Atribuição de Entrega › Exportar Romaneio das ATs criadas no intervalo → "Br AT Romaneio V2".
// Os dois ficam prontos no "Última tarefa" (export_platform) e o link assinado sai de lá.
//
// x-sap-ri e x-sap-sec são a proteção anti-robô do SPX: não copiar nem gerar. O pedido sai pelo
// XMLHttpRequest da própria página, com os cabeçalhos que o site usa (csrf etc.), lidos quando ele
// chama a API. Nada disso sai da página. Se a Shopee recusar, para.

(() => {
  const CANAL = 'xmCep';
  const HEADERS_DO_SITE = ['x-csrftoken', 'device-id', 'app', 'version'];

  const ROTA_FORWARD = '/api/admin/tracking/am_hub/forward/export';
  const ROTA_TAREFAS = '/spxdata/api/export_platform/export_task/list_for_portal';
  const ROTA_LINK = '/spxdata/api/export_platform/export_task/get_signed_download_url';
  const EXPORT_PRONTO = 2;
  const ESPERA_MS = 3000;
  const MAX_ESPERAS = 200; // ~10 min (intervalo grande demora)

  // O que a tela manda quando nenhum status é escolhido (todos), como no export feito à mão.
  const TRACKING_STATUS = '79,81,91,77,76,78,99,96,80,100,75,92,89,503,93,95,94,97,98,90,890,892,891,895,889,894,893,572,3,51,0,111,113,112,12,4,2,558,597,606,588,599,560,608,589,598,559,607,590,575,85,84,87,86,83,82,879,46,45,48,47,926,916,44,43,41,39,40,552,37,42,131,129,591,600,222,924,418,417,419,420,840,839,837,838,413,881,412,411,416,415,914,408,414,410,409,401,404,405,593,554,402,407,406,602,400,935,571,795,791,798,794,796,792,799,797,793,800,50,49,137,719,718,716,715,880,232,231,234,233,930,920,749,211,210,943,941,944,942,1,934,11,581,5,867,580,114,884,927,917,594,603,585,925,886,915,596,605,586,885,931,921,887,929,919,595,604,587,631,946,940,938,888,933,923,343,103,101,102,104,18,882,35,34,36,15,928,918,221,127,33,9,7,13,32,592,553,30,601,8,630,130,128,145,146,141,142,143,144,224,945,331,330,333,332,939,937,310,301,300,140,312,150,149,655,654,883,932,922,802';
  const STATUS_LOG = '3PL_Assigned,3PL_Delivered,3PL_Delivering,3PL_HubOutbound,3PL_HubReceived,3PL_InTransit,3PL_LMHub_Inbound,3PL_Lost,3PL_Onhold,3PL_Others,3PL_PickupDone,3PL_Ready_For_Collection,3PL_Received,3PL_Return_Ready_For_Collection,3PL_Return_Started,3PL_Returned,3PL_Returning,3PL_SOC_Inbound,3PL_SOC_Outbound,3PL_Transporting,Airhub_AHPacked,Airhub_AHTransported,Airhub_AHTransporting,Airhub_LHPacked,Airhub_LHTransported,Airhub_Released,Airhub_retained,Cancel Intercept,Cancelled,Collected,Created,DOP_Created,DOP_InProgress,DOP_Received,Damaged,Delivered,Delivering,Disposal_FMHub_Pickup_Handover_Onhold,Disposal_FMhub_Pickup_Handedover_to_Station,Disposal_FMhub_Pickup_Transfer_Driver_Onhold,Disposal_FMhub_Pickup_Transfer_to_Driver,Disposal_Hub_Pickup_Handedover_to_Station,Disposal_Hub_Pickup_Handover_Onhold,Disposal_Hub_Pickup_Transfer_Driver_Onhold,Disposal_Hub_Pickup_Transfer_to_Driver,Disposal_SOC_Pickup_Handedover_to_Station,Disposal_SOC_Pickup_Handover_Onhold,Disposal_SOC_Pickup_Transfer_Driver_Onhold,Disposal_SOC_Pickup_Transfer_to_Driver,EHA Resolved,Exception_LHPacked,Exception_LHPacking,Exception_LHTransported,Exception_LHTransporting,Exception_Packed,Exception_Packing,FMHub_LHArrived,FMHub_LHPacked,FMHub_LHPacking,FMHub_LHTransported,FMHub_LHTransporting,FMHub_LHUnloaded,FMHub_LHUnloading,FMHub_Packed,FMHub_Packing,FMHub_PendingReceive,FMHub_Pickup_Done,FMHub_Pickup_Handedover,FMHub_Pickup_Handover_Onhold,FMHub_Pickup_Onhold,FMHub_Received,FMHub_pickup_pending_failed,FMHub_pickup_retry,FMhub_Pickup_Handedover_to_Station,FMhub_Pickup_Transfer_Driver_Onhold,Fraud_Order_Intercepted,HUB_LHUnloaded,Hub_Assigned,Hub_Assigning,Hub_BAT_Assigned,Hub_Delivery_transfer,Hub_Feeder_Onhold_Transferred,Hub_Feeder_Onhold_Transferring,Hub_Feeder_Transferred,Hub_Feeder_Transferring,Hub_Handover,Hub_LHArrived,Hub_LHPacked,Hub_LHPacking,Hub_LHTransported,Hub_LHTransporting,Hub_LHUnloading,Hub_Manifest_Received,Hub_OrderLevelHandover,Hub_Packed,Hub_Packing,Hub_PendingReceive,Hub_Pickup_Done,Hub_Pickup_Handedover,Hub_Pickup_Handedover_to_Station,Hub_Pickup_Handover_Onhold,Hub_Pickup_Onhold,Hub_Pickup_Pending_Failed,Hub_Pickup_Retry,Hub_Pickup_Transfer_Driver_Onhold,Hub_Received,Hub_Sorted,Intercepting,Interception_Pickup_Assigned,Interception_Pickup_Done,Interception_Pickup_Failed,Interception_Pickup_Handedover_to_Station,Interception_Pickup_Handover_Onhold,Interception_Pickup_Onhold,Interception_Pickup_Pending_Failed,Interception_Pickup_Retry,Interception_Pickup_Transfer_to_Driver,Interception_Transfer_Driver_Onhold,LMHub_Assigned,LMHub_Assigning,LMHub_Delivery_transfer,LMHub_Feeder_Onhold_Transferred,LMHub_Feeder_Onhold_Transferring,LMHub_Feeder_Transferred,LMHub_Feeder_Transferring,LMHub_LHArrived,LMHub_LHPacked,LMHub_LHPacking,LMHub_LHTransported,LMHub_LHTransporting,LMHub_LHUnloaded,LMHub_LHUnloading,LMHub_MH_Handedover,LMHub_Packed,LMHub_Packing,LMHub_Pickup_Assigned,LMHub_Pickup_Done,LMHub_Pickup_Failed,LMHub_Pickup_Onhold,LMHub_Received,LMHub_Sorted,Lost,Missing,OnHold,Parcel_Confiscated,Parcel_Sweeper_Scan,Reallocate,Return_FMHub_LHArrived,Return_FMHub_LHUnloaded,Return_FMHub_LHUnloading,Return_FMhub_Pickup_Handedover_to_Station,Return_FMhub_Pickup_Transfer_Driver_Onhold,Return_FMhub_Pickup_Transfer_to_Driver,Return_HUB_LHUnloaded,Return_Hub_LHArrived,Return_Hub_LHUnloading,Return_Hub_Pickup_Handedover_to_Station,Return_Hub_Pickup_Transfer_Driver_Onhold,Return_Hub_Pickup_Transfer_to_Driver,Return_LMHub_LHArrived,Return_LMHub_LHUnloaded,Return_LMHub_LHUnloading,Return_SOC_LHArrived,Return_SOC_LHUnloaded,Return_SOC_LHUnloading,Return_SOC_Pickup_Handedover_to_Station,Return_SOC_Pickup_Transfer_Driver_Onhold,Return_SOC_Pickup_Transfer_to_Driver,Return_SOC_Staging,Return_SP_LHArrived,Return_SP_LHUnloaded,Return_SP_LHUnloading,Return_WHS_LHArrived,Return_WHS_LHUnloaded,Return_WHS_LHUnloading,SOC_Collected,SOC_FLOnhold,SOC_FLTransporting1,SOC_FLTransporting2,SOC_FLTransporting3,SOC_Handover,SOC_LHArrived,SOC_LHPacked,SOC_LHPacking,SOC_LHTransported,SOC_LHTransporting,SOC_LHUnloaded,SOC_LHUnloading,SOC_Manifest_Received,SOC_OrderLevelHandover,SOC_Packed,SOC_Packing,SOC_PendingReceive,SOC_Pickup_Done,SOC_Pickup_Handedover,SOC_Pickup_Handedover_to_Station,SOC_Pickup_Handover_Onhold,SOC_Pickup_Onhold,SOC_Pickup_Transfer_Driver_Onhold,SOC_Received,SOC_Staging,SOC_pickup_pending_failed,SOC_pickup_retry,SP_Collection_Collected,SP_Collection_Failed,SP_Collection_Reminder1,SP_Collection_Reminder2,SP_Collection_Reminder3,SP_Collection_Reminder4,SP_Inbound,SP_LHArrived,SP_LHPacked,SP_LHPacking,SP_LHTransported,SP_LHTransporting,SP_LHUnloaded,SP_LHUnloading,SP_Outbounding,SP_Packed,SP_Packing,SP_Ready_Collection,SP_Unpaid,Transported_to_sp,Transporting_to_sp,VIPSeller_Pickup_Packed,VIPSeller_Pickup_Packing,WHS_LHArrived,WHS_LHUnloaded,WHS_LHUnloading,WHS_Received';

  const dormirPadrao = (ms) => new Promise((r) => setTimeout(r, ms));

  /** O corpo do export do Rastreio de pedidos, igual ao da tela. faixa = regras.faixaEntrega. */
  function corpoForward(faixa) {
    return {
      bulky_type: '1,0,2',
      delivered_time: `${faixa.ini},${faixa.fim}`,
      format_condition: `Status Log= ${STATUS_LOG}; Bulky Type= Bulky,N/A,Non-Bulky; Delivered Time= ${faixa.iniTexto},${faixa.fimTexto}; Driver= All`,
      tracking_status: TRACKING_STATUS,
    };
  }

  /** O id da tarefa na resposta do pedido de export (o formato do Romaneio ainda não foi visto). */
  const idDaTarefa = (d) => (d && typeof d === 'object' ? d.task_id || d.taskId || d.id : d) || null;

  /**
   * Link assinado: "fms" é o do export de pedidos; se não servir, tenta a origem da própria tarefa e
   * sem origem. O Romaneio respondeu "media_id is missing" (02/12/2026): os campos "media" da tarefa
   * vão junto, se ela tiver.
   */
  async function linkDaTarefa(chamar, id, tarefa, nome) {
    const origens = [...new Set(['fms', tarefa && tarefa.source, ''].filter((o) => o != null))];
    const media = Object.entries(tarefa || {})
      .filter(([k, v]) => /media/i.test(k) && v != null && v !== '' && typeof v !== 'object')
      .map(([k, v]) => `&${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('');
    let ultimoErro = null;
    for (const o of origens) {
      for (const extra of [...new Set([media, ''])]) {
        try {
          const link = await chamar('GET', `${ROTA_LINK}?${o ? `source=${encodeURIComponent(o)}&` : ''}task_id=${id}${extra}`);
          if (link && link.download_url) return link.download_url;
        } catch (e) { ultimoErro = e; }
      }
    }
    throw ultimoErro || new Error(`O SPX não deu o link do ${nome}.`);
  }

  /** Espera a tarefa do export ficar pronta no "Última tarefa" e devolve o link assinado. */
  async function esperarTarefa(chamar, id, nome, aviso = () => {}, dormir = dormirPadrao, agora = () => Date.now()) {
    const desde = Math.floor(agora() / 1000) - 3600;
    for (let vez = 1; vez <= MAX_ESPERAS; vez += 1) {
      await dormir(ESPERA_MS);
      const data = await chamar('GET', `${ROTA_TAREFAS}?start_time=${desde}&task_ids=${id}`);
      const tarefa = ((data && data.task_list) || []).find((t) => String(t.task_id) === String(id));
      if (tarefa && tarefa.failed_reason) throw new Error(`O ${nome} falhou no SPX: ${tarefa.failed_reason}`);
      if (tarefa && Number(tarefa.export_status) === EXPORT_PRONTO) return linkDaTarefa(chamar, id, tarefa, nome);
      aviso(vez * (ESPERA_MS / 1000), tarefa ? Number(tarefa.progress || tarefa.export_progress || 0) : 0);
    }
    throw new Error(`O ${nome} demorou demais no SPX. Tente de novo.`);
  }

  /** Forward Order das entregas do intervalo → link do CSV. */
  async function exportarPedidos(chamar, faixa, aviso, dormir, agora) {
    const id = idDaTarefa(await chamar('POST', ROTA_FORWARD, corpoForward(faixa)));
    if (!id) throw new Error('O SPX não criou o export do Rastreio de pedidos.');
    return esperarTarefa(chamar, id, 'export do Rastreio de pedidos', aviso, dormir, agora);
  }

  // Atribuição de Entrega › Horário de Criação › Select All in All Pages › Exportar Romaneio, visto
  // na aba Rede em 02/12/2026 (GET; "romenio" é a grafia deles). Lista de ATs vazia = todas do filtro.
  const ROTA_ROMANEIO = '/spx_delivery/admin/assignment/assignment_task/export';
  const DIAS_POR_ROMANEIO = 7; // período grande vira mais de um Romaneio (limite do SPX desconhecido)

  /** URL do Romaneio das ATs criadas entre ini e fim (segundos). */
  const urlRomaneio = (ini, fim) => `${ROTA_ROMANEIO}?ctime=${ini},${fim}&assignment_task_id_list_str=&search_type=0`
    + '&pageno=1&count=20&is_export_romenio=1&unexpected_assignment_task_id_list_str=';

  /** Período das ATs em pedaços de até DIAS_POR_ROMANEIO dias. */
  function pedacos(faixa) {
    const saida = [];
    for (let ini = faixa.ini; ini <= faixa.fim; ini += DIAS_POR_ROMANEIO * 86400) {
      saida.push({ ini, fim: Math.min(faixa.fim, ini + DIAS_POR_ROMANEIO * 86400 - 1) });
    }
    return saida;
  }

  /** Romaneio das ATs criadas no período → links dos CSVs (um por pedaço, um de cada vez). */
  async function exportarRomaneio(chamar, faixa, aviso = () => {}, dormir, agora) {
    const links = [];
    const lista = pedacos(faixa);
    for (const [i, p] of lista.entries()) {
      const id = idDaTarefa(await chamar('GET', urlRomaneio(p.ini, p.fim)));
      if (!id) throw new Error('O SPX não criou o export do Romaneio.');
      const parte = lista.length > 1 ? ` (${i + 1} de ${lista.length})` : '';
      links.push(await esperarTarefa(chamar, id, `Romaneio${parte}`, (s, pr) => aviso(s, pr, parte), dormir, agora));
    }
    return links;
  }

  if (typeof module !== 'undefined') {
    module.exports = { CANAL, HEADERS_DO_SITE, corpoForward, esperarTarefa, exportarPedidos, exportarRomaneio, urlRomaneio, pedacos, idDaTarefa };
    return;
  }

  const headers = {};
  const original = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function (nome, valor) {
    const n = String(nome).toLowerCase();
    if (HEADERS_DO_SITE.includes(n)) headers[n] = valor;
    return original.apply(this, arguments);
  };

  const chamar = (metodo, rota, corpo) => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(metodo, rota);
    xhr.setRequestHeader('Accept', 'application/json, text/plain, */*');
    if (corpo !== undefined) xhr.setRequestHeader('Content-Type', 'application/json;charset=UTF-8');
    Object.entries(headers).forEach(([n, v]) => xhr.setRequestHeader(n, v));
    xhr.onload = () => {
      let j = null;
      try { j = JSON.parse(xhr.responseText); } catch { /* tratado abaixo */ }
      if (xhr.status !== 200 || !j) return reject(new Error(`A Shopee recusou (HTTP ${xhr.status}). Dê F5 no SPX e tente de novo.`));
      if (j.retcode !== 0) return reject(new Error(`A Shopee recusou (retcode ${j.retcode}): ${j.message || 'sem mensagem'}`));
      resolve(j.data);
    };
    xhr.onerror = () => reject(new Error('A Shopee não respondeu.'));
    xhr.send(corpo === undefined ? null : JSON.stringify(corpo));
  });

  const responder = (dados) => window.postMessage({ [CANAL]: 'resposta', ...dados }, window.location.origin);

  window.addEventListener('message', async (e) => {
    if (e.source !== window || !e.data || e.data[CANAL] !== 'exportar') return;
    const { id, entrega, ats } = e.data;
    if (!headers['x-csrftoken']) {
      responder({ id, fim: true, erro: 'O SPX ainda não fez nenhuma busca nesta aba. Clique em Pesquisar no Rastreio de pedidos e tente de novo.' });
      return;
    }
    const andamento = (etapa) => (s, p, parte) => responder({ id, etapa, s, p, parte: parte || '' });
    try {
      const [pedidos, romaneio] = await Promise.all([
        exportarPedidos(chamar, entrega, andamento('pedidos')).then((url) => { responder({ id, etapa: 'pedidos', pronto: true }); return url; }),
        exportarRomaneio(chamar, ats, andamento('romaneio')).then((url) => { responder({ id, etapa: 'romaneio', pronto: true }); return url; }),
      ]);
      responder({ id, fim: true, pedidos, romaneio });
    } catch (err) {
      responder({ id, fim: true, erro: err.message });
    }
  });
})();
