import * as admin from 'firebase-admin';
import { onDocumentWritten, onDocumentCreated } from 'firebase-functions/v2/firestore';
import * as logger from 'firebase-functions/logger';
import { contarLlamada, contarUso } from './aplicar';
import { empresaDeLlamada, eventoCaducado } from './llamadas';
import { deltaUso } from './uso';

const DB = '(default)';

type Datos = Record<string, unknown> | undefined;

// Casos y contactos se cuentan DENTRO de los triggers existentes (notificaciones/triggers.ts) para no
// duplicar disparadores sobre la misma ruta; el resto vive aquí.

export const onPlantillaUso = onDocumentWritten(
  { document: 'companies/{cid}/casoPlantillas/{id}', database: DB },
  async (event) => {
    await contarUso('plantilla', event.params['cid'], event.params['id'], event.data?.before?.data() as Datos, event.data?.after?.data() as Datos);
  },
);

export const onMiembroUso = onDocumentWritten(
  { document: 'companies/{cid}/members/{uid}', database: DB },
  async (event) => {
    await contarUso('miembro', event.params['cid'], event.params['uid'], event.data?.before?.data() as Datos, event.data?.after?.data() as Datos);
  },
);

export const onArchivoCasoUso = onDocumentWritten(
  { document: 'companies/{cid}/casos/{casoId}/doc_files/{fileId}', database: DB },
  async (event) => {
    await contarUso('archivo', event.params['cid'], event.params['fileId'], event.data?.before?.data() as Datos, event.data?.after?.data() as Datos);
  },
);

/** Archivos de contacto: colección raíz con `companyId` en el doc. */
export const onArchivoContactoUso = onDocumentWritten(
  { document: 'contact_files/{fileId}', database: DB },
  async (event) => {
    const antes = event.data?.before?.data() as Datos;
    const despues = event.data?.after?.data() as Datos;
    const cid = (despues?.['companyId'] ?? antes?.['companyId']) as string | undefined;
    if (!cid) return;
    await contarUso('archivo', cid, event.params['fileId'], antes, despues);
  },
);

/** Cada ejecución de una acción cuenta en el mes en que se registra. */
export const onAccionRegistroUso = onDocumentCreated(
  { document: 'companies/{cid}/accion_registros/{id}', database: DB },
  async (event) => {
    await contarUso('accion', event.params['cid'], event.params['id'], undefined, event.data?.data() as Datos, new Date(event.time));
  },
);

/** Slots del checklist (doc_slots): sus subidas ocupan Storage igual que doc_files. */
export const onSlotCasoUso = onDocumentWritten(
  { document: 'companies/{cid}/casos/{casoId}/doc_slots/{slotId}', database: DB },
  async (event) => {
    await contarUso('archivo', event.params['cid'], event.params['slotId'], event.data?.before?.data() as Datos, event.data?.after?.data() as Datos);
  },
);

/** Adjuntos de facturas recibidas (`adjunto.size`). */
export const onFacturaRecibidaUso = onDocumentWritten(
  { document: 'companies/{cid}/facturas_recibidas/{facturaId}', database: DB },
  async (event) => {
    await contarUso('factura', event.params['cid'], event.params['facturaId'], event.data?.before?.data() as Datos, event.data?.after?.data() as Datos);
  },
);

/** Archivo fuente (.pdf/.docx) de las plantillas de documento (`sourceSizeBytes`). */
export const onDocTemplateUso = onDocumentWritten(
  { document: 'companies/{cid}/docTemplates/{templateId}', database: DB },
  async (event) => {
    await contarUso('docTemplate', event.params['cid'], event.params['templateId'], event.data?.before?.data() as Datos, event.data?.after?.data() as Datos);
  },
);

/**
 * Segundos de Recepción IA por empresa y mes (`uso/{yyyy-mm}.recepcionIASegundos`). Solo cuenta: no limita ni
 * cobra, pero es la base de la facturación, así que cada llamada cuenta una sola vez (ver `contarLlamada`):
 * - escucha cualquier escritura, porque la duración puede llegar después de crear el doc (el webhook la
 *   reescribe con `set` y, si falta el span, la crea con 0);
 * - si falla la lectura del agentMapping o la transacción, lanza y el evento se reintenta (`retry`), hasta
 *   `REINTENTAR_DURANTE_MS`;
 * - una llamada sin agentMapping se registra y se omite; una llamada borrada no descuenta nada;
 * - solo cuentan la creación y las escrituras que suben la duración.
 */
export const onLlamadaUso = onDocumentWritten(
  { document: 'llamadas/{conversationId}', database: DB, retry: true },
  async (event) => {
    const llamada = event.data?.after?.data() as Datos;
    if (!llamada) return;
    const conversationId = event.params['conversationId'];
    // Una escritura que no sube la duración (descartar, asociar un contacto, reenvío del webhook) no cuenta nada:
    // si no, una llamada sin registro (anterior a este contador, o creada sin agentMapping) se contaría en el
    // mes de esa edición, y una ya contada se contaría otra vez si el agente cambió de empresa.
    const antes = event.data?.before?.data() as Datos;
    if (antes && deltaUso('llamada', conversationId, antes, llamada, false) <= 0) return;
    const cuando = new Date(event.time);
    if (eventoCaducado(cuando, new Date())) {
      logger.error('onLlamadaUso: evento descartado tras agotar los reintentos; sus segundos no se han contado', {
        conversationId, agentId: llamada['agentId'],
      });
      return;
    }
    const cid = await empresaDeLlamada(llamada, async (agentId) =>
      (await admin.firestore().doc(`agentMappings/${agentId}`).get()).data(),
    );
    if (!cid) {
      logger.warn('Llamada sin empresa (sin agentMapping): no se cuentan sus segundos', {
        conversationId, agentId: llamada['agentId'],
      });
      return;
    }
    await contarLlamada(cid, conversationId, llamada, cuando);
  },
);
