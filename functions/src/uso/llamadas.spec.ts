import { describe, expect, it } from 'vitest';
import { empresaDeLlamada } from './llamadas';

const mappings: Record<string, Record<string, unknown>> = {
  ag1: { agentId: 'ag1', companyId: 'c1' },
  roto: { agentId: 'roto', companyId: 42 },
};
const leer = async (agentId: string) => mappings[agentId];

describe('empresaDeLlamada', () => {
  it('resuelve la empresa por agentMappings/{agentId}.companyId', async () => {
    expect(await empresaDeLlamada({ agentId: 'ag1', duracionSegundos: 30 }, leer)).toBe('c1');
  });
  it('sin agentId, sin mapping o con companyId inválido => null (se registra y se omite)', async () => {
    expect(await empresaDeLlamada({ duracionSegundos: 30 }, leer)).toBeNull();
    expect(await empresaDeLlamada({ agentId: 'otro' }, leer)).toBeNull();
    expect(await empresaDeLlamada({ agentId: 'roto' }, leer)).toBeNull();
    expect(await empresaDeLlamada({ agentId: '' }, leer)).toBeNull();
    expect(await empresaDeLlamada(undefined, leer)).toBeNull();
  });
});
