SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- A sessão completa do admin só nasce da sessão parcial com o segundo fator conferido.
-- Protege contra erro de código nosso, não contra quem tem a conexão do app:
-- docs/adr/0018-tempo-real-fila-e-admin.md
ALTER TABLE public.sessoes ADD COLUMN segundo_fator_confirmado boolean NOT NULL DEFAULT false;

-- As funções são do papel funcoes_privilegiadas; só o dono pode substituí-las.
SET LOCAL ROLE funcoes_privilegiadas;

-- Sessão parcial com o segundo fator confirmado só serve para ser promovida.
CREATE OR REPLACE FUNCTION app.admin_da_sessao(p_hash_sessao text, p_niveis text[])
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT a.id
    FROM public.sessoes s
    JOIN public.administradores a ON a.id = s.administrador_id
   WHERE s.hash_id = p_hash_sessao
     AND s.publico = 'admin'
     AND s.revogada_em IS NULL
     AND NOT s.segundo_fator_confirmado
     AND s.nivel = ANY (p_niveis)
     AND a.ativo
$$;

CREATE OR REPLACE FUNCTION app.criar_sessao(
  p_hash_id text,
  p_publico text,
  p_titular_id uuid,
  p_restaurante_id uuid,
  p_nivel text,
  p_agora timestamptz,
  p_expira_em timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF p_publico = 'painel' THEN
    IF p_restaurante_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.vinculos v WHERE v.usuario_id = p_titular_id AND v.restaurante_id = p_restaurante_id
    ) THEN
      RETURN false;
    END IF;
    INSERT INTO public.sessoes (hash_id, publico, usuario_id, restaurante_atual_id, nivel, criada_em, ultimo_uso_em, expira_em)
    VALUES (p_hash_id, 'painel', p_titular_id, p_restaurante_id, p_nivel, p_agora, p_agora, p_expira_em);
    RETURN true;
  END IF;
  IF p_nivel NOT IN ('segundo_fator', 'cadastro') THEN
    RETURN false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.administradores a WHERE a.id = p_titular_id AND a.ativo) THEN
    RETURN false;
  END IF;
  INSERT INTO public.sessoes (hash_id, publico, administrador_id, nivel, criada_em, ultimo_uso_em, expira_em)
  VALUES (p_hash_id, p_publico, p_titular_id, p_nivel, p_agora, p_agora, p_expira_em);
  RETURN true;
END
$$;

CREATE OR REPLACE FUNCTION app.usar_passo_totp(p_hash_sessao text, p_passo bigint)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH alterado AS (
    UPDATE public.administradores SET ultimo_passo_totp = p_passo
     WHERE id = app.admin_da_sessao(p_hash_sessao, ARRAY['segundo_fator'])
       AND ativo AND segredo_totp_cifrado IS NOT NULL AND ultimo_passo_totp < p_passo
    RETURNING 1
  ), confirmado AS (
    UPDATE public.sessoes SET segundo_fator_confirmado = true
     WHERE hash_id = p_hash_sessao AND EXISTS (SELECT 1 FROM alterado)
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM confirmado)
$$;

CREATE OR REPLACE FUNCTION app.usar_codigo_recuperacao(p_hash_sessao text, p_hash_codigo text, p_agora timestamptz)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH usado AS (
    UPDATE public.codigos_recuperacao_admin SET usado_em = p_agora
     WHERE administrador_id = app.admin_da_sessao(p_hash_sessao, ARRAY['segundo_fator'])
       AND hash_codigo = p_hash_codigo AND usado_em IS NULL
    RETURNING 1
  ), confirmado AS (
    UPDATE public.sessoes SET segundo_fator_confirmado = true
     WHERE hash_id = p_hash_sessao AND EXISTS (SELECT 1 FROM usado)
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM confirmado)
$$;

CREATE OR REPLACE FUNCTION app.concluir_cadastro_segundo_fator(
  p_hash_sessao text,
  p_passo bigint,
  p_hash_senha text,
  p_hashes_recuperacao text[],
  p_agora timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_administrador_id uuid := app.admin_da_sessao(p_hash_sessao, ARRAY['cadastro']);
BEGIN
  IF v_administrador_id IS NULL THEN
    RETURN false;
  END IF;
  UPDATE public.administradores
     SET segredo_totp_cifrado = segredo_totp_pendente_cifrado,
         segredo_totp_pendente_cifrado = NULL,
         ultimo_passo_totp = p_passo,
         hash_senha = p_hash_senha,
         troca_de_senha_obrigatoria = false,
         atualizado_em = p_agora
   WHERE id = v_administrador_id
     AND ativo
     AND troca_de_senha_obrigatoria
     AND segredo_totp_pendente_cifrado IS NOT NULL
     AND ultimo_passo_totp < p_passo;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  DELETE FROM public.codigos_recuperacao_admin WHERE administrador_id = v_administrador_id;
  INSERT INTO public.codigos_recuperacao_admin (administrador_id, hash_codigo)
  SELECT v_administrador_id, h FROM unnest(p_hashes_recuperacao) AS h;
  UPDATE public.sessoes SET revogada_em = p_agora
   WHERE administrador_id = v_administrador_id AND revogada_em IS NULL AND hash_id <> p_hash_sessao;
  UPDATE public.sessoes SET segundo_fator_confirmado = true WHERE hash_id = p_hash_sessao;
  RETURN true;
END
$$;

RESET ROLE;

CREATE FUNCTION app.promover_sessao_admin(
  p_hash_parcial text,
  p_hash_novo text,
  p_agora timestamptz,
  p_expira_em timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_administrador_id uuid;
BEGIN
  UPDATE public.sessoes s SET revogada_em = p_agora
   WHERE s.hash_id = p_hash_parcial
     AND s.publico = 'admin'
     AND s.revogada_em IS NULL
     AND s.expira_em > p_agora
     AND s.nivel IN ('segundo_fator', 'cadastro')
     AND s.segundo_fator_confirmado
     AND EXISTS (
       SELECT 1 FROM public.administradores a
        WHERE a.id = s.administrador_id AND a.ativo AND a.segredo_totp_cifrado IS NOT NULL
     )
  RETURNING s.administrador_id INTO v_administrador_id;
  IF v_administrador_id IS NULL THEN
    RETURN false;
  END IF;
  INSERT INTO public.sessoes (hash_id, publico, administrador_id, nivel, criada_em, ultimo_uso_em, expira_em)
  VALUES (p_hash_novo, 'admin', v_administrador_id, 'completa', p_agora, p_agora, p_expira_em);
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION app.promover_sessao_admin(text, text, timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.promover_sessao_admin(text, text, timestamptz, timestamptz) TO app_runtime;
ALTER FUNCTION app.promover_sessao_admin(text, text, timestamptz, timestamptz) OWNER TO funcoes_privilegiadas;
