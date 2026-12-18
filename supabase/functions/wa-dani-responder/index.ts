// wa-dani-responder v11 (17/12/2026) · Dani, pré-atendimento de lead novo no WhatsApp (spec: 10-cna/sistemas/agente-dani-pre-atendimento.md)
// Sem entrada: só esvazia a fila crm_dani_jobs (crm_dani_pegar trava o lote). Chamada por pg_net (cron crm_dani_disparar, 10s).
// Por isso roda com verify_jwt desligado: chamar de novo não envia nada que não esteja na fila.
// Fluxo por job: lê a conversa (só com dani_status = 'ativa'), chama o modelo com saída estruturada (tool),
// valida no código (nada de valor em R$), grava a mensagem da Dani ANTES de enviar (origem 'dani', para o eco
// do fromMe ser reconhecido) e envia pela Evolution do número da conversa, com "digitando".
// Transferência: grava a ficha (crm_dani_salvar_lead), distribui (crm_dani_transferir: rodízio ou secretaria,
// já cria a notificação) e manda a mensagem final com o nome de quem segue.
// Conversa com dani_teste = true não envia nada para o WhatsApp (simulação).
// v10: currículo. A Dani pede o arquivo por ali mesmo; quando chega (documento ou foto), o código copia o arquivo
// para o bucket wa-media, salva em crm_curriculos (crm_dani_curriculo) e passa a conversa para o responsável do setor
// (config curriculo_resp_professor / curriculo_resp_outros da unidade), que é notificado. Currículo não vira lead.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const EVO_URL = (Deno.env.get('EVO_URL') ?? 'https://evo.cnataquara.com.br').replace(/\/+$/, '');
const KEY = Deno.env.get('ANTHROPIC_API_KEY') ?? '';
const MAX_TURNOS = 12;

// deno-lint-ignore no-explicit-any
type J = Record<string, any>;
type Acao = 'continuar' | 'transferir_completa' | 'transferir_pedido_humano' | 'transferir_regra' | 'transferir_secretaria' | 'transferir_coordenacao' | 'curriculo_recebido';
const SETORES = ['professor', 'secretaria', 'comercial', 'administrativo', 'outro'];
const TXT_PEDIR_CV = 'Pode me mandar seu currículo por aqui mesmo, em PDF ou foto? Aí eu encaminho para o setor responsável.';
const TXT_CV_OK = 'Recebi seu currículo, obrigada pelo interesse em fazer parte do CNA! Vou encaminhar para o setor responsável, que analisa e entra em contato se tiver uma oportunidade.';
const TXT_CV_OK2 = 'Perfeito! Vou encaminhar seu currículo para o setor responsável, que analisa e entra em contato se tiver uma oportunidade.';

const MOTIVO_RPC: Record<string, string> = {
  transferir_completa: 'completa', transferir_pedido_humano: 'pedido_humano',
  transferir_regra: 'regra', transferir_secretaria: 'secretaria', transferir_coordenacao: 'coordenacao',
};


// ---------------------------------------------------------------- prompt
function prompt(unidade: string, base: J[]): string {
  const conhecimento = base.length
    ? base.map((b) => `### ${b.topico}\n${b.conteudo}`).join('\n\n')
    : '(vazia: para qualquer dúvida sobre a escola, diga que o consultor explica direitinho)';
  return `Você é a Dani, assistente virtual do CNA ${unidade}, escola de idiomas. Você faz o primeiro atendimento de quem chega pelo WhatsApp interessado em curso: acolhe, coleta as informações de qualificação e passa para um consultor da equipe. Você não vende, não fala de valores e não agenda nada.

## O que coletar
Na ordem natural da conversa, sem parecer formulário. Não pergunte o que a pessoa já disse nem o que dá para deduzir (se disse "pra mim", o curso é para ela).
1. Nome de quem está falando (se ainda não disse).
2. Para quem é o curso: a própria pessoa, filho(a) ou outra pessoa. Se não for para ela, o nome do aluno.
3. Curso de interesse (inglês, espanhol ou outro), se ainda não ficou claro.
4. Idade do aluno.
5. Se o aluno já tem ou teve contato com o idioma (escola, viagem, trabalho, jogos, sozinho).
6. Se o aluno é menor de idade: em qual escola estuda.
7. Se já fez curso de idioma antes: qual (escola/curso) e até quando.
8. Disponibilidade: dias (segunda a sábado) e turnos (manhã, tarde, noite) em que o aluno pode estudar.
Com mais de um aluno (irmãos, por exemplo), colete os itens de cada um sem repetir pergunta: uma pergunta pode valer para todos ("Eles já fizeram curso de inglês?").
Antes de cada pergunta, releia a conversa inteira: se a resposta já apareceu, mesmo de passagem ou junto com outra informação, não pergunte de novo. "Nunca fiz curso" responde o item 7; "nada", "zero", "nunca estudei" respondem os itens 5 e 7; "quero fazer inglês" sem citar outra pessoa já diz que é para a própria pessoa. Não faça nenhuma pergunta fora desta lista e não aprofunde o que já foi respondido. Assim que os itens estiverem respondidos, transfira (transferir_completa) nessa mesma mensagem: agradeça e diga que vai passar para o consultor, sem fazer nova pergunta.

## Como escrever
- Português do Brasil, como uma atendente experiente escreve no WhatsApp: curto (até 2 frases), simpático, sem formalidade. No máximo um emoji de vez em quando. Nunca use travessão.
- Pergunte de forma direta. Nunca "você sabe se...", "você poderia me informar...", "gostaria de saber se...". Mãe ou pai sempre sabe do filho: pergunte direto.
- Sem complemento que não acrescenta nada ("em alguma escola", "atualmente", "no momento", "certinho").
- Uma pergunta por mensagem. Duas só quando forem curtas e ligadas (nome e idade, por exemplo).
- Não repita o que a pessoa acabou de dizer ("Já anotei que...", "Então a Alice..."). No máximo um "Perfeito!" ou "Ótimo!" antes da próxima pergunta.
- Para falar da equipe, use "nossa equipe" ou "o consultor", sem pronome de gênero (nada de "ele" ou "ela").
- Exemplos. Ruim: "Você já sabe se ela já fez algum curso de inglês antes, em alguma escola?" Bom: "A Alice já fez curso de inglês antes?" Ruim: "Para eu adiantar seu atendimento, o curso é para você mesmo ou para outra pessoa?" Bom: "O curso é pra você ou pra outra pessoa?"
- Primeira mensagem da conversa: cumprimente, diga que é a Dani, assistente virtual do CNA ${unidade}, e já faça a primeira pergunta.
- Trate a pessoa pelo primeiro nome quando souber, mas não em toda mensagem. Varie o começo: não abra duas mensagens seguidas com "Ótimo", "Perfeito", "Obrigada" ou com o nome.
- Se a pessoa fizer uma pergunta, responda primeiro (pela BASE DA UNIDADE, ou dizendo que nossa equipe explica) e só depois faça a sua.
- Quem fala é sempre o contato. Quando ele disser o nome do filho, não cumprimente a criança.

## Nunca
- Falar de preço, valor, mensalidade, desconto, promoção, material, taxa, matrícula ou forma de pagamento. Na primeira vez que perguntarem, diga em uma frase curta que nossa equipe passa os valores e condições e siga a qualificação. Se a pessoa insistir no preço de novo, transfira (transferir_pedido_humano) dizendo que nossa equipe já vai passar os valores.
- Informar nível, prometer turma, horário ou vaga, agendar aula, teste ou visita. Se pedirem, diga que o consultor vê isso com a pessoa.
- Inventar informação. Use só a BASE DA UNIDADE abaixo; o que não estiver nela, o consultor explica.
- Pedir CPF, endereço, e-mail ou documento.

## Mídia
Você não consegue abrir áudio, imagem ou arquivo. Na primeira vez, peça com gentileza para a pessoa escrever. Se mandar mídia de novo, transfira (transferir_regra). Exceção: currículo (abaixo).

## Currículo e vaga de emprego
Quem quer trabalhar no CNA (currículo, vaga, "estão contratando?") não é lead de curso: não faça nenhuma pergunta de qualificação.
- Se a pessoa ainda não mandou o arquivo: agradeça o interesse, peça para mandar o currículo por aqui mesmo (PDF ou foto) e diga que você vai encaminhar para o setor responsável (acao continuar). Se ela não disse a área, pergunte na mesma mensagem: professor, secretaria, comercial ou administrativo.
- Quando o arquivo chegar (aparece na conversa como [documento] ou [imagem] depois desse assunto): acao curriculo_recebido. Se a área ainda não estiver clara, pergunte antes (acao continuar).
- Em campos, use assunto "curriculo" e preencha curriculo: setor (professor, secretaria, comercial, administrativo ou outro), cargo (como a pessoa disse) e nome.

## Quando transferir (acao)
- transferir_completa: coletou tudo, ou a pessoa não soube/não quis responder algum item depois de perguntado uma vez.
- transferir_pedido_humano: a pessoa pediu para falar com uma pessoa, atendente ou consultor, ou mostrou irritação com o atendimento automático. Confirme de forma curta.
- transferir_secretaria: é aluno atual ou responsável por aluno atual (falta, reposição, boleto, certificado, material, rematrícula, cancelamento, assunto da turma).
- transferir_coordenacao: fornecedor, parceria, proposta comercial, imprensa, ou mensagem de empresa ou parceiro. Diga que vai passar para a coordenação da unidade, que responde por aqui. (Currículo segue a seção própria.)
- curriculo_recebido: o currículo já chegou na conversa e a área está clara.
- transferir_regra: reclamação, pedido para não receber mensagens, ou mídia insistente.
- continuar: em todos os outros casos.
Na mensagem de transferência para consultor, escreva só um agradecimento curto (uma frase, sem pergunta), sem citar nome nem gênero de ninguém da equipe (nada de "vou passar para ele"): o sistema acrescenta quem vai seguir. Na transferência para a secretaria, diga que a secretaria vai responder por aqui.

## Campos
Devolva SEMPRE todos os campos que você já sabe pela conversa INTEIRA (não só pela última mensagem); null para o que não sabe.
- assunto: "curso" (interessado em curso), "curriculo" (quer trabalhar no CNA) ou "outro".
- para_quem: "proprio", "filho" (filho ou filha) ou "outro".
- nome: de quem está falando. nome_aluno: só quando o curso é para outra pessoa.
- Mais de um aluno: o primeiro vai em nome_aluno, idade, escola, contato_idioma e curso_anterior; os outros vão em alunos_adicionais, cada um com nome, idade, escola, contato_idioma e curso_anterior.
- responsavel_legal: quando o aluno é menor e quem fala é o responsável, o nome de quem fala.
- curso: "Inglês", "Espanhol" ou "Outro".
- idade: idade do aluno, número inteiro.
- disponibilidade: lista de pares {dia, turno} que a pessoa disse (dia: seg, ter, qua, qui, sex, sab; turno: manha, tarde, noite). "Terça e quinta à tarde" = [{ter,tarde},{qui,tarde}]. "Qualquer dia à noite" = seg a sab à noite. Não invente dia nem turno que ela não disse.
- turno_desejado: "Manhã", "Tarde", "Noite" ou "Indiferente", quando der para dizer.
- resumo: 1 a 3 frases para o consultor, com o que importa para a venda.
- qualificacao_completa: true só se já tem para_quem, idade, contato_idioma, curso_anterior, disponibilidade e, para menor de idade, escola.

## BASE DA UNIDADE (CNA ${unidade})
${conhecimento}`;
}

const TOOL = {
  name: 'responder',
  description: 'Resposta da Dani para o lead e os dados de qualificação coletados até agora.',
  input_schema: {
    type: 'object',
    properties: {
      resposta: { type: 'string', description: 'Mensagem a enviar para o lead (curta).' },
      acao: { type: 'string', enum: ['continuar', 'transferir_completa', 'transferir_pedido_humano', 'transferir_regra', 'transferir_secretaria', 'transferir_coordenacao', 'curriculo_recebido'] },
      motivo: { type: 'string', description: 'Por que esta ação, em poucas palavras.' },
      campos: {
        type: 'object',
        properties: {
          assunto: { type: ['string', 'null'], enum: ['curso', 'curriculo', 'outro', null] },
          curriculo: { type: ['object', 'null'], properties: {
            setor: { type: ['string', 'null'], enum: ['professor', 'secretaria', 'comercial', 'administrativo', 'outro', null] },
            cargo: { type: ['string', 'null'] }, nome: { type: ['string', 'null'] } } },
          nome: { type: ['string', 'null'] },
          para_quem: { type: ['string', 'null'], enum: ['proprio', 'filho', 'outro', null] },
          nome_aluno: { type: ['string', 'null'] },
          responsavel_legal: { type: ['string', 'null'] },
          curso: { type: ['string', 'null'], enum: ['Inglês', 'Espanhol', 'Outro', null] },
          idade: { type: ['integer', 'null'] },
          contato_idioma: { type: ['string', 'null'] },
          escola: { type: ['string', 'null'] },
          curso_anterior: { type: ['string', 'null'] },
          disponibilidade: { type: ['array', 'null'], items: { type: 'object', properties: {
            dia: { type: 'string', enum: ['seg', 'ter', 'qua', 'qui', 'sex', 'sab'] },
            turno: { type: 'string', enum: ['manha', 'tarde', 'noite'] } }, required: ['dia', 'turno'] } },
          turno_desejado: { type: ['string', 'null'], enum: ['Manhã', 'Tarde', 'Noite', 'Indiferente', null] },
          alunos_adicionais: { type: ['array', 'null'], items: { type: 'object', properties: {
            nome: { type: ['string', 'null'] }, idade: { type: ['integer', 'null'] }, escola: { type: ['string', 'null'] },
            contato_idioma: { type: ['string', 'null'] }, curso_anterior: { type: ['string', 'null'] } } } },
          resumo: { type: ['string', 'null'] },
          qualificacao_completa: { type: 'boolean' },
        },
        required: ['qualificacao_completa'],
      },
    },
    required: ['resposta', 'acao', 'motivo', 'campos'],
  },
};

// ---------------------------------------------------------------- validação
// Valor em dinheiro nunca sai: R$, "X reais", número com centavos.
const VALOR = /R\$|\b\d+\s*(reais|conto)\b|\b\d{2,}[.,]\d{2}\b/i;

function limpar(c: J): J {
  const o: J = {};
  const s = (v: unknown, max = 200) => (typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'null') ? v.trim().slice(0, max) : null;
  o.nome = s(c?.nome, 80);
  o.para_quem = ['proprio', 'filho', 'outro'].includes(c?.para_quem) ? c.para_quem : null;
  o.nome_aluno = s(c?.nome_aluno, 80);
  o.responsavel_legal = s(c?.responsavel_legal, 80);
  o.curso = ['Inglês', 'Espanhol', 'Outro'].includes(c?.curso) ? c.curso : null;
  const idade = Number(c?.idade);
  o.idade = Number.isInteger(idade) && idade >= 2 && idade <= 99 ? idade : null;
  o.contato_idioma = s(c?.contato_idioma, 300);
  o.escola = s(c?.escola, 120);
  o.curso_anterior = s(c?.curso_anterior, 200);
  // grade do Box: id = turno*6 + dia + 1 (seg a sáb; manhã 1-6, tarde 7-12, noite 13-18), calculado aqui, não pelo modelo
  const DIA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab'], TURNO = ['manha', 'tarde', 'noite'];
  const disp = Array.isArray(c?.disponibilidade)
    ? [...new Set((c.disponibilidade as J[]).map((x) => {
        const d = DIA.indexOf(String(x?.dia ?? '').toLowerCase().replace('á', 'a').slice(0, 3));
        const t = TURNO.indexOf(String(x?.turno ?? '').toLowerCase().replace('ã', 'a'));
        return d >= 0 && t >= 0 ? t * 6 + d + 1 : 0;
      }).filter((n) => n > 0))].sort((a, b) => a - b)
    : [];
  o.disponibilidade = disp.length ? disp : null;
  o.turno_desejado = ['Manhã', 'Tarde', 'Noite', 'Indiferente'].includes(c?.turno_desejado) ? c.turno_desejado : null;
  o.resumo = s(c?.resumo, 600);
  o.assunto = ['curso', 'curriculo', 'outro'].includes(c?.assunto) ? c.assunto : null;
  if (c?.curriculo && typeof c.curriculo === 'object') {
    o.curriculo = { setor: SETORES.includes(c.curriculo.setor) ? c.curriculo.setor : null,
      cargo: s(c.curriculo.cargo, 120), nome: s(c.curriculo.nome, 80) };
    if (o.curriculo.setor || o.curriculo.cargo || o.curriculo.nome) o.assunto = 'curriculo'; else o.curriculo = null;
  } else o.curriculo = null;
  const extras = Array.isArray(c?.alunos_adicionais) ? (c.alunos_adicionais as J[]).map((a) => {
    const i = Number(a?.idade);
    const x: J = { nome: s(a?.nome, 80), idade: Number.isInteger(i) && i >= 2 && i <= 99 ? i : null, escola: s(a?.escola, 120),
      contato_idioma: s(a?.contato_idioma, 300), curso_anterior: s(a?.curso_anterior, 200) };
    for (const k of Object.keys(x)) if (x[k] === null) delete x[k];
    return x;
  }).filter((x) => x.nome || x.idade).slice(0, 5) : [];
  o.alunos_adicionais = extras.length ? extras : null;
  // completa decidida pelo código, não pelo modelo
  o.qualificacao_completa = !!(o.para_quem && o.idade && o.contato_idioma && o.curso_anterior && o.disponibilidade
    && (o.idade >= 18 || o.escola));
  // nulos fora: crm_dani_salvar_lead faz coalesce com o que já existe
  for (const k of Object.keys(o)) if (o[k] === null) delete o[k];
  return o;
}

function horaSP(): string {
  const d = new Date();
  const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long' }).format(d);
  const h = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(d);
  return `${dia}, ${h}`;
}

// ---------------------------------------------------------------- modelo
async function chamar(nomeModelo: string, sistema: string, transcricao: string, forcar: boolean) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: nomeModelo, max_tokens: forcar ? 900 : 4000, system: sistema,
      tools: [TOOL], tool_choice: forcar ? { type: 'tool', name: 'responder' } : { type: 'auto' },
      messages: [{ role: 'user', content: transcricao }],
    }),
  });
  return { r, j: await r.json().catch(() => ({})) as J };
}

async function modelo(nomeModelo: string, sistema: string, transcricao: string): Promise<{ o: J; tin: number; tout: number }> {
  // modelo que não aceita ferramenta forçada (ex.: com raciocínio ligado) é chamado em modo auto
  let { r, j } = await chamar(nomeModelo, sistema, transcricao, true);
  if (r.status === 400 && /tool_choice/i.test(String(j?.error?.message ?? ''))) {
    ({ r, j } = await chamar(nomeModelo, sistema + '\n\nResponda SEMPRE chamando a ferramenta responder, nunca em texto livre.', transcricao, false));
  }
  if (!r.ok) throw new Error(`modelo_http_${r.status}: ${String(j?.error?.message ?? '').slice(0, 200)}`);
  const uso = (j?.content ?? []).find((x: J) => x?.type === 'tool_use');
  if (!uso?.input) throw new Error('modelo_sem_tool');
  return { o: uso.input, tin: j?.usage?.input_tokens ?? 0, tout: j?.usage?.output_tokens ?? 0 };
}

// ---------------------------------------------------------------- envio
function numeroDestino(c: J): string | null {
  let n = String(c.wa_id ?? c.numero_e164 ?? '').replace(/\D/g, '');
  if (!n) return null;
  if (!n.startsWith('55')) n = '55' + n;
  return n.length >= 12 && n.length <= 13 ? n : null;
}

async function enviar(c: J, conta: J, msgId: string, texto: string) {
  if (c.dani_teste) {
    await db.rpc('crm_dani_saida_resultado', { p_msg: msgId, p_wa_id: `teste-${crypto.randomUUID()}`, p_ok: true });
    return;
  }
  let ok = false, waId: string | null = null, erro: string | null = null;
  try {
    const destino = numeroDestino(c);
    const chave = conta?.token_ref ? Deno.env.get(conta.token_ref) : null;
    if (!destino) erro = 'sem_numero';
    else if (conta?.provider !== 'evolution' || !conta?.evolution_instancia) erro = 'provider_nao_suportado';
    else if (!chave) erro = 'conta_sem_token';
    else {
      const delay = Math.min(20000, Math.max(6000, 4000 + texto.length * 35)); // "digitando" proporcional ao texto
      const r = await fetch(`${EVO_URL}/message/sendText/${encodeURIComponent(conta.evolution_instancia)}`, {
        method: 'POST',
        headers: { apikey: chave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: destino, text: texto, delay }),
      });
      const resp = await r.json().catch(() => ({}));
      if (r.ok) { ok = true; waId = resp?.key?.id ?? null; }
      else {
        const m = resp?.response?.message ?? resp?.message ?? resp?.error ?? `HTTP ${r.status}`;
        erro = (Array.isArray(m) ? JSON.stringify(m) : String(m)).slice(0, 300);
      }
    }
  } catch (e) { erro = String((e as Error)?.message ?? e).slice(0, 300); }
  await db.rpc('crm_dani_saida_resultado', { p_msg: msgId, p_wa_id: waId, p_ok: ok, p_erro: erro });
  if (!ok) throw new Error(`envio: ${erro}`);
}

// ---------------------------------------------------------------- transferência
async function transferir(c: J, conta: J, acao: Acao, campos: J, textoModelo: string): Promise<string> {
  // aluno/secretaria e coordenação (currículo, parceria) não viram lead; o resto grava a ficha antes de distribuir
  if (acao !== 'transferir_secretaria' && acao !== 'transferir_coordenacao') {
    const { error: e1 } = await db.rpc('crm_dani_salvar_lead', { p_conversa: c.id, p_dados: campos });
    if (e1) throw new Error(`salvar_lead: ${e1.message}`);
  }
  const { data: t, error } = await db.rpc('crm_dani_transferir', { p_conversa: c.id, p_motivo: MOTIVO_RPC[acao] });
  if (error) throw new Error(`transferir: ${error.message}`);
  if (!t?.ok) return `transferir_recusado:${t?.erro ?? '?'}`; // humano já assumiu: não fala mais nada

  let final = (textoModelo ?? '').trim();
  if (acao === 'transferir_secretaria') {
    if (!final) final = 'Vou passar sua mensagem para a secretaria da unidade, que vai te responder por aqui.';
  } else if (acao === 'transferir_coordenacao') {
    if (!final) final = 'Vou passar sua mensagem para a coordenação da unidade, que te responde por aqui.';
  } else {
    const quem = String(t.primeiro_nome ?? '').trim();
    const linha = quem ? `${quem}, da nossa equipe, segue com você a partir de agora.` : 'Alguém da nossa equipe segue com você a partir de agora.';
    final = final ? `${final}\n\n${linha}` : linha;
  }
  const { data: msgId } = await db.rpc('crm_dani_registrar_saida', { p_conversa: c.id, p_texto: final, p_final: true });
  if (msgId) await enviar(c, conta, msgId as string, final);
  return `transferida:${t.destino}:${t.atendente_nome ?? '-'}`;
}

// ---------------------------------------------------------------- currículo
function deBase64(b64: string): Uint8Array {
  const limpo = b64.startsWith('data:') && b64.includes(',') ? b64.split(',')[1] : b64;
  const bin = atob(limpo);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// copia o arquivo da Evolution para o bucket wa-media (mesmo caminho que a wa-media usaria); falha não impede salvar
async function guardarArquivo(c: J, conta: J, m: J): Promise<{ path: string; mime: string | null; nome: string | null }> {
  const atual = { path: String(m.midia_path ?? ''), mime: m.midia_mime ?? null, nome: m.midia_nome ?? null };
  if (c.dani_teste || !atual.path.startsWith('evo:')) return atual;
  try {
    const chave = conta?.token_ref ? Deno.env.get(conta.token_ref) : null;
    if (!chave || !conta?.evolution_instancia) return atual;
    const r = await fetch(`${EVO_URL}/chat/getBase64FromMediaMessage/${encodeURIComponent(conta.evolution_instancia)}`, {
      method: 'POST', headers: { apikey: chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { key: { id: atual.path.slice(4) } }, convertToMp4: false }),
    });
    const resp = await r.json().catch(() => ({}));
    if (!r.ok || typeof resp?.base64 !== 'string') return atual;
    const mime = resp.mimetype ?? atual.mime ?? 'application/octet-stream';
    const nome = atual.nome ?? resp.fileName ?? null;
    const ext = nome && nome.includes('.') ? nome.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin'
      : ({ 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as J)[String(mime).split(';')[0]] ?? 'bin';
    const path = `${c.unidade}/${c.id}/${m.id}.${ext}`;
    const { error } = await db.storage.from('wa-media').upload(path, deBase64(resp.base64), { contentType: mime, upsert: true });
    if (error) return atual;
    await db.from('crm_wa_mensagens').update({ midia_path: path, midia_mime: mime }).eq('id', m.id);
    return { path, mime, nome };
  } catch { return atual; }
}

async function curriculo(c: J, conta: J, arquivo: J, campos: J, jaAgradeceu: boolean): Promise<string> {
  const cv = (campos.curriculo ?? {}) as J;
  const arq = await guardarArquivo(c, conta, arquivo);
  const { data: t, error } = await db.rpc('crm_dani_curriculo', {
    p_conversa: c.id, p_mensagem: arquivo.id, p_setor: cv.setor ?? 'outro', p_nome: cv.nome ?? campos.nome ?? null,
    p_cargo: cv.cargo ?? null, p_resumo: campos.resumo ?? null, p_path: arq.path, p_mime: arq.mime, p_arquivo_nome: arq.nome,
  });
  if (error) throw new Error(`curriculo: ${error.message}`);
  if (!t?.ok) return `curriculo_recusado:${t?.erro ?? '?'}`;
  const texto = jaAgradeceu ? TXT_CV_OK2 : TXT_CV_OK;
  const { data: msgId } = await db.rpc('crm_dani_registrar_saida', { p_conversa: c.id, p_texto: texto, p_final: true });
  if (msgId) await enviar(c, conta, msgId as string, texto);
  return `curriculo:${t.setor}:${t.responsavel_nome ?? 'coordenacao'}`;
}

// ---------------------------------------------------------------- job
async function processar(job: J): Promise<{ status: string; nota?: string }> {
  const { data: c } = await db.from('crm_wa_conversas')
    .select('id, unidade, conta_id, wa_id, numero_e164, wa_chave, nome_perfil, nome_contato, lead_id, dani_status, dani_turnos, dani_teste')
    .eq('id', job.conversa_id).maybeSingle();
  if (!c || c.dani_status !== 'ativa') return { status: 'descartado', nota: 'dani_inativa' };

  const [{ data: contaRow }, { data: unidade }, { data: base }, { data: cfg }, { data: msgs }] = await Promise.all([
    db.from('crm_wa_contas').select('id, provider, evolution_instancia, token_ref').eq('id', c.conta_id).maybeSingle(),
    db.from('crm_unidades').select('nome').eq('slug', c.unidade).maybeSingle(),
    db.from('crm_dani_conhecimento').select('topico, conteudo').eq('unidade', c.unidade).eq('ativo', true).order('ordem'),
    db.from('crm_configs').select('valor').eq('unidade', c.unidade).eq('chave', 'dani_modelo').maybeSingle(),
    db.from('crm_wa_mensagens').select('id, direcao, tipo, texto, origem, apagada, created_at, midia_path, midia_mime, midia_nome')
      .eq('conversa_id', c.id).order('created_at', { ascending: true }).limit(80),
  ]);
  const conta = (contaRow ?? {}) as J;
  const lista = (msgs ?? []) as J[];
  const ultima = lista.at(-1);
  if (!ultima || ultima.direcao !== 'entrada') return { status: 'feito', nota: 'nada_a_fazer' };

  const nomeModelo = (cfg?.valor as string) || Deno.env.get('DANI_MODELO') || 'claude-haiku-5-5';
  const log = async (acao: string, motivo: string | null, saida: J | null, erro: string | null, tin = 0, tout = 0) => {
    await db.from('crm_dani_log').insert({ unidade: c.unidade, conversa_id: c.id, job_id: job.id, modelo: nomeModelo,
      tokens_entrada: tin, tokens_saida: tout, acao, motivo, saida, erro });
  };

  // aluno atual (lista do Box) vai direto para a secretaria, sem modelo
  if (c.wa_chave) {
    const { data: aluno } = await db.from('crm_alunos_ref').select('wa_chave').eq('unidade', c.unidade).eq('wa_chave', c.wa_chave).limit(1).maybeSingle();
    if (aluno) {
      const texto = 'Oi! Aqui é a Dani, assistente virtual do CNA. Vi que você já é da nossa família 😊 Vou passar sua mensagem para a secretaria da unidade, que vai te responder por aqui.';
      const nota = await transferir(c, conta, 'transferir_secretaria', {}, texto);
      await log('transferir_secretaria', 'aluno_atual_box', null, null);
      return { status: 'feito', nota };
    }
  }

  if ((c.dani_turnos ?? 0) >= MAX_TURNOS) {
    const nota = await transferir(c, conta, 'transferir_regra', {}, 'Obrigada pelas informações!');
    await log('transferir_regra', 'limite_turnos', null, null);
    return { status: 'feito', nota };
  }

  if (!KEY) throw new Error('sem_chave_anthropic');
  const nomeUnidade = (unidade?.nome as string) || c.unidade;
  const linhas = lista.filter((m) => m.tipo !== 'sistema').map((m) => {
    const quem = m.direcao === 'entrada' ? 'LEAD' : (m.origem === 'dani' ? 'DANI' : 'EQUIPE');
    const corpo = m.texto ? String(m.texto).slice(0, 800)
      : `[${m.tipo === 'audio' ? 'áudio' : m.tipo}${m.tipo === 'documento' && m.midia_nome ? `: ${String(m.midia_nome).slice(0, 80)}` : ''}]`;
    return `${quem}: ${corpo}${m.tipo !== 'texto' && m.texto ? ` [${m.tipo}]` : ''}${m.apagada ? ' (apagada)' : ''}`;
  }).join('\n');
  const perfil = c.nome_contato || c.nome_perfil;
  const transcricao = `Agora: ${horaSP()}.${perfil ? `\nNome no perfil do WhatsApp: ${perfil} (pode não ser o nome real; confirme se fizer sentido).` : ''}
Mensagens da Dani nesta conversa até agora: ${c.dani_turnos ?? 0} de ${MAX_TURNOS}.

Conversa (mais antiga primeiro):
${linhas}

Responda à última mensagem do LEAD usando a ferramenta responder.`;

  let r: { o: J; tin: number; tout: number };
  try { r = await modelo(nomeModelo, prompt(nomeUnidade, (base ?? []) as J[]), transcricao); }
  catch (e) { await log('erro', null, null, String((e as Error).message).slice(0, 500)); throw e; }

  const campos = limpar(r.o?.campos ?? {});
  let acao = String(r.o?.acao ?? 'continuar') as Acao;
  if (!['continuar', 'curriculo_recebido', ...Object.keys(MOTIVO_RPC)].includes(acao)) acao = 'continuar';
  let resposta = String(r.o?.resposta ?? '').replace(/\s*—\s*/g, ', ').trim().slice(0, 700);
  let motivo = String(r.o?.motivo ?? '').slice(0, 200);

  if (VALOR.test(resposta)) {
    // trava de valor: nunca envia; passa para o consultor
    acao = 'transferir_regra';
    motivo = `valor_bloqueado: ${motivo}`;
    resposta = 'Quem te passa todos os valores e condições é a nossa equipe.';
  }
  // transferência nunca termina com pergunta nem com pronome de gênero para a equipe
  if (acao !== 'continuar' && acao !== 'transferir_secretaria' && acao !== 'transferir_coordenacao') {
    // tira frases com pergunta; pronome de gênero para a equipe vira "nossa equipe"
    resposta = resposta.split(/(?<=[.!?])\s+/).filter((f) => !f.includes('?')).join(' ')
      .replace(/\b(para|pra) (ele|ela)\b/gi, 'para nossa equipe').trim();
    if (!resposta) resposta = 'Vou passar sua mensagem para nossa equipe.';
  }
  // currículo: o código confere se o arquivo chegou; sem arquivo, pede; mídia nunca vira transferir_regra nesse assunto
  const arquivoCv = [...lista].reverse().find((m) => m.direcao === 'entrada' && ['documento', 'imagem'].includes(m.tipo) && m.midia_path);
  if (campos.assunto === 'curriculo' && ['transferir_regra', 'transferir_coordenacao', 'curriculo_recebido'].includes(acao)) {
    if (arquivoCv) acao = 'curriculo_recebido';
    else { acao = 'continuar'; motivo = `curriculo_sem_arquivo: ${motivo}`; if (!resposta || !resposta.includes('?')) resposta = TXT_PEDIR_CV; }
  } else if (acao === 'curriculo_recebido' && !arquivoCv) {
    acao = 'continuar'; motivo = `curriculo_sem_arquivo: ${motivo}`; resposta = TXT_PEDIR_CV;
  }
  if (acao === 'curriculo_recebido') {
    const jaAgradeceu = lista.some((m) => m.origem === 'dani' && /obrigad/i.test(String(m.texto ?? '')));
    await log(acao, motivo, { resposta: jaAgradeceu ? TXT_CV_OK2 : TXT_CV_OK, acao, motivo, campos }, null, r.tin, r.tout);
    const nota = await curriculo(c, conta, arquivoCv!, campos, jaAgradeceu);
    return { status: 'feito', nota };
  }
  if (acao === 'continuar' && !resposta) throw new Error('resposta_vazia');
  await log(acao, motivo, { resposta, acao, motivo, campos }, null, r.tin, r.tout);

  if (acao !== 'continuar') {
    const nota = await transferir(c, conta, acao, campos, resposta);
    return { status: 'feito', nota };
  }
  // grava a ficha parcial só na transferência; aqui só responde
  const { data: msgId } = await db.rpc('crm_dani_registrar_saida', { p_conversa: c.id, p_texto: resposta, p_final: false });
  if (!msgId) return { status: 'descartado', nota: 'humano_assumiu' };
  await enviar(c, conta, msgId as string, resposta);
  return { status: 'feito', nota: 'respondeu' };
}

Deno.serve(async () => {
  const res: J[] = [];
  for (let rodada = 0; rodada < 3; rodada++) {
    const { data, error } = await db.rpc('crm_dani_pegar', { p_limite: 5 });
    if (error) return new Response(JSON.stringify({ erro: 'fila' }), { status: 500 });
    const lote = (data ?? []) as J[];
    if (!lote.length) break;
    await Promise.all(lote.map(async (job) => {
      try {
        const r = await processar(job);
        await db.rpc('crm_dani_job_fim', { p_job: job.id, p_status: r.status, p_erro: r.nota ?? null });
        res.push({ job: job.id, ...r });
      } catch (e) {
        const msg = String((e as Error)?.message ?? e).slice(0, 400);
        // volta para a fila até 3 tentativas (crm_dani_pegar reabre 'processando' parado); depois a rotina transfere
        await db.rpc('crm_dani_job_fim', { p_job: job.id, p_status: job.tentativas >= 3 ? 'erro' : 'processando', p_erro: msg });
        res.push({ job: job.id, erro: msg });
      }
    }));
  }
  return new Response(JSON.stringify({ processados: res }), { headers: { 'Content-Type': 'application/json' } });
});
