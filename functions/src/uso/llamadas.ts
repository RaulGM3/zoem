/**
 * Las llamadas de Recepción IA se guardan en la colección raíz `llamadas/{conversationId}` con su
 * `agentId`, sin `companyId`: la empresa sale de `agentMappings/{agentId}.companyId`.
 */
type Datos = Record<string, unknown> | undefined;

/** Empresa dueña de una llamada, o null si no se puede saber (sin agentId, sin mapping o mapping roto). */
export async function empresaDeLlamada(
  llamada: Datos,
  mappingDe: (agentId: string) => Promise<Datos>,
): Promise<string | null> {
  const agentId = llamada?.['agentId'];
  if (typeof agentId !== 'string' || !agentId) return null;
  const companyId = (await mappingDe(agentId))?.['companyId'];
  return typeof companyId === 'string' && companyId ? companyId : null;
}
