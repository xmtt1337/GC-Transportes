// ───── ROTEADOR DE URL (abrir uma tela direto por link) ─────
// Ex.: https://xmtt.com.br/Baixas/TotalExpress
// No domínio próprio o site mora na raiz; no github.io antigo, em /GC-Transportes.
// Fora desses hosts (Live Server, preview) o roteador não mexe na URL — a pasta
// servida varia e reescrever o caminho só quebraria os links relativos.
const _ROTA_HOSTS = ["xmtt.com.br", "www.xmtt.com.br", "xmtt1337.github.io"];
const _ROTA_BASE  = location.hostname === "xmtt1337.github.io" ? "/GC-Transportes" : "";

// caminho da URL -> função que abre a tela correspondente
const _ROTAS = {
    "Fiscal/CTes":                   () => abrirCTes(),
    "Fiscal/Acompanhamento":         () => abrirFiscalAcompanhamento(),
    "Fiscal/NovoCTe":                () => abrirNovoCTe(),
    "Fiscal/ImportarShopee":         () => abrirImportarShopee(),
    "Fiscal/Empresas":               () => abrirFiscalEmpresas(),
    "Fiscal/Certificado":            () => abrirFiscalCertificado(),
    "Fiscal/Configuracoes":          () => abrirFiscalConfigTributaria(),
    "Fiscal/Numeracao":              () => abrirFiscalNumeracao(),
    "Fiscal/Perfil":                 () => abrirFiscalPerfil(),
    "Fiscal/Valores":                () => abrirFiscalValores(),
    "ConsultaNFs":                   () => abrirConsultaNfs(),
    "SPX/AgencyRouter":              () => abrirAgencyRouter(),
    "Baixas/TotalExpress":           () => abrirBaixaTotalExpress(),
    "Conferencia/Shopee":            () => abrirConfEntregador(),
    "Performance/PorDia":            () => abrirEntPerformance(),
    "PODShopee/Semanal":             () => abrirPodSemanal(),
    "TorreControle/Shopee/POD":      () => abrirPodSemanal(null, "TorreControle/Shopee/POD"),
    "TorreControle/Shopee/Conferidos": () => abrirTorreConferidosShopee(),
    "CriarAT":                       () => abrirSolicitarAT(),
    // Rota de quando era Atribuições → Solicitar AT: mantida pra link salvo não quebrar.
    "Atribuicoes/SolicitarAT":       () => abrirSolicitarAT(),
    "Devolucoes/Nova":               () => abrirDevolucaoNova(),
    "Devolucoes/Enviadas":           () => abrirDevolucoesEnviadas(),
    "Devolucoes/MinhasViagens":      () => abrirViagemMinhas(),
    "Operacao/Bipagem":              () => abrirBipagens(),
    "Operacao/Alimentacoes":         () => abrirAlimentacoes(),
    "Operacao/AlimentarLoggi":       () => abrirAlimentar(null, "loggi"),
    "Operacao/AlimentarAnjun":       () => abrirAlimentar(null, "anjun"),
    "Operacao/AlimentarJT":          () => abrirAlimentar(null, "jt"),
    "Operacao/AlimentarImile":       () => abrirAlimentar(null, "imile"),
    "Operacao/AlimentarTotalExpress":() => abrirAlimentar(null, "total_express"),
    "Operacao/DesempenhoUsuario":    () => abrirDesempenhoBip(),
    "Operacao/DesempenhoHora":       () => abrirDesempenhoHora(),
    "Operacao/DevolucoesReceber":       () => abrirDevolucoesReceber(),
    "Operacao/DevolucoesReceberAvulso": () => abrirDevolucoesReceberAvulso(),
    "Operacao/DevolucoesRegistro":      () => abrirDevolucoesRegistro(),
    // Equipe registrando devolução (vai pro CD de Caçador): mesmo formulário do entregador.
    "Operacao/DevolucoesNova":          () => abrirDevolucaoNova(),
    "Operacao/Etiquetas":            () => abrirEtiquetas(),
    "Shopee/Recebimento":            () => abrirShopeeReceber(),
    "Shopee/Romaneiro":              () => abrirShopeeRomaneiro(),
    "Shopee/AT":                     () => abrirShopeeAT(),
    "Shopee/Pedidos":                () => abrirShopeePedidos(),
    "Shopee/LineHaul":               () => abrirShopeeLineHaul(),
    "Shopee/Atribuicoes":            () => abrirShopeeAtribuicoes(),
    // Links diretos pra um passo DENTRO da tela (usados no material de treinamento):
    // abrem a tela normal e já executam o clique que a pessoa daria.
    "Shopee/Atribuicoes/VariosClusters": () => { abrirShopeeAtribuicoes(); _scaAlternarSelecao(true); },
    // Exportar espera o polo carregar: o título do modal diz de qual polo/XPT é a planilha.
    "Shopee/Recebimento/Exportar":   () => { abrirShopeeReceber(); gcPoloGarantir(info => { if (info && info.xpt) _shrAbrirExportar(); }); },
    "Shopee/ConfEntregadores":       () => abrirShopeeConfEntregadores(),
    "Shopee/ItemAvariado":           () => abrirShopeeAvariado(),
    "Shopee/CEP":                    () => abrirShopeeCep(),
    "Shopee/Stuck":                  () => abrirShopeeStuck(),
    "Shopee/Stuck/Backlog":          () => abrirShopeeStuckBacklog(),
    // Rotas antigas de quando Shopee era um grupo dentro de Operação. Mantidas só pra
    // link salvo/favorito não quebrar — a tela abre, mas o menu não fica marcado, porque
    // nenhum link tem mais esse data-rota.
    "Operacao/ShopeeRecebimento":       () => abrirShopeeReceber(),
    "Operacao/ShopeeReceber":           () => abrirShopeeReceber(),
    "Operacao/ShopeeRomaneiro":         () => abrirShopeeRomaneiro(),
    "Operacao/ShopeeAT":                () => abrirShopeeAT(),
    "Operacao/ShopeePedidos":           () => abrirShopeePedidos(),
    "Operacao/ShopeeLineHaul":          () => abrirShopeeLineHaul(),
    "Operacao/ShopeeAtribuicoes":       () => abrirShopeeAtribuicoes(),
    "Ocorrencias/PacotesFaltantes":  () => abrirPacotesFaltantes(),
    "Operacao/PacotesFaltantes/MeusRegistros": () => abrirPacotesFaltantesRegistro(),
    "TorreControle/NaRua":           () => abrirTorreNaRua(),
    "TorreControle/NaRua/Shopee":       () => abrirTorreNaRua(null, "shopee"),
    "TorreControle/NaRua/Loggi":        () => abrirTorreNaRua(null, "loggi"),
    "TorreControle/NaRua/Anjun":        () => abrirTorreNaRua(null, "anjun"),
    "TorreControle/NaRua/Imile":        () => abrirTorreNaRua(null, "imile"),
    "TorreControle/NaRua/JT":           () => abrirTorreNaRua(null, "jt"),
    "TorreControle/NaRua/TotalExpress": () => abrirTorreNaRua(null, "total_express"),
    "TorreControle/PacotesFaltantes": () => abrirPacotesFaltantesAdmin(),
    "TorreControle/Transferencias":  () => abrirTransferenciasAdmin(),
    "Custodia/Pacotes":              () => abrirCustodia(),
    // Endereço fixo: está escrito no modelo de WhatsApp aprovado na Meta. Não renomear.
    "tickets_pnr/pendentes":         () => abrirTicketsPnr(null, "pendentes"),
    "tickets_pnr/resolvidos":        () => abrirTicketsPnr(null, "resolvidos"),
    "tickets_pnr/extraviados":       () => abrirTicketsPnr(null, "extraviados"),
    "tickets_pnr/registrar":         () => abrirTicketPnrRegistrar(),
    "tickets_pnr/configurar":        () => abrirTicketsPnrConfig(),
    "Transferencias/Nova":           () => abrirTransferenciaNova(),
    "Transferencias/Historico":      () => abrirTransferenciaHistorico(),
    "DevolucoesMotorista/Buscar":       () => abrirMotoristaBuscarViagem(),
    "DevolucoesMotorista/MinhasCargas": () => abrirMotoristaMinhasCargas(),
    "Pedidos/Pesquisar":             () => abrirPesquisarPedidos(),
    "Conferencias":                  () => abrirConferenciasHub(),
    "Conferencias/Alimentar":        () => abrirPainelAlimentar(),
    // Loggi: a Conferência é a tela que nasceu como Agrupamento (17/11/2026); a de expedição saiu do menu.
    "Conferencias/Loggi":            () => abrirLoggiAgrupamento(),
    "Loggi/Agrupamento":             () => abrirLoggiAgrupamento(),
    "Conferencias/JT":               () => abrirConferencias(null, "jt"),
    // Anjun: desde 17/11/2026 a conferência pela extensão; a do upload saiu do menu.
    "Conferencias/Anjun":            () => abrirAnjunConferencia(),
    "Jadlog/Anotacoes":              () => abrirJadlogAnotacoes(),
    "Jadlog/Atribuir":               () => abrirJadlogAtribuir(),
    "Conferencias/Imile":            () => abrirImileConferencia(),
    "Conferencias/Shopee":           () => abrirConferencias(null, "shopee"),
    "Conferencias/TotalExpress":     () => abrirConferencias(null, "total_express"),
    "Fechamentos/Meus":              () => abrirFechamentos(),
    // Dashboard do entregador desativado (05/11/2026): link antigo cai no Meus Fechamentos.
    "Fechamentos/Dashboard":         () => abrirFechamentos(),
    "Anotacoes/Transportadoras":     () => abrirAnotacoesTransportadoras(),
    "Anotacoes/PorDia":              () => abrirAnotacoesPorDia(),
    "Anotacoes/Quinzenas":           () => abrirAnotacoesQuinzenas(),
    "Fechamentos/NotasFiscais":      () => abrirMinhasNFs(),
    "Adiantamentos/Solicitar":       () => abrirAntecipacoes(),
    "Adiantamentos/Minhas":          () => abrirMinhasSolicitacoes(),
    "Pagamentos/Configuracoes":      () => abrirConfigPagamento(),
    "Pagamentos/Repasse":            () => abrirRepasses(),
    "TorreControle/AlimentarAnjun":  () => abrirTorreAlimentar(null, "anjun"),
    "Fechamento/CacadorAlimentar":   () => abrirAdmin(),
    "Fechamento/CacadorPesquisar":   () => abrirAdminFechamentos(),
    "Fechamento/CacadorDashboard":   () => abrirDashboard(),
    "Videira/AlimentarFechamento":   () => abrirVideiraAlimentar(),
    "Videira/MeuFechamento":         () => abrirVideiraPainel(),
    "Fechamento/Criar":              () => abrirCriarFechamento(),
    "Fechamento/Resumo":             () => abrirResumoQuinzena(),
    "Fechamento/Ajustes":            () => abrirAjustesFechamento(),
    "Fechamento/LogValores":         () => abrirLogValores(),
    "Fechamento/Precificacao":       () => abrirPrecificacao(),
    "Fechamento/Coletas":            () => abrirColetasFechamento(),
    "Fechamento/CheckList":          () => abrirChecklistFechamento(),
    "Fechamento/TerceirizadaVideira": () => abrirTerceirizadaVideira(),
    "Fechamento/Deslocamentos":      () => abrirDeslocamentos(),
    "Fechamento/Viagens":            () => abrirViagensFechamento(),
    "Operacao/Viagens":              () => abrirViagens(),
    "Fechamento/Acareacoes":         () => abrirAcareacoes(),
    "Fechamento/Regras":             () => abrirRegrasFechamento(),
    "Fechamento/Perdas":             () => abrirPerdasDesempenho(),
    "Fechamento/Desconsiderados":    () => abrirPacotesDesconsiderados(),
    "Fechamento/Conversoes":         () => abrirConversoes(),
    "Fechamento/Extravios":          () => abrirExtraviosFechamento(),
    "TicketLog/Informacoes":         () => abrirTicketlogInfo(),
    "Planejamento/Cacador":          () => abrirPlanejamentoVideira(null, "cacador"),
    "Planejamento/Videira":          () => abrirPlanejamentoVideira(null, "videira"),
    "Financeiro/NotasFiscais":       () => abrirAdminNFs(),
    "Financeiro/ConferenciaNF":      () => abrirConfNFs(),
    "Financeiro/Antecipacoes":       () => abrirAdminAntecipacoes(),
    "Financeiro/Pagamentos":         () => abrirAdminPagamentos(),
    "Financeiro/Faturas":            () => abrirGeradorFaturas(),
    "Cadastros/Entregadores":        () => abrirAdminUsuarios(),
    "Cadastros/AnotacoesRelatorio":  () => abrirAnotacoesRelatorio(),
    "Cadastros/Motoristas":          () => abrirAdminMotoristas(),
    "Cadastros/Usuarios":            () => abrirAdminUsuariosGC(),
    // "Todos os Usuários" foi removida (o último acesso agora está nas listas de Cadastros);
    // link salvo pra ela cai em Usuários.
    "Cadastros/TodosUsuarios":       () => abrirAdminUsuariosGC(),
    "Cadastros/ConversaoNomes":      () => abrirNomesPadrao(),
    "Cadastros/TelefoneEntregador":  () => abrirEntregadorTelefone(),
    "Macros":                        () => abrirMacros(),
    "Macros/EmExecucao":             () => abrirMacrosExecucao(),
    "Sistema/Empresas":              () => abrirEmpresas(),
    "Ativos/Disparar":              () => abrirWhatsappTeste(),
    "Ativos/Conversas":             () => abrirWhatsappConversas(),
    "Atendimento/Conversas":        () => abrirAtendimento(),
    "Cadastros/TrampayEntregadores": () => abrirEntregadoresTrampay(),
    "Cadastros/DadosEntregadores":   () => abrirDadosEntregadores(),
    "Videira/Dashboard":             () => abrirVideiraDash(),
    "Extravios/Registros":           () => abrirExtraviosRegistros(),
    "Extravios/Pesquisar":           () => abrirExtraviosBusca(),
    "Extravios/Dashboard":           () => abrirExtraviosDash(),
};

// Torre de Controle > transportadora: a URL guarda a transportadora, e o F5 volta filtrado.
[
    ["Shopee",       "Shopee",        /shopee|spx/],
    ["Loggi",        "Loggi",         /loggi/],
    ["Anjun",        "Anjun",         /anjun/],
    ["Imile",        "Imile",         /imile/],
    ["JT",           "J&T Express",   /jt/],
    ["TotalExpress", "Total Express", /total/],
].forEach(([nome, falta, extravio]) => {
    const base = "TorreControle/" + nome;
    _ROTAS[base + "/PacotesFaltantes"] = () => abrirPacotesFaltantesAdmin(null, falta, base + "/PacotesFaltantes");
    _ROTAS[base + "/Extravios"]        = () => abrirExtraviosRegistros(null, extravio, base + "/Extravios");
});

// Rota de um passo dentro da tela -> rota da tela, que é a que tem link no menu lateral.
// Sem isso a tela abria certa mas com o menu sem nada destacado.
const _ROTAS_MENU = {
    "Shopee/Atribuicoes/VariosClusters": "Shopee/Atribuicoes",
    "Shopee/Recebimento/Exportar":       "Shopee/Recebimento",
    "Atribuicoes/SolicitarAT":           "CriarAT",
};

// Rotas com PARÂMETRO no caminho. O mapa acima é de correspondência exata, e essas não
// podem ser: o fim do caminho é conteúdo (o código do pedido), não o nome de uma tela.
//
// `base` é a rota curta correspondente — é ela que fica marcada no menu lateral, já que o
// link do menu aponta pra lista e não pra uma conversa específica.
const _ROTAS_PADRAO = [
    {
        // Ativos/Conversas/<Tipo>[/<Transportadora>[/<Código>]]
        //
        // Os dois últimos são opcionais porque a URL acompanha CADA passo da tela, e não só
        // o destino final: clicar na aba já muda o caminho, escolher a transportadora
        // acrescenta um pedaço, e abrir a conversa acrescenta o último. Assim o "voltar" do
        // navegador desfaz um clique por vez, em vez de pular da conversa pra fora da tela.
        //
        //   Ativos/Conversas/Ativos
        //   Ativos/Conversas/Ativos/Shopee
        //   Ativos/Conversas/Ativos/Shopee/BR252525256454
        base: "Ativos/Conversas",
        re: /^Ativos\/Conversas\/([^/]+)(?:\/([^/]+))?(?:\/(.+))?$/,
        abrir: (tipo, transp, codigo) => abrirWhatsappConversas(null, {
            tipo, transp, codigo: codigo ? decodeURIComponent(codigo) : null,
        }),
    },
];

// tela-id -> rota "padrão", usada por mostrarTela(id) quando a tela não é parametrizada
// por transportadora/unidade (essas passam a rota explícita direto pro mostrarTela)
const _TELA_ROTAS = {
    "tela-home":                 "",
    // Telas fiscais. Sem estas linhas a URL nao acompanhava a navegacao: ficava
    // a rota da tela anterior, o menu marcava o item errado e recarregar levava
    // para outro lugar.
    "tela-fiscal-ctes":          "Fiscal/CTes",
    "tela-fiscal-acompanhamento":"Fiscal/Acompanhamento",
    "tela-fiscal-novo-cte":      "Fiscal/NovoCTe",
    "tela-fiscal-empresas":      "Fiscal/Empresas",
    "tela-fiscal-certificado":   "Fiscal/Certificado",
    "tela-fiscal-tributacao":    "Fiscal/Configuracoes",
    "tela-fiscal-numeracao":     "Fiscal/Numeracao",
    "tela-fiscal-perfil":        "Fiscal/Perfil",
    "tela-fiscal-valores":       "Fiscal/Valores",
    "tela-fiscal-consulta-nfs":  "ConsultaNFs",
    "tela-agency-router":        "SPX/AgencyRouter",
    "tela-baixa-te":             "Baixas/TotalExpress",
    "tela-conf-entregador":      "Conferencia/Shopee",
    "tela-ent-performance":      "Performance/PorDia",
    "tela-pod-semanal":          "PODShopee/Semanal",
    "tela-solicitar-at":         "CriarAT",
    "tela-admin-baixas-te":      "Baixas/TotalExpress",
    "tela-devolucao-nova":       "Devolucoes/Nova",
    "tela-devolucao-enviadas":   "Devolucoes/Enviadas",
    "tela-viagem-minhas":        "Devolucoes/MinhasViagens",
    "tela-devolucao-receber":         "Operacao/DevolucoesReceber",
    "tela-devolucao-receber-avulso":  "Operacao/DevolucoesReceberAvulso",
    "tela-devolucao-registro":        "Operacao/DevolucoesRegistro",
    "tela-custodia":             "Custodia/Pacotes",
    "tela-etiquetas":            "Operacao/Etiquetas",
    "tela-pacotes-faltantes":    "Ocorrencias/PacotesFaltantes",
    "tela-pacotes-faltantes-registro": "Operacao/PacotesFaltantes/MeusRegistros",
    "tela-torre-na-rua":            "TorreControle/NaRua",
    "tela-torre-pacotes-faltantes": "TorreControle/PacotesFaltantes",
    "tela-torre-transferencias":    "TorreControle/Transferencias",
    "tela-torre-conferidos-shopee": "TorreControle/Shopee/Conferidos",
    "tela-transferencia-nova":      "Transferencias/Nova",
    "tela-transferencia-historico": "Transferencias/Historico",
    "tela-motorista-buscar":        "DevolucoesMotorista/Buscar",
    "tela-motorista-cargas":        "DevolucoesMotorista/MinhasCargas",
    "tela-painel-alimentar":     "Conferencias/Alimentar",
    "tela-shopee-receber":       "Shopee/Recebimento",
    "tela-shopee-romaneiro":     "Shopee/Romaneiro",
    "tela-shopee-at":            "Shopee/AT",
    "tela-shopee-pedidos":       "Shopee/Pedidos",
    "tela-shopee-linehaul":      "Shopee/LineHaul",
    "tela-shopee-atribuicoes":   "Shopee/Atribuicoes",
    "tela-shopee-conf-entregadores": "Shopee/ConfEntregadores",
    "tela-shopee-avariado":      "Shopee/ItemAvariado",
    "tela-shopee-cep":           "Shopee/CEP",
    "tela-shopee-stuck":         "Shopee/Stuck",
    "tela-shopee-stuck-backlog": "Shopee/Stuck/Backlog",
    "tela-bipagens":             "Operacao/Bipagem",
    "tela-desempenho-bip":       "Operacao/DesempenhoUsuario",
    "tela-desempenho-hora":      "Operacao/DesempenhoHora",
    "tela-pesquisar-pedidos":    "Pedidos/Pesquisar",
    "tela-fechamentos":          "Fechamentos/Meus",
    "tela-ent-dashboard":        "Fechamentos/Dashboard",
    "tela-aq-transportadoras":   "Anotacoes/Transportadoras",
    "tela-aq-por-dia":           "Anotacoes/PorDia",
    "tela-aq-quinzenas":         "Anotacoes/Quinzenas",
    "tela-minhas-nfs":           "Fechamentos/NotasFiscais",
    "tela-antecipacoes":         "Adiantamentos/Solicitar",
    "tela-minhas-solicitacoes":  "Adiantamentos/Minhas",
    "tela-config-pagamento":     "Pagamentos/Configuracoes",
    "tela-repasses":             "Pagamentos/Repasse",
    "tela-admin":                "Fechamento/CacadorAlimentar",
    "tela-admin-fechamentos":    "Fechamento/CacadorPesquisar",
    "tela-dashboard":            "Fechamento/CacadorDashboard",
    "tela-videira-alimentar":    "Videira/AlimentarFechamento",
    "tela-videira-painel":       "Videira/MeuFechamento",
    "tela-videira-dash":         "Videira/Dashboard",
    "tela-jadlog-anotacoes":     "Jadlog/Anotacoes",
    "tela-jadlog-atribuir":      "Jadlog/Atribuir",
    "tela-loggi-agrupamento":    "Conferencias/Loggi",
    "tela-anjun-conferencia":    "Conferencias/Anjun",
    "tela-imile-conferencia":    "Conferencias/Imile",
    "tela-criar-fechamento":     "Fechamento/Criar",
    "tela-resumo-quinzena":      "Fechamento/Resumo",
    "tela-ajustes-fechamento":   "Fechamento/Ajustes",
    "tela-log-valores":          "Fechamento/LogValores",
    "tela-precificacao":         "Fechamento/Precificacao",
    "tela-coletas-fechamento":   "Fechamento/Coletas",
    "tela-checklist-fechamento": "Fechamento/CheckList",
    "tela-terceirizada-videira": "Fechamento/TerceirizadaVideira",
    "tela-deslocamentos":        "Fechamento/Deslocamentos",
    "tela-viagens":              "Operacao/Viagens", // Fechamento › Viagens passa a rota no mostrarTela
    "tela-acareacoes":           "Fechamento/Acareacoes",
    "tela-regras-fechamento":    "Fechamento/Regras",
    "tela-perdas":               "Fechamento/Perdas",
    "tela-pacotes-desconsiderados": "Fechamento/Desconsiderados",
    "tela-extravios-fechamento": "Fechamento/Extravios",
    "tela-ticketlog-info":       "TicketLog/Informacoes",
    "tela-admin-nfs":            "Financeiro/NotasFiscais",
    "tela-conf-nfs":             "Financeiro/ConferenciaNF",
    "tela-admin-antecipacoes":   "Financeiro/Antecipacoes",
    "tela-admin-pagamentos":     "Financeiro/Pagamentos",
    "tela-faturas":              "Financeiro/Faturas",
    "tela-admin-usuarios":       "Cadastros/Entregadores",
    "tela-anotacoes-relatorio":  "Cadastros/AnotacoesRelatorio",
    "tela-admin-motoristas":     "Cadastros/Motoristas",
    "tela-admin-usuarios-gc":    "Cadastros/Usuarios",
    "tela-conversoes":           "Fechamento/Conversoes",
    "tela-entregador-telefone":  "Cadastros/TelefoneEntregador",
    "tela-macros":               "Macros",
    "tela-macros-execucao":      "Macros/EmExecucao",
    "tela-empresas":             "Sistema/Empresas",
    "tela-whatsapp-teste":       "Ativos/Disparar",
    "tela-whatsapp-conversas":   "Ativos/Conversas",
    "tela-atendimento":          "Atendimento/Conversas",
    "tela-trampay-entregadores": "Cadastros/TrampayEntregadores",
    "tela-dados-entregadores":   "Cadastros/DadosEntregadores",
    "tela-extravios-registros":  "Extravios/Registros",
    "tela-extravios-busca":      "Extravios/Pesquisar",
    "tela-extravios-dash":       "Extravios/Dashboard",
    "tela-tickets-pnr":          "tickets_pnr/pendentes",
    "tela-tickets-pnr-registrar": "tickets_pnr/registrar",
    "tela-tickets-pnr-config":   "tickets_pnr/configurar",
};

// ───── URL QUE ACOMPANHA O MENU ─────
// O nome de cada rota nasceu com o menu da época (Shopee/AT, Pedidos/Pesquisar...). O código
// segue usando esses nomes: é tudo isto aqui que traduz, e só aqui. Por isso a tradução é
// segura: a tela não sabe qual URL está na barra, e link antigo continua abrindo, porque
// o nome interno é aceito como sempre foi e logo em seguida a barra troca pro novo.
//
// Interna -> a que aparece na barra. Pra renomear, é mudar aqui. Duas internas podem dar na
// mesma pública (rota antiga de uma tela): a primeira da lista é a que a URL nova abre.
const _ROTAS_URL = {
    // Operação
    "Operacao/Bipagem":                "Operacao/Separacao/Bipagens",
    "Custodia/Pacotes":                "Operacao/Custodia",
    "Pedidos/Pesquisar":               "Operacao/HistoricoPedidos",
    "Shopee/ConfEntregadores":         "Operacao/ConferenciaEntregadores",
    "Ocorrencias/PacotesFaltantes":    "Operacao/PacotesFaltantes",
    "Operacao/DevolucoesReceber":      "Operacao/Devolucoes/Receber",
    "Operacao/DevolucoesReceberAvulso":"Operacao/Devolucoes/ReceberAvulso",
    "Operacao/DevolucoesRegistro":     "Operacao/Devolucoes/Registro",
    "Operacao/DevolucoesNova":         "Operacao/Devolucoes/Nova",
    "Operacao/DesempenhoUsuario":      "Operacao/Desempenho/Usuario",
    "Operacao/DesempenhoHora":         "Operacao/Desempenho/Hora",

    // Operação > Shopee
    "Shopee/Recebimento":              "Operacao/Shopee/Recebimento",
    "Shopee/Recebimento/Exportar":     "Operacao/Shopee/Recebimento/Exportar",
    "Conferencias/Alimentar":          "Operacao/Shopee/Alimentar",
    "Shopee/Romaneiro":                "Operacao/Shopee/Alimentar/Romaneio",
    "Shopee/AT":                       "Operacao/Shopee/Alimentar/AT",
    "Shopee/Pedidos":                  "Operacao/Shopee/Alimentar/Pedidos",
    "Shopee/LineHaul":                 "Operacao/Shopee/LineHaul",
    "Shopee/Atribuicoes":              "Operacao/Shopee/Atribuicoes",
    "Shopee/Atribuicoes/VariosClusters": "Operacao/Shopee/Atribuicoes/VariosClusters",
    "Conferencias/Shopee":             "Operacao/Shopee/ConferenciaArquivo",

    // Operação > Separação > Alimentações (uma aba por transportadora)
    "Operacao/AlimentarLoggi":         "Operacao/Separacao/Alimentacoes/Loggi",
    "Operacao/AlimentarAnjun":         "Operacao/Separacao/Alimentacoes/Anjun",
    "Operacao/AlimentarImile":         "Operacao/Separacao/Alimentacoes/Imile",
    "Operacao/AlimentarTotalExpress":  "Operacao/Separacao/Alimentacoes/TotalExpress",
    "Operacao/Alimentacoes":           "Operacao/Separacao/Alimentacoes",
    "Operacao/AlimentarJT":            "Operacao/JT/Alimentar",

    // Operação > as demais transportadoras
    "Conferencias/Loggi":              "Operacao/Loggi/Conferencia",
    "Conferencias/Anjun":              "Operacao/Anjun/Conferencia",
    "Conferencias/Imile":              "Operacao/Imile/Conferencia",
    "Conferencias/JT":                 "Operacao/JT/Conferencia",
    "Conferencias/TotalExpress":       "Operacao/TotalExpress/Conferencia",
    "Jadlog/Anotacoes":                "Operacao/Jadlog/Anotacoes",
    "Jadlog/Atribuir":                 "Operacao/Jadlog/Atribuir",

    // Torre de Controle
    "Planejamento/Cacador":            "TorreControle/Planejamento/Cacador",
    "Planejamento/Videira":            "TorreControle/Planejamento/Videira",
    "Ativos/Disparar":                 "TorreControle/Ativos/Disparar",
    "Extravios/Registros":             "TorreControle/Extravios/Registros",
    "Extravios/Pesquisar":             "TorreControle/Extravios/Pesquisar",
    "Extravios/Dashboard":             "TorreControle/Extravios/Dashboard",
    "TorreControle/NaRua/Shopee":      "TorreControle/Shopee/NaRua",
    "TorreControle/NaRua/Loggi":       "TorreControle/Loggi/NaRua",
    "TorreControle/NaRua/Anjun":       "TorreControle/Anjun/NaRua",
    "TorreControle/NaRua/Imile":       "TorreControle/Imile/NaRua",
    "TorreControle/NaRua/JT":          "TorreControle/JT/NaRua",
    "TorreControle/NaRua/TotalExpress":"TorreControle/TotalExpress/NaRua",
    "Shopee/Stuck":                    "TorreControle/Shopee/Stuck",
    "Shopee/Stuck/Backlog":            "TorreControle/Shopee/Stuck/Backlog",
    "Shopee/ItemAvariado":             "Operacao/Shopee/ItemAvariado",
    "Shopee/CEP":                      "Operacao/Shopee/CEP",

    // Entregador
    "Conferencia/Shopee":              "MinhaRota/Conferencia",
    "CriarAT":                         "MinhaRota/CriarAT",
    "Devolucoes/Nova":                 "MinhaRota/Devolucao",
    "Devolucoes/Enviadas":             "MinhaRota/Devolucoes",
    "Devolucoes/MinhasViagens":        "MinhaRota/Viagens",
    "Anotacoes/Transportadoras":       "MinhaRota/Anotacoes/Transportadoras",
    "Anotacoes/PorDia":                "MinhaRota/Anotacoes/PorDia",
    "Anotacoes/Quinzenas":             "MinhaRota/Anotacoes/Quinzenas",
    "Performance/PorDia":              "MeuDesempenho/Performance",
    "PODShopee/Semanal":               "MeuDesempenho/POD",
    "Fechamentos/Meus":                "MeusPagamentos/Fechamentos",
    "Fechamentos/Dashboard":           "MeusPagamentos/Dashboard",
    "Fechamentos/NotasFiscais":        "MeusPagamentos/NotasFiscais",
    "Adiantamentos/Solicitar":         "MeusPagamentos/Antecipacao",
    "Adiantamentos/Minhas":            "MeusPagamentos/Solicitacoes",
    "Pagamentos/Configuracoes":        "MeusPagamentos/Configuracoes",
    "Pagamentos/Repasse":              "MeusPagamentos/Repasse",

    // Sistema, Cadastros e Fiscal
    "Macros":                          "Sistema/Macros",
    "Macros/EmExecucao":               "Sistema/Macros/EmExecucao",
    "SPX/AgencyRouter":                "Sistema/AgencyRouter",
    "TicketLog/Informacoes":           "Cadastros/TicketLog",
    "ConsultaNFs":                     "Fiscal/ConsultaNFs",
    "Cadastros/Usuarios":              "Cadastros/Usuarios",

    // Rotas antigas, que já não tinham tela própria: a barra vai direto pro endereço de hoje.
    "Conferencias":                    "Operacao/Shopee/LineHaul",
    "Operacao/ShopeeRecebimento":      "Operacao/Shopee/Recebimento",
    "Operacao/ShopeeReceber":          "Operacao/Shopee/Recebimento",
    "Operacao/ShopeeRomaneiro":        "Operacao/Shopee/Alimentar/Romaneio",
    "Operacao/ShopeeAT":               "Operacao/Shopee/Alimentar/AT",
    "Operacao/ShopeePedidos":          "Operacao/Shopee/Alimentar/Pedidos",
    "Operacao/ShopeeLineHaul":         "Operacao/Shopee/LineHaul",
    "Operacao/ShopeeAtribuicoes":      "Operacao/Shopee/Atribuicoes",
    "Atribuicoes/SolicitarAT":         "MinhaRota/CriarAT",
    "Cadastros/TodosUsuarios":         "Cadastros/Usuarios",
};

// Pública -> interna. Só a primeira de cada pública: as de baixo são nomes antigos.
const _ROTAS_INTERNAS = {};
Object.entries(_ROTAS_URL).forEach(([interna, publica]) => {
    if (!(publica in _ROTAS_INTERNAS)) _ROTAS_INTERNAS[publica] = interna;
});
// Endereços públicos que já existiram e mudaram de lugar no menu: o link salvo abre a
// mesma tela e a barra troca pro endereço novo.
_ROTAS_INTERNAS["TorreControle/Shopee/ItemAvariado"] = "Shopee/ItemAvariado"; // foi pra Operação em 04/11/2026
// Separação virou grupo (Bipagens + Alimentações) em 05/11/2026.
_ROTAS_INTERNAS["Operacao/Separacao"] = "Operacao/Bipagem";
_ROTAS_INTERNAS["Operacao/Loggi/Alimentar"] = "Operacao/AlimentarLoggi";
_ROTAS_INTERNAS["Operacao/Anjun/Alimentar"] = "Operacao/AlimentarAnjun";
_ROTAS_INTERNAS["Operacao/Imile/Alimentar"] = "Operacao/AlimentarImile";
_ROTAS_INTERNAS["Operacao/TotalExpress/Alimentar"] = "Operacao/AlimentarTotalExpress";
_ROTAS_INTERNAS["Operacao/Loggi/Agrupamento"] = "Conferencias/Loggi"; // virou a Conferência em 17/11/2026
_ROTAS_INTERNAS["Operacao/Shopee/Alimentar/Romaneiro"] = "Shopee/Romaneiro"; // grafia corrigida pra Romaneio em 14/12/2026

// Rotas que abrem com um link do menu de outro nome: a tela de Alimentações guarda a
// transportadora na rota, mas o menu tem um link só.
const _ROTA_DO_MENU = {
    "Operacao/AlimentarLoggi":        "Operacao/Alimentacoes",
    "Operacao/AlimentarAnjun":        "Operacao/Alimentacoes",
    "Operacao/AlimentarImile":        "Operacao/Alimentacoes",
    "Operacao/AlimentarTotalExpress": "Operacao/Alimentacoes",
    "Operacao/AlimentarJT":           "Operacao/Alimentacoes",
    "Operacao/DevolucoesNova":        "Operacao/DevolucoesRegistro",
};

// Conversas têm o resto do caminho variável (tipo/transportadora/código), então vão por prefixo.
const _ROTA_PREFIXO_INTERNO = "Ativos/Conversas";
const _ROTA_PREFIXO_PUBLICO = "TorreControle/Ativos/Conversas";

function _rotaPublica(rota) {
    if (_ROTAS_URL[rota]) return _ROTAS_URL[rota];
    if (rota === _ROTA_PREFIXO_INTERNO || rota.startsWith(_ROTA_PREFIXO_INTERNO + "/")) {
        return _ROTA_PREFIXO_PUBLICO + rota.slice(_ROTA_PREFIXO_INTERNO.length);
    }
    return rota;
}

function _rotaInterna(caminho) {
    if (_ROTAS_INTERNAS[caminho]) return _ROTAS_INTERNAS[caminho];
    if (caminho === _ROTA_PREFIXO_PUBLICO || caminho.startsWith(_ROTA_PREFIXO_PUBLICO + "/")) {
        return _ROTA_PREFIXO_INTERNO + caminho.slice(_ROTA_PREFIXO_PUBLICO.length);
    }
    return caminho;
}

// Atualiza a URL sem recarregar a página. rota=undefined (tela sem entrada no mapa,
// ex. telas internas/modais) não mexe na URL atual. Só roda nos hosts de produção —
// local (Live Server etc.) o site não mora num caminho fixo, então reescrever a URL
// aqui só quebraria os caminhos relativos (sem o <base> compensando).
// `substituir` troca a entrada atual em vez de empilhar uma nova. Serve pro que a tela
// decide sozinha (ex.: a transportadora que ela escolhe quando ninguém pediu nenhuma):
// isso ajusta a URL sem virar um passo pra trás que o usuário nunca deu.
function _rotaAtualizarUrl(rota, substituir) {
    if (!_ROTA_HOSTS.includes(location.hostname)) return;
    if (rota === undefined || rota === null) return;
    const destino = rota ? `${_ROTA_BASE}/${_rotaPublica(rota)}` : `${_ROTA_BASE}/`;
    if (location.pathname === destino) return;
    if (substituir) history.replaceState({ rota }, "", destino);
    else history.pushState({ rota }, "", destino);
}

// Lê a URL atual e abre a tela correspondente — chamado uma vez após o login carregar
// (core.js) e a cada voltar/avançar do navegador.
function _rotaAbrirAtual() {
    if (typeof gcLinkRetomar === "function") gcLinkRetomar(); // link aberto sem sessão (core.js)
    let caminho = location.pathname;
    if (caminho.indexOf(_ROTA_BASE) === 0) caminho = caminho.slice(_ROTA_BASE.length);
    caminho = caminho.replace(/^\/+|\/+$/g, "");
    if (caminho === "index.html") caminho = "";
    if (!caminho) return; // raiz — fica na home, que já é a tela padrão

    // Veio do endereço novo: acha o nome interno. Veio do antigo: acerta a barra ANTES de abrir.
    // Se fosse depois, a tela empilharia a URL nova e o "voltar" cairia de novo na antiga,
    // que empilharia de novo — a pessoa ficaria presa ali.
    caminho = _rotaInterna(caminho);
    if (_ROTA_HOSTS.includes(location.hostname)) {
        const destino = `${_ROTA_BASE}/${_rotaPublica(caminho)}`;
        if (location.pathname.replace(/\/+$/, "") !== destino) {
            history.replaceState({ rota: caminho }, "", destino + (location.search || "") + (location.hash || ""));
        }
    }

    // Tela de uma parte do sistema que esta empresa não usa (Sistema › Empresas, js/modulos.js):
    // fica na tela inicial, como um link salvo de antes de a parte ser desligada.
    if (typeof xmModuloBloqueia === "function" && xmModuloBloqueia(caminho)) {
        if (typeof gcAlert === "function") gcAlert("Esta tela não faz parte do que a sua empresa usa no sistema.");
        return;
    }

    const abrir = _ROTAS[caminho];
    if (abrir) { abrir(); _marcarSubmenuAtivo(_ROTAS_MENU[caminho] || caminho); return; }

    // Correspondência exata falhou: tenta as rotas com parâmetro. Marca a rota BASE no menu,
    // porque o link do menu é o da lista — procurar por um data-rota com o código do pedido
    // dentro nunca acharia nada, e a conversa abriria com o menu sem destaque nenhum.
    for (const p of _ROTAS_PADRAO) {
        const m = caminho.match(p.re);
        if (!m) continue;
        p.abrir(...m.slice(1));
        _marcarSubmenuAtivo(p.base);
        return;
    }
}

// Destaca no menu lateral o link correspondente à rota aberta (o mesmo efeito que já
// acontece ao clicar direto no menu — só que aqui a tela foi aberta por código, sem
// clique, então precisa ser feito manualmente).
function _marcarSubmenuAtivo(caminho) {
    caminho = _ROTA_DO_MENU[caminho] || caminho;
    // O link clicado já está marcado: "Ativos/Conversas" existe em várias transportadoras
    // e procurar pela rota abriria a primeira, não a escolhida.
    const atual = document.querySelector(".submenu a.active");
    if (atual && atual.dataset.rota === caminho) return _abrirCaminhoAte(atual);
    const candidatos = document.querySelectorAll(`.submenu a[data-rota="${caminho}"]`);
    let alvo = null;
    candidatos.forEach(el => { if (!alvo && el.offsetParent !== null) alvo = el; });
    if (!alvo) {
        // Item de menu sem submenu (ex.: Criar AT): a rota mora no próprio item. Sem ele
        // também, o link não existe pro cargo atual (ex.: sem permissão) — nada pra marcar.
        const item = document.querySelector(`.menu-item[data-rota="${caminho}"]`);
        if (!item) return;
        document.querySelectorAll(".submenu a").forEach(l => l.classList.remove("active"));
        document.querySelectorAll(".menu-item").forEach(m => m.classList.remove("active"));
        item.classList.add("active");
        return;
    }
    _abrirCaminhoAte(alvo);
}

// ───── LINK DO MENU = ENDEREÇO DA TELA ─────
// Os links do menu têm href="#" no index.html e abrem a tela pelo onclick. Clique com a
// rodinha, Ctrl+clique e "Abrir link em nova aba" não passam pelo onclick: o navegador usa
// o href, e a aba nova caía em xmtt.com.br/#. Aqui o href vira o endereço da tela (o mesmo
// que a barra mostra com ela aberta), e a aba nova já abre nela.
// Só nos hosts de produção: no Live Server o site não mora num caminho fixo (ver acima),
// e lá o link segue com "#".
function _rotaHrefDoLink(link) {
    if (!_ROTA_HOSTS.includes(location.hostname)) return;
    const rota = link.getAttribute("data-rota");
    // Começando com barra, o href viraria "//algum-site" (outro domínio). As rotas do menu
    // nunca começam assim; se um dia vier uma, o link fica em "#".
    if (!rota || /^[\/\\]/.test(rota)) return;
    const href = `${_ROTA_BASE}/${_rotaPublica(rota)}`;
    if (link.getAttribute("href") !== href) link.setAttribute("href", href);
}

function _rotaLinkDoEvento(e) {
    const alvo = e.target;
    return alvo && alvo.closest ? alvo.closest("a[data-rota]") : null;
}

// Roda na captura, antes do onclick do link.
// Clique normal: a tela abre na própria página, sem recarregar. O preventDefault é dado
// aqui pra todos, porque um onclick que não o chame faria o href novo recarregar o site.
// Ctrl/Shift/Cmd+clique: é pra abrir em outra aba ou janela. A tela atual não muda: o
// evento para aqui (o onclick nem roda) e o navegador abre o href.
function _rotaCliqueNoLink(e) {
    const link = _rotaLinkDoEvento(e);
    if (!link) return;
    _rotaHrefDoLink(link);
    const outraAba = e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1;
    if (outraAba && link.getAttribute("href") !== "#") { e.stopPropagation(); return; }
    e.preventDefault();
}

// Acerta o href de link criado depois do carregamento antes de o navegador usá-lo: a
// rodinha e o "Abrir em nova aba" leem o href no mousedown/menu do botão direito.
function _rotaAcertarHrefDoEvento(e) {
    const link = _rotaLinkDoEvento(e);
    if (link) _rotaHrefDoLink(link);
}

function _rotaLigarLinksDoMenu() {
    if (typeof document === "undefined" || typeof document.addEventListener !== "function") return;
    document.querySelectorAll("a[data-rota]").forEach(_rotaHrefDoLink);
    document.addEventListener("click", _rotaCliqueNoLink, true);
    document.addEventListener("mousedown", _rotaAcertarHrefDoEvento, true);
    document.addEventListener("contextmenu", _rotaAcertarHrefDoEvento, true);
}
_rotaLigarLinksDoMenu();

window.addEventListener("popstate", _rotaAbrirAtual);
