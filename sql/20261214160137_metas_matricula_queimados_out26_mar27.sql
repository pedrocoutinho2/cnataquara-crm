-- Carga de dado · unidade queimados · base CRM gpnwmsnayrqjcmhqrtpx
-- Metas de matrícula Out/2026 a Mar/2027, informadas por Pedro em 14/12/2026
do $$
declare v_per uuid; v_ind uuid;
begin
  if exists (select 1 from crm_metas_periodo where unidade='queimados' and inicio='2026-10-01') then
    raise exception 'periodo Out/2026 a Mar/2027 ja existe em queimados';
  end if;

  insert into crm_metas_periodo (inicio, fim, status, atualizado_por, unidade)
  values ('2026-10-01','2027-03-31','ativa','Pedro','queimados')
  returning id into v_per;

  insert into crm_metas_indicador (periodo_id, indicador, obs, unidade)
  values (v_per, 'matricula',
    'Faixas e metas mensais informadas por Pedro em 14/12/2026. Metas mensais Out 10, Nov 9, Dez 5, Jan 29, Fev 25, Mar 18 (soma 96). Realizado de Out (9) e Nov (13) por ajuste manual: o CRM nao tinha esses fechamentos.',
    'queimados')
  returning id into v_ind;

  insert into crm_metas_faixa (indicador_id, nivel, alvo, regra, valor_rs, unidade) values
    (v_ind, 1,  70, 'faixa 70 a 85',  350,  'queimados'),
    (v_ind, 2,  86, 'faixa 86 a 95',  450,  'queimados'),
    (v_ind, 3,  96, 'faixa 96 a 100', 800,  'queimados'),
    (v_ind, 4, 100, '100 ou mais',    1000, 'queimados');

  insert into crm_metas_mes (periodo_id, mes, ritmo_1, ritmo_ult, ajuste, unidade) values
    (v_per, '2026-10-01', 10, 10,    9, 'queimados'),
    (v_per, '2026-11-01',  9,  9,   13, 'queimados'),
    (v_per, '2026-12-01',  5,  5, null, 'queimados'),
    (v_per, '2027-01-01', 29, 29, null, 'queimados'),
    (v_per, '2027-02-01', 25, 25, null, 'queimados'),
    (v_per, '2027-03-01', 18, 18, null, 'queimados');
end $$;
notify pgrst, 'reload schema';