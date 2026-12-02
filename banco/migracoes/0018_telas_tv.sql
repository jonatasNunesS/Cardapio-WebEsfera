SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE public.codigos_pareamento_tv (
  restaurante_id uuid NOT NULL REFERENCES public.restaurantes (id),
  id uuid NOT NULL DEFAULT uuidv7(),
  hash_codigo text NOT NULL UNIQUE CHECK (hash_codigo ~ '^[0-9a-f]{64}$'),
  nome text NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 40),
  criado_por uuid NOT NULL REFERENCES public.usuarios (id),
  criado_em timestamptz NOT NULL,
  expira_em timestamptz NOT NULL,
  usado_em timestamptz,
  PRIMARY KEY (restaurante_id, id),
  CHECK (expira_em > criado_em)
);

ALTER TABLE public.codigos_pareamento_tv ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.codigos_pareamento_tv FORCE ROW LEVEL SECURITY;

CREATE POLICY codigos_pareamento_tv_isolamento ON public.codigos_pareamento_tv
  FOR ALL TO app_runtime
  USING (restaurante_id = app.restaurante_atual())
  WITH CHECK (restaurante_id = app.restaurante_atual());

GRANT SELECT, INSERT ON public.codigos_pareamento_tv TO app_runtime;
GRANT SELECT, UPDATE (usado_em) ON public.codigos_pareamento_tv TO funcoes_privilegiadas;

CREATE TABLE public.sessoes_tv (
  restaurante_id uuid NOT NULL REFERENCES public.restaurantes (id),
  id uuid NOT NULL DEFAULT uuidv7(),
  hash_id text NOT NULL UNIQUE CHECK (hash_id ~ '^[0-9a-f]{64}$'),
  nome text NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 40),
  pareada_por uuid NOT NULL REFERENCES public.usuarios (id),
  criada_em timestamptz NOT NULL,
  ultimo_uso_em timestamptz NOT NULL,
  expira_em timestamptz NOT NULL,
  revogada_em timestamptz,
  PRIMARY KEY (restaurante_id, id),
  CHECK (expira_em > ultimo_uso_em)
);

CREATE INDEX sessoes_tv_ativas_idx ON public.sessoes_tv (restaurante_id, criada_em)
  WHERE revogada_em IS NULL;

ALTER TABLE public.sessoes_tv ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessoes_tv FORCE ROW LEVEL SECURITY;

CREATE POLICY sessoes_tv_isolamento ON public.sessoes_tv
  FOR ALL TO app_runtime
  USING (restaurante_id = app.restaurante_atual())
  WITH CHECK (restaurante_id = app.restaurante_atual());

GRANT SELECT, INSERT, UPDATE (revogada_em) ON public.sessoes_tv TO app_runtime;
GRANT SELECT, INSERT, UPDATE (ultimo_uso_em, expira_em) ON public.sessoes_tv TO funcoes_privilegiadas;

-- A TV ainda não tem restaurante no contexto ao parear: docs/adr/0019-modo-tv-pwa-e-push.md
CREATE FUNCTION app.parear_tv(p_hash_codigo text, p_hash_sessao text, p_agora timestamptz, p_expira_em timestamptz)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_codigo record;
  v_sessao_id uuid;
BEGIN
  UPDATE public.codigos_pareamento_tv c SET usado_em = p_agora
   WHERE c.hash_codigo = p_hash_codigo AND c.usado_em IS NULL AND c.expira_em > p_agora
  RETURNING c.restaurante_id, c.nome, c.criado_por INTO v_codigo;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  INSERT INTO public.sessoes_tv (restaurante_id, hash_id, nome, pareada_por, criada_em, ultimo_uso_em, expira_em)
  VALUES (v_codigo.restaurante_id, p_hash_sessao, v_codigo.nome, v_codigo.criado_por, p_agora, p_agora, p_expira_em)
  RETURNING id INTO v_sessao_id;
  INSERT INTO public.auditoria (restaurante_id, autor_tipo, autor_id, acao, entidade, entidade_id)
  VALUES (v_codigo.restaurante_id, 'usuario', v_codigo.criado_por, 'tv.parear', 'sessao_tv', v_sessao_id);
  RETURN true;
END
$$;

CREATE FUNCTION app.usar_sessao_tv(p_hash_sessao text, p_agora timestamptz, p_expira_em timestamptz)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  UPDATE public.sessoes_tv s SET ultimo_uso_em = p_agora, expira_em = p_expira_em
   WHERE s.hash_id = p_hash_sessao AND s.revogada_em IS NULL AND s.expira_em > p_agora
  RETURNING s.restaurante_id
$$;

DO $$
DECLARE
  assinatura text;
BEGIN
  FOREACH assinatura IN ARRAY ARRAY[
    'app.parear_tv(text, text, timestamptz, timestamptz)',
    'app.usar_sessao_tv(text, timestamptz, timestamptz)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', assinatura);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_runtime', assinatura);
    EXECUTE format('ALTER FUNCTION %s OWNER TO funcoes_privilegiadas', assinatura);
  END LOOP;
END
$$;
