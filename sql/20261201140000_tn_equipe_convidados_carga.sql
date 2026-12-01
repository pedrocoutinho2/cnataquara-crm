-- Carga de DADO (so DML), aplicada em 01/12/2026 via execute_sql.
-- Repo publico: os Gmails pessoais estao como placeholder. O valor real esta so no banco.
-- Base gpnwmsnayrqjcmhqrtpx (CRM CNA). Unidades: taquara, queimados, jardim-america.
-- Teste de nivel: quem pode aplicar (e-mail de LOGIN, casamento por e-mail) e quem
-- recebe o convite de TODO teste da unidade para acompanhar. Editavel pela tela
-- Testes de nivel > Grade semanal > "Quem aplica e quem acompanha".
-- Queimados: Matheus entra quando for cadastrado.
insert into crm_configs(unidade,chave,valor,descricao,atualizado_em) values
('taquara','tn_aplicadores','["taquara@cna.com.br","izabelle.taquara@cna.com.br","ped.taquara@cna.com.br"]','Teste de nivel: e-mails de login de quem pode aplicar (JSON array). Vazio = pedagogico e coordenacao.',now()),
('queimados','tn_aplicadores','["taquara@cna.com.br","ped.queimados@cna.com.br"]','Teste de nivel: e-mails de login de quem pode aplicar (JSON array). Vazio = pedagogico e coordenacao.',now()),
('jardim-america','tn_aplicadores','["taquara@cna.com.br"]','Teste de nivel: e-mails de login de quem pode aplicar (JSON array). Vazio = pedagogico e coordenacao.',now()),
('taquara','tn_convidados','["<gmail-pessoal-do-pedro>"]','Teste de nivel: e-mails convidados em TODO teste da unidade, para acompanhar (JSON array).',now()),
('queimados','tn_convidados','["<gmail-pessoal-do-pedro>"]','Teste de nivel: e-mails convidados em TODO teste da unidade, para acompanhar (JSON array).',now()),
('jardim-america','tn_convidados','["<gmail-pessoal-do-pedro>"]','Teste de nivel: e-mails convidados em TODO teste da unidade, para acompanhar (JSON array).',now())
on conflict (unidade,chave) do update set valor=excluded.valor, descricao=excluded.descricao, atualizado_em=now();

-- E-mail da agenda Google da Marianna (Taquara), para o convite cair na agenda pessoal.
update crm_usuarios set email_agenda='<gmail-da-marianna>' where email='ped.taquara@cna.com.br' and coalesce(email_agenda,'')='';
