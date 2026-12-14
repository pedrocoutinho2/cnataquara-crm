-- Ajuste de dado · unidade queimados · base CRM gpnwmsnayrqjcmhqrtpx
-- Meta 4 de matrícula Out/2026 a Mar/2027 começa em 101 (Pedro, 14/12/2026)
update crm_metas_faixa f
   set alvo = 101, regra = '101 ou mais'
  from crm_metas_indicador i
  join crm_metas_periodo p on p.id = i.periodo_id
 where f.indicador_id = i.id
   and f.unidade = 'queimados'
   and i.indicador = 'matricula'
   and p.inicio = '2026-10-01'
   and f.nivel = 4;
notify pgrst, 'reload schema';