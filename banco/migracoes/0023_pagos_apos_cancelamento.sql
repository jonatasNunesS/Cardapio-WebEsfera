SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Pagamento de assinatura que cancelamos não ativa nada: fica para o admin decidir. docs/adr/0014-assinaturas-e-cobranca.md
CREATE TABLE public.pagos_apos_cancelamento (
  restaurante_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT uuidv7(),
  assinatura_id uuid NOT NULL,
  mp_cobranca_id text NOT NULL UNIQUE CHECK (mp_cobranca_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  mp_pagamento_id text CHECK (mp_pagamento_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  valor_centavos integer NOT NULL CHECK (valor_centavos >= 0),
  vence_em timestamptz NOT NULL,
  detectado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurante_id, id),
  FOREIGN KEY (restaurante_id, assinatura_id) REFERENCES public.assinaturas (restaurante_id, id)
);

ALTER TABLE public.pagos_apos_cancelamento ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagos_apos_cancelamento FORCE ROW LEVEL SECURITY;

CREATE POLICY pagos_apos_cancelamento_isolamento ON public.pagos_apos_cancelamento
  FOR ALL TO app_runtime
  USING (restaurante_id = app.restaurante_atual())
  WITH CHECK (restaurante_id = app.restaurante_atual());

GRANT SELECT, INSERT ON public.pagos_apos_cancelamento TO app_runtime;
