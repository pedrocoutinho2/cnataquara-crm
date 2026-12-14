-- Config por unidade: rodízio de lead novo do WhatsApp sem filtro de horário dos consultores.
alter table crm_unidades add column if not exists wa_rodizio_ignora_horario boolean not null default false;
update crm_unidades set wa_rodizio_ignora_horario = true where slug = 'queimados';

create or replace function public.crm_wa_proximo_agente(p_unidade text) returns uuid
language plpgsql security definer set search_path to 'public' as $function$
declare ag uuid[]; agh uuid[]; ult uuid; i int; prox uuid; v_ignora boolean;
  v_agora time := (now() at time zone 'America/Sao_Paulo')::time;
begin
  select coalesce(wa_rodizio_ignora_horario, false) into v_ignora from crm_unidades where slug = p_unidade;
  select array_agg(a.usuario_id order by a.nome, a.usuario_id),
         array_agg(a.usuario_id order by a.nome, a.usuario_id)
           filter (where coalesce(v_ignora, false) or crm_wa_no_horario(u.hora_inicio, u.hora_fim, v_agora))
    into ag, agh
    from crm_wa_agentes(p_unidade) a join crm_usuarios u on u.id = a.usuario_id
   where a.no_rodizio;
  if ag is null then return null; end if;
  if agh is not null and array_length(agh, 1) > 0 then ag := agh; end if;
  insert into crm_wa_rodizio(unidade) values (p_unidade) on conflict (unidade) do nothing;
  select ultimo_usuario_id into ult from crm_wa_rodizio where unidade = p_unidade for update;
  i := array_position(ag, ult);
  prox := ag[case when i is null or i >= array_length(ag, 1) then 1 else i + 1 end];
  update crm_wa_rodizio set ultimo_usuario_id = prox, atualizado_em = now() where unidade = p_unidade;
  return prox;
end $function$;

notify pgrst, 'reload schema';