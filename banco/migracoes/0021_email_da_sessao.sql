SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Com o id por parâmetro, quem tem app_runtime lia o e-mail de qualquer usuário: docs/adr/0014-assinaturas-e-cobranca.md
DROP FUNCTION app.email_do_usuario(uuid);

CREATE FUNCTION app.email_do_usuario(p_hash_sessao text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT u.email
    FROM public.sessoes s
    JOIN public.usuarios u ON u.id = s.usuario_id
   WHERE s.hash_id = p_hash_sessao
     AND s.publico = 'painel'
     AND s.revogada_em IS NULL
$$;

REVOKE ALL ON FUNCTION app.email_do_usuario(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.email_do_usuario(text) TO app_runtime;
ALTER FUNCTION app.email_do_usuario(text) OWNER TO funcoes_privilegiadas;
