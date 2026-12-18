-- Dani · base gpnwmsnayrqjcmhqrtpx · rede · conversa de teste não passa pelo rodízio nem ganha dono
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.crm_wa_conversa_atribuir()'::regprocedure);
  n := replace(d, $a$  new.interno_tipo := crm_wa_interno(new.unidade, new.wa_chave);
$a$, $b$  new.interno_tipo := crm_wa_interno(new.unidade, new.wa_chave);
  if coalesce(new.dani_teste, false) then
    new.atendente_id := null; new.atribuicao := 'dani'; return new;   -- simulação da Dani: sem dono, sem rodízio
  end if;
$b$);
  if n = d then raise exception 'ancora atribuir nao encontrada'; end if;
  execute n;
end $do$;
update crm_wa_conversas set atendente_id = null, atribuida_em = null where dani_teste and unidade = 'taquara';
notify pgrst, 'reload schema';