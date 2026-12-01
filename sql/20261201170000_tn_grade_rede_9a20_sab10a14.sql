-- Carga de DADO (so DML), aplicada em 01/12/2026 via execute_sql, com aprovacao do Pedro.
-- Base gpnwmsnayrqjcmhqrtpx (CRM CNA). Unidades: taquara, queimados, jardim-america.
-- Grade do teste de nivel: TODOS que aplicam (crm_configs.tn_aplicadores da unidade)
-- ficam com seg a sex 09h-20h e sab 10h-14h, blocos de 30 min, presencial ou online.
-- O horario vai "prendendo" conforme os testes sao marcados (crm_tn_disponibilidade
-- tira o slot ocupado daquela pessoa). Apagou as 11 faixas antigas: 6 da Izabelle
-- (taquara) e 5 da "Equipe" (jardim-america). Testes ja marcados nao foram tocados.
-- Resultado: taquara Pedro/Izabelle/Marianna, queimados Pedro/Danielle Borgate,
-- jardim-america Pedro; 6 faixas cada.
begin;
delete from crm_tn_grade where id in (
 '8d78b3c8-3b88-43d9-b06b-f78265886e56','8fa7660d-1f88-4af7-bb4d-01d808cda3d8','8491d38a-2608-4049-a271-fdad819f8175','871bf023-cdb2-41d1-a5ad-4ee50bd4e653','5cfd31c2-237f-4387-b120-54a6c40b7c60',
 '9aa9d5cd-d4db-420a-931a-44785e9d8f77','38cf16a2-05e0-4a96-9aa9-e0143278cdb2','92377d82-901d-4f91-96aa-bcd3cf7352ac','e420fec6-50e0-4818-a84c-daa7a4ea8f21','6beb8cb3-00ff-44ae-82f0-abe01e29170a','c743da43-b4ca-4df7-a808-64f38d376274');
insert into crm_tn_grade(unidade,dia_semana,hora_inicio,hora_fim,duracao_min,modalidade,aplicador,vigencia_inicio,ativo)
select c.unidade, d.dia, d.hi, d.hf, 30, 'ambas', u.nome, (now() at time zone 'America/Sao_Paulo')::date, true
from crm_configs c
cross join lateral jsonb_array_elements_text(c.valor::jsonb) e(email)
join crm_usuarios u on lower(u.email)=lower(e.email)
cross join (values (1,time '09:00',time '20:00'),(2,'09:00','20:00'),(3,'09:00','20:00'),(4,'09:00','20:00'),(5,'09:00','20:00'),(6,'10:00','14:00')) d(dia,hi,hf)
where c.chave='tn_aplicadores';
commit;
