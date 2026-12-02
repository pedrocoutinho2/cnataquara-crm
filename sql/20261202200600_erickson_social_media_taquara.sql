-- Erickson (Taquara) passa de comercial para social_media: ele e' social media, nao consultor.
-- Pedido do Pedro em 02/12/2026. So DML, unidade taquara. Tira o Erickson do CNA Race; acessos iguais aos do comercial.
update crm_usuario_unidades uu set papel='social_media'
 from crm_usuarios u where u.id=uu.usuario_id and u.nome='Erickson' and uu.unidade='taquara' and uu.papel='comercial'
returning uu.unidade, uu.papel, uu.consultor;
