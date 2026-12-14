-- Pesquisa: mede a identificacao (14/12/2026). achou_wa: o WhatsApp digitado achou aluno na base (null = antes desta medicao).
-- cpf_falhas: buscas por CPF sem resultado. Gravado pela Edge Function pesq-identificar (service_role).
alter table public.pesq_respostas add column if not exists achou_wa boolean,
  add column if not exists cpf_falhas smallint not null default 0;

create or replace function public.pesq_srv_identificacao(p_id uuid, p_achou_wa boolean default null, p_cpf_falhou boolean default false)
returns void language sql security definer set search_path = public as $$
  update pesq_respostas set achou_wa = coalesce(p_achou_wa, achou_wa),
         cpf_falhas = cpf_falhas + case when p_cpf_falhou then 1 else 0 end
   where id = p_id
$$;
revoke all on function public.pesq_srv_identificacao(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.pesq_srv_identificacao(uuid, boolean, boolean) to service_role;
notify pgrst, 'reload schema';