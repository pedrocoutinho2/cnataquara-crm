// crm-duet-mcp: servidor MCP (Streamable HTTP, respostas JSON) que liga o Claude Duet ao CRM CNA.
// URL do conector: https://<projeto>.supabase.co/functions/v1/crm-duet-mcp/<token>
// O token é gerado no CRM (botão Duet, só admin). O banco guarda só o hash (crm_duet_conexoes).
// Leitura: escopada pela unidade pedida + vínculo ativo + nível do módulo (crm_duet_ctx).
// Escrita: NUNCA direta. Toda ação vira sugestão pendente (crm_duet_sugestoes) que uma pessoa aprova no CRM.
// verify_jwt = false: o Duet não manda JWT do Supabase; a autenticação é o token da URL.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const VERSOES = ["2025-06-18", "2025-03-26", "2024-11-05"];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS, DELETE",
  "Access-Control-Allow-Headers": "content-type, accept, mcp-protocol-version, mcp-session-id, authorization",
};

const INSTRUCOES = `CRM da rede CNA (escolas de idiomas do Pedro: Taquara, Queimados e Jardim América).
- Datas no fuso de Brasília. Comece por crm_unidades para saber as unidades e a data de hoje.
- Toda ferramenta (menos crm_unidades) exige "unidade" (slug: taquara, queimados, jardim-america). Nunca misture dados de unidades diferentes numa mesma resposta sem dizer de qual unidade é cada número.
- Telefones vêm mascarados de propósito.
- Você NÃO altera o CRM. As ferramentas crm_sugerir_* criam uma sugestão pendente que o Pedro aprova no CRM (botão Duet no topo). Diga sempre que ficou pendente de aprovação.
- Etapas do funil: novo, contato_feito (contatado sem retorno), respondeu, experimental (teste de nível), negociacao, fechado (matrícula), perdido, aguardando_271 (lateral: quer estudar só no semestre 27.1).
- Meta oficial é a do CNA Box; o CRM acompanha. Matrícula só conta no CNA Race quando validada.
- O sistema cobra, não bloqueia: aponte atrasos e sugira ação, sem tom de cobrança agressiva à equipe.`;

const U = { type: "string", description: "Slug da unidade: taquara, queimados ou jardim-america" };
const D = (d: string) => ({ type: "string", description: d + " (AAAA-MM-DD)" });

type Tool = { name: string; description: string; inputSchema: unknown; annotations?: unknown; rpc: "ler" | "sugerir"; alvo: string };

const TOOLS: Tool[] = [
  { name: "crm_unidades", rpc: "ler", alvo: "unidades",
    description: "Lista as unidades a que o usuário tem acesso, o papel em cada uma e a data de hoje.",
    inputSchema: { type: "object", properties: {} } },
  { name: "crm_pendencias", rpc: "ler", alvo: "pendencias",
    description: "Atendimentos de leads vencidos e de hoje (ou até uma data), resumo de atrasos por consultor, demandas abertas do usuário e quantas sugestões do Duet aguardam aprovação.",
    inputSchema: { type: "object", required: ["unidade"], properties: {
      unidade: U, ate: D("Incluir atendimentos até esta data; padrão hoje"),
      responsavel: { type: "string", description: "Filtrar por consultor (nome)" },
      limite: { type: "integer", description: "Máximo de atendimentos (padrão 60, máx 200)" } } } },
  { name: "crm_buscar_leads", rpc: "ler", alvo: "buscar_leads",
    description: "Busca leads B2C por nome, nome do aluno ou telefone (8+ dígitos), com filtros de etapa e responsável.",
    inputSchema: { type: "object", required: ["unidade"], properties: {
      unidade: U, busca: { type: "string" }, etapa: { type: "string" },
      responsavel: { type: "string" }, limite: { type: "integer", description: "Padrão 20, máx 50" } } } },
  { name: "crm_lead", rpc: "ler", alvo: "lead",
    description: "Ficha de um lead: dados, últimas 15 interações, histórico de etapas, tarefas e sugestões pendentes.",
    inputSchema: { type: "object", required: ["unidade", "lead_id"], properties: { unidade: U, lead_id: { type: "string" } } } },
  { name: "crm_funil", rpc: "ler", alvo: "funil",
    description: "Números do funil no período: entradas por origem, matrículas (e validadas) por consultor, perdas por motivo, ativos por etapa e por consultor hoje.",
    inputSchema: { type: "object", required: ["unidade"], properties: { unidade: U, de: D("Início; padrão dia 1 do mês"), ate: D("Fim; padrão hoje") } } },
  { name: "crm_demandas", rpc: "ler", alvo: "demandas",
    description: "Demandas internas da unidade. Padrão: abertas (pendente/andamento) em que o usuário é responsável ou autor. escopo=todas mostra a unidade inteira (só admin).",
    inputSchema: { type: "object", required: ["unidade"], properties: {
      unidade: U, status: { type: "string", enum: ["pendente", "andamento", "concluida"] },
      escopo: { type: "string", enum: ["minhas", "todas"] } } } },
  { name: "crm_agenda", rpc: "ler", alvo: "agenda",
    description: "Eventos do calendário da unidade no período (padrão: hoje até +7 dias).",
    inputSchema: { type: "object", required: ["unidade"], properties: { unidade: U, de: D("Início"), ate: D("Fim") } } },
  { name: "crm_sugestoes", rpc: "ler", alvo: "sugestoes",
    description: "Sugestões que o Duet já criou na unidade e a situação de cada uma (pendente, aprovada, rejeitada).",
    inputSchema: { type: "object", required: ["unidade"], properties: { unidade: U, status: { type: "string", enum: ["pendente", "aprovada", "rejeitada"] } } } },

  { name: "crm_sugerir_contato", rpc: "sugerir", alvo: "interacao",
    description: "Propõe registrar um contato no histórico do lead (entra no CNA Box ao ser aprovado). Sem próximo contato, a agenda do lead fica vazia ao aprovar. Fica pendente até aprovação no CRM.",
    inputSchema: { type: "object", required: ["unidade", "lead_id", "tipo_contato", "nota"], properties: {
      unidade: U, lead_id: { type: "string" },
      tipo_contato: { type: "string", enum: ["whatsapp", "ligacao", "email", "visita", "reuniao", "nota"] },
      nota: { type: "string", description: "O que aconteceu no contato, com detalhe" },
      efetivo: { type: "boolean", description: "false = tentativa sem retorno (padrão true)" },
      motivo_nao_efetivo: { type: "string" },
      proximo_contato: D("Próximo contato, hoje ou futuro"),
      proximo_contato_hora: { type: "string", description: "HH:MM, obrigatório com proximo_contato" },
      proximo_canal: { type: "string", enum: ["whatsapp", "ligacao", "email", "visita", "reuniao", "teste_nivel", "experimental"] },
      motivo_repique: { type: "string", enum: ["vai_pesquisar", "sem_tempo", "desempregado", "nao_quer_agora"] },
      motivo: { type: "string", description: "Por que o Duet está sugerindo (aparece para quem aprova)" } } } },
  { name: "crm_sugerir_reagendamento", rpc: "sugerir", alvo: "reagendar",
    description: "Propõe mudar o próximo atendimento de um lead. Fica pendente até aprovação no CRM.",
    inputSchema: { type: "object", required: ["unidade", "lead_id", "data", "hora"], properties: {
      unidade: U, lead_id: { type: "string" }, data: D("Nova data"), hora: { type: "string", description: "HH:MM" },
      canal: { type: "string", enum: ["whatsapp", "ligacao", "email", "visita", "reuniao", "teste_nivel", "experimental"] },
      motivo: { type: "string" } } } },
  { name: "crm_sugerir_etapa", rpc: "sugerir", alvo: "etapa",
    description: "Propõe mover o lead de etapa. Permitido: contato_feito, respondeu, negociacao (exige nome do aluno e nível na ficha), perdido (exige motivo_perda), aguardando_271. Experimental e matrícula fechada só pelo CRM. Fica pendente até aprovação.",
    inputSchema: { type: "object", required: ["unidade", "lead_id", "etapa"], properties: {
      unidade: U, lead_id: { type: "string" },
      etapa: { type: "string", enum: ["contato_feito", "respondeu", "negociacao", "perdido", "aguardando_271"] },
      motivo_perda: { type: "string", enum: ["Sem retorno", "Contato inválido", "Preço", "Sem turma disponível", "Fora da região", "Só robótica", "Outro"] },
      motivo: { type: "string" } } } },
  { name: "crm_sugerir_demanda", rpc: "sugerir", alvo: "demanda",
    description: "Propõe criar uma demanda interna para pessoas da equipe da unidade (nome exato). Sem responsáveis, fica para o próprio usuário. Fica pendente até aprovação.",
    inputSchema: { type: "object", required: ["unidade", "titulo"], properties: {
      unidade: U, titulo: { type: "string" }, descricao: { type: "string" },
      prioridade: { type: "string", enum: ["alta", "media", "baixa"] }, prazo: D("Prazo"),
      responsaveis: { type: "array", items: { type: "string" } }, motivo: { type: "string" } } } },
];
for (const t of TOOLS) {
  t.annotations = t.rpc === "ler"
    ? { readOnlyHint: true, openWorldHint: false }
    : { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
}

async function rpc(nome: string, args: Record<string, unknown>) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`rpc ${nome} ${r.status}: ${txt.slice(0, 300)}`);
  return txt ? JSON.parse(txt) : null;
}

async function sha256(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status, headers: { ...CORS, "Content-Type": "application/json", ...extra },
  });
}
const ok = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });
const erro = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function tratar(msg: any, conexao: string) {
  const id = msg?.id;
  const metodo = msg?.method;
  if (msg?.jsonrpc !== "2.0" || typeof metodo !== "string") return erro(id, -32600, "Invalid Request");
  if (id === undefined) return null; // notificação (ex.: notifications/initialized)

  if (metodo === "initialize") {
    const pedida = msg.params?.protocolVersion;
    return ok(id, {
      protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[0],
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "crm-cna", title: "CRM CNA", version: "1.0.0" },
      instructions: INSTRUCOES,
    });
  }
  if (metodo === "ping") return ok(id, {});
  if (metodo === "tools/list") {
    return ok(id, { tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations })) });
  }
  if (metodo === "tools/call") {
    const t = TOOLS.find((x) => x.name === msg.params?.name);
    if (!t) return erro(id, -32602, `Ferramenta desconhecida: ${msg.params?.name}`);
    const args = (msg.params?.arguments && typeof msg.params.arguments === "object") ? msg.params.arguments : {};
    try {
      const r = t.rpc === "ler"
        ? await rpc("crm_duet_ler", { p_conexao: conexao, p_ferramenta: t.alvo, p_args: args })
        : await rpc("crm_duet_sugerir", { p_conexao: conexao, p_args: { ...args, tipo: t.alvo } });
      const falhou = r && typeof r === "object" && "erro" in r;
      return ok(id, { content: [{ type: "text", text: JSON.stringify(r) }], isError: !!falhou });
    } catch (e) {
      console.error("tools/call", t.name, String(e));
      return ok(id, { content: [{ type: "text", text: "Falha interna ao consultar o CRM. Tente de novo." }], isError: true });
    }
  }
  if (metodo === "resources/list") return ok(id, { resources: [] });
  if (metodo === "prompts/list") return ok(id, { prompts: [] });
  return erro(id, -32601, `Método não suportado: ${metodo}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  const token = new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";
  if (!/^[0-9a-f]{64}$/.test(token)) return json({ erro: "nao_encontrado" }, 404);
  const auth = await rpc("crm_duet_auth", { p_hash: await sha256(token) }).catch(() => null);
  if (!auth?.conexao_id) return json({ erro: "conexao_invalida" }, 401);

  if (req.method === "GET") return json({ erro: "use POST" }, 405, { Allow: "POST" });
  if (req.method === "DELETE") return json(null, 204);
  if (req.method !== "POST") return json({ erro: "metodo" }, 405, { Allow: "POST" });

  let corpo: any;
  try { corpo = await req.json(); } catch { return json(erro(null, -32700, "Parse error"), 400); }

  if (Array.isArray(corpo)) {
    const rs = (await Promise.all(corpo.map((m) => tratar(m, auth.conexao_id)))).filter((x) => x !== null);
    return rs.length ? json(rs) : json(null, 202);
  }
  const r = await tratar(corpo, auth.conexao_id);
  return r === null ? json(null, 202) : json(r);
});
