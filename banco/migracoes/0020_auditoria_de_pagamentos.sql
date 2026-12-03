SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Reconsulta divergente fica registrada sem aplicar nada: docs/adr/0014-assinaturas-e-cobranca.md
ALTER TABLE public.eventos_pagamento
  ADD COLUMN suspeita text CHECK (suspeita ~ '^[a-z_]{1,40}$');

GRANT UPDATE (suspeita) ON public.eventos_pagamento TO app_sistema;

-- A linha nasce antes do POST /preapproval; o ID chega depois: docs/adr/0014-assinaturas-e-cobranca.md
CREATE TABLE public.assinaturas_em_criacao (
  restaurante_id uuid NOT NULL REFERENCES public.restaurantes (id),
  id uuid NOT NULL DEFAULT uuidv7(),
  plano_id uuid NOT NULL REFERENCES public.planos (id),
  email_do_pagador text CHECK (char_length(email_do_pagador) BETWEEN 3 AND 254),
  criada_em timestamptz NOT NULL,
  mp_assinatura_id text CHECK (mp_assinatura_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  resolvida_em timestamptz,
  abandonada_em timestamptz,
  PRIMARY KEY (restaurante_id, id),
  CONSTRAINT assinaturas_em_criacao_um_desfecho CHECK (resolvida_em IS NULL OR abandonada_em IS NULL),
  CONSTRAINT assinaturas_em_criacao_email_so_enquanto_aberta
    CHECK (email_do_pagador IS NULL OR (resolvida_em IS NULL AND abandonada_em IS NULL)),
  CONSTRAINT assinaturas_em_criacao_email_enquanto_aberta
    CHECK (email_do_pagador IS NOT NULL OR resolvida_em IS NOT NULL OR abandonada_em IS NOT NULL)
);

CREATE UNIQUE INDEX assinaturas_em_criacao_uma_aberta_idx
  ON public.assinaturas_em_criacao (restaurante_id)
  WHERE resolvida_em IS NULL AND abandonada_em IS NULL;

ALTER TABLE public.assinaturas_em_criacao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assinaturas_em_criacao FORCE ROW LEVEL SECURITY;

CREATE POLICY assinaturas_em_criacao_isolamento ON public.assinaturas_em_criacao
  FOR ALL TO app_runtime
  USING (restaurante_id = app.restaurante_atual())
  WITH CHECK (restaurante_id = app.restaurante_atual());

GRANT SELECT, INSERT, UPDATE (email_do_pagador, mp_assinatura_id, resolvida_em, abandonada_em)
  ON public.assinaturas_em_criacao TO app_runtime;

-- O painel sugere o e-mail de login como pagador; usuarios não tem restaurante_id: docs/adr/0014-assinaturas-e-cobranca.md
CREATE FUNCTION app.email_do_usuario(p_usuario_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT u.email FROM public.usuarios u WHERE u.id = p_usuario_id
$$;

REVOKE ALL ON FUNCTION app.email_do_usuario(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.email_do_usuario(uuid) TO app_runtime;
ALTER FUNCTION app.email_do_usuario(uuid) OWNER TO funcoes_privilegiadas;
