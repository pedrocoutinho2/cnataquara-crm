-- crm_notif_ler devolve o item clicado (tipo, lead, conversa) para o front abrir o lugar certo. Rede.
create or replace function public.crm_notif_ler(p_token uuid, p_id uuid default null, p_lead uuid default null,
                                                p_conversa uuid default null, p_todas boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; v int := 0; it jsonb;
begin
  select * into s from crm_notif_sessao(p_token);
  if p_id is null and p_lead is null and p_conversa is null and not p_todas then
    return jsonb_build_object('ok', true, 'lidas', 0);
  end if;
  update crm_notificacoes n
     set lida_em = coalesce(n.lida_em, now()),
         wa_status = case when n.wa_status = 'aguardando' then 'cancelada' else n.wa_status end
   where n.usuario_id = s.uid and n.unidade = s.unidade and n.lida_em is null
     and (p_todas or n.id = p_id or n.lead_id = p_lead or n.conversa_id = p_conversa);
  get diagnostics v = row_count;
  if p_id is not null then
    select jsonb_build_object('tipo', n.tipo, 'lead_id', n.lead_id, 'conversa_id', n.conversa_id)
      into it from crm_notificacoes n where n.id = p_id and n.usuario_id = s.uid and n.unidade = s.unidade;
    if it->>'tipo' = 'push_teste' then
      perform crm_guia_gravar(s.uid, 'pwa_notificacoes_2026_12', 'teste_recebido', true);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'lidas', v, 'item', it);
end $$;
revoke all on function public.crm_notif_ler(uuid, uuid, uuid, uuid, boolean) from public;
grant execute on function public.crm_notif_ler(uuid, uuid, uuid, uuid, boolean) to anon;
notify pgrst, 'reload schema';