-- CNA Race: modulo de permissao e desafios de dezembro/2026 (so DML, rede)
-- Aplicado em 02/12/2026 pelo Supabase MCP (execute_sql), base gpnwmsnayrqjcmhqrtpx.
-- Desafios definidos pelo Pedro em 02/12/2026.
insert into crm_modulos (modulo,nome,grupo,ordem) select 'race','CNA Race','Comercial',46 where not exists (select 1 from crm_modulos where modulo='race') returning *;
insert into crm_race_desafios (competencia,tipo,titulo,descricao,unidades,premio_rs,premio_base,ordem,criado_por)
select * from (values
 (date '2026-12-01','duelo_escolas','Taquara x Queimados','A escola que fizer mais matrículas no mês: cada consultor ganha o bônus',array['taquara','queimados'],50.00,'por_consultor',1,'24716c7c-b622-4708-a758-9d69697c779e'::uuid),
 (date '2026-12-01','melhor_por_escola','Melhor de cada escola','O consultor com mais matrículas em cada escola ganha o bônus',array['taquara','queimados','jardim-america'],100.00,'vencedor',2,'24716c7c-b622-4708-a758-9d69697c779e'::uuid)
) v where not exists (select 1 from crm_race_desafios where competencia=date '2026-12-01');
