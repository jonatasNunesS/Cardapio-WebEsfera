import { describe, expect, it } from 'vitest';
import { assinarAviso, criarVerificadorDeAvisos, manifestoDoAviso } from './verificador-de-avisos.ts';

const SEGREDO = 'segredo-de-teste-do-webhook';
const AGORA_S = 1_730_000_000;
const TS = String(AGORA_S);
const relogio = () => AGORA_S * 1000;
const verificador = criarVerificadorDeAvisos({
  segredos: [SEGREDO],
  toleranciaMs: 10 * 60_000,
  agoraMs: relogio,
});
const v1 = assinarAviso(SEGREDO, { dataId: 'abc123', xRequestId: 'req-1', ts: TS });

describe('manifesto do aviso do Mercado Pago', () => {
  it('id, request-id e ts, nessa ordem e com o ; final', () => {
    expect(manifestoDoAviso({ dataId: 'abc123', xRequestId: 'req-1', ts: TS })).toBe(
      `id:abc123;request-id:req-1;ts:${TS};`,
    );
  });

  it('sem data.id, o campo id sai do manifesto', () => {
    expect(manifestoDoAviso({ dataId: '', xRequestId: 'req-1', ts: TS })).toBe(`request-id:req-1;ts:${TS};`);
  });

  it('sem x-request-id, o campo request-id sai do manifesto', () => {
    expect(manifestoDoAviso({ dataId: 'abc123', xRequestId: '', ts: TS })).toBe(`id:abc123;ts:${TS};`);
  });
});

describe('assinatura do aviso do Mercado Pago', () => {
  it('aceita a assinatura certa, com espaços e chaves em qualquer ordem', () => {
    expect(
      verificador.verificar({ assinatura: `ts=${TS},v1=${v1}`, xRequestId: 'req-1', dataId: 'abc123' }),
    ).toBe('valido');
    expect(
      verificador.verificar({ assinatura: ` v1=${v1} , ts=${TS}`, xRequestId: 'req-1', dataId: 'abc123' }),
    ).toBe('valido');
  });

  it('aceita aviso sem x-request-id ou sem data.id, assinado sem o campo', () => {
    const semRequest = assinarAviso(SEGREDO, { dataId: 'abc123', xRequestId: '', ts: TS });
    const semId = assinarAviso(SEGREDO, { dataId: '', xRequestId: 'req-1', ts: TS });

    expect(
      verificador.verificar({ assinatura: `ts=${TS},v1=${semRequest}`, xRequestId: '', dataId: 'abc123' }),
    ).toBe('valido');
    expect(
      verificador.verificar({ assinatura: `ts=${TS},v1=${semId}`, xRequestId: 'req-1', dataId: '' }),
    ).toBe('valido');
  });

  it('o data.id é assinado em minúsculas: o maiúsculo só vale depois de normalizado', () => {
    const assinatura = `ts=${TS},v1=${v1}`;

    expect(verificador.verificar({ assinatura, xRequestId: 'req-1', dataId: 'ABC123' })).toBe('invalido');
    expect(verificador.verificar({ assinatura, xRequestId: 'req-1', dataId: 'abc123' })).toBe('valido');
  });

  it.each([
    ['assinatura errada', `ts=${TS},v1=${'0'.repeat(64)}`, 'req-1', 'abc123'],
    [
      'segredo de outro ambiente',
      `ts=${TS},v1=${assinarAviso('outro', { dataId: 'abc123', xRequestId: 'req-1', ts: TS })}`,
      'req-1',
      'abc123',
    ],
    ['ts trocado', `ts=${String(AGORA_S + 1)},v1=${v1}`, 'req-1', 'abc123'],
    ['outro x-request-id', `ts=${TS},v1=${v1}`, 'req-2', 'abc123'],
    ['outro data.id', `ts=${TS},v1=${v1}`, 'req-1', 'abc124'],
    ['x-request-id que sumiu do aviso', `ts=${TS},v1=${v1}`, '', 'abc123'],
    ['sem ts', `v1=${v1}`, 'req-1', 'abc123'],
    ['sem v1', `ts=${TS}`, 'req-1', 'abc123'],
    ['ts não numérico', `ts=agora,v1=${v1}`, 'req-1', 'abc123'],
    ['v1 fora do formato hex', `ts=${TS},v1=${'z'.repeat(64)}`, 'req-1', 'abc123'],
    ['cabeçalho vazio', '', 'req-1', 'abc123'],
    ['v1 curto', `ts=${TS},v1=abc`, 'req-1', 'abc123'],
  ])('recusa %s', (_caso, assinatura, xRequestId, dataId) => {
    expect(verificador.verificar({ assinatura, xRequestId, dataId })).toBe('invalido');
  });
});

describe('tolerância de tempo do ts', () => {
  const assinado = (ts: string) =>
    `ts=${ts},v1=${assinarAviso(SEGREDO, { dataId: 'abc123', xRequestId: 'req-1', ts })}`;

  it.each([
    ['segundos, agora', String(AGORA_S)],
    ['segundos, 9 min atrás', String(AGORA_S - 9 * 60)],
    ['milissegundos, agora', String(AGORA_S * 1000)],
    ['milissegundos, 9 min no futuro', String((AGORA_S + 9 * 60) * 1000)],
  ])('aceita %s', (_caso, ts) => {
    expect(verificador.verificar({ assinatura: assinado(ts), xRequestId: 'req-1', dataId: 'abc123' })).toBe(
      'valido',
    );
  });

  it.each([
    ['segundos, 11 min atrás', String(AGORA_S - 11 * 60)],
    ['milissegundos, 11 min atrás', String((AGORA_S - 11 * 60) * 1000)],
    ['segundos, 11 min no futuro', String(AGORA_S + 11 * 60)],
  ])('recusa %s, mesmo com a assinatura certa', (_caso, ts) => {
    expect(verificador.verificar({ assinatura: assinado(ts), xRequestId: 'req-1', dataId: 'abc123' })).toBe(
      'fora-do-prazo',
    );
  });
});

describe('troca do segredo', () => {
  it('durante a troca, aceita o segredo antigo e o novo; nenhum outro', () => {
    const durante = criarVerificadorDeAvisos({
      segredos: ['segredo-novo-do-webhook', SEGREDO],
      toleranciaMs: 10 * 60_000,
      agoraMs: relogio,
    });
    const novo = assinarAviso('segredo-novo-do-webhook', { dataId: 'abc123', xRequestId: 'req-1', ts: TS });
    const outro = assinarAviso('terceiro', { dataId: 'abc123', xRequestId: 'req-1', ts: TS });
    const aviso = (assinatura: string) => ({
      assinatura: `ts=${TS},v1=${assinatura}`,
      xRequestId: 'req-1',
      dataId: 'abc123',
    });

    expect(durante.verificar(aviso(novo))).toBe('valido');
    expect(durante.verificar(aviso(v1))).toBe('valido');
    expect(durante.verificar(aviso(outro))).toBe('invalido');
  });
});
