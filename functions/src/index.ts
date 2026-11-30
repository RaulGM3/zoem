import * as admin from 'firebase-admin';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import * as crypto from 'crypto';
import type {
  ElevenLabsWebhookPayload,
  OtlpAttribute,
  OtlpSpan,
} from './elevenlabs.types';
import type {
  LlamadaResumen,
  Turno,
  EstadoLlamada,
  DatosCapturados,
} from './llamada.types';

admin.initializeApp();

// Región europea para todas las functions (RGPD / residencia de datos fiscales ES).
// Aplica a las definidas acá y a las re-exportadas (AEAT, generateDocx).
setGlobalOptions({ region: 'europe-west1' });

const elevenLabsSecret = defineSecret('ELEVENLABS_WEBHOOK_SECRET');

// ─── OTLP helpers ────────────────────────────────────────────────────────────

function getAllSpans(payload: ElevenLabsWebhookPayload): OtlpSpan[] {
  return (
    payload.data?.otlp_traces?.resourceSpans
      ?.flatMap((rs) => rs.scopeSpans)
      ?.flatMap((ss) => ss.spans) ?? []
  );
}

function getStr(attrs: OtlpAttribute[], key: string): string | undefined {
  return attrs.find((a) => a.key === key)?.value?.stringValue;
}

function getInt(attrs: OtlpAttribute[], key: string): number | undefined {
  const v = attrs.find((a) => a.key === key)?.value?.intValue;
  return v != null ? parseInt(v, 10) : undefined;
}

// ElevenLabs data_collection_results come as Python repr strings:
// "{'data_collection_id': 'nombre', 'value': 'Víctor de Frutos', ...}"
function extractDCValue(pythonRepr: string): string | undefined {
  return pythonRepr.match(/'value':\s*'([^']+)'/)?.[1];
}

// ─── Domain mappers ───────────────────────────────────────────────────────────

function mapStatus(status: string): EstadoLlamada {
  if (status === 'done') return 'completada';
  if (status === 'failed') return 'fallida';
  return 'interrumpida';
}

function parseTranscript(historyRaw: string): Turno[] {
  try {
    const history = JSON.parse(historyRaw) as {
      entries: Array<{ role: string; message: string }>;
    };
    return (history.entries ?? []).map((e) => ({
      rol: e.role === 'agent' ? 'agente' : 'usuario',
      mensaje: e.message,
    }));
  } catch {
    return [];
  }
}

// ─── Signature verification ───────────────────────────────────────────────────

function verifySignature(
  body: string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader) return false;

  // ElevenLabs format: "t=<unix_timestamp>,v0=<hmac_sha256_hex>"
  const parts = Object.fromEntries(
    signatureHeader.split(',').map((p) => p.split('=') as [string, string])
  );
  const timestamp = parts['t'];
  const v0 = parts['v0'];
  if (!timestamp || !v0) return false;

  // Replay protection: el timestamp firmado no puede tener más de 5 min.
  const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(ageSeconds) || ageSeconds > 300) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${body}`, 'utf8')
    .digest('hex');

  try {
    return crypto.timingSafeEqual(
      Buffer.from(v0, 'hex'),
      Buffer.from(expected, 'hex')
    );
  } catch {
    return false;
  }
}

// ─── Cloud Function ───────────────────────────────────────────────────────────

export const elevenLabsWebhook = onRequest(
  { secrets: [elevenLabsSecret], invoker: 'public' },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    // req.rawBody is the original bytes Firebase preserves before JSON parsing.
    // JSON.stringify(req.body) would differ in key order / unicode escaping.
    const rawBody = (req as unknown as { rawBody: Buffer }).rawBody?.toString('utf8') ?? JSON.stringify(req.body);
    const signature = req.headers['elevenlabs-signature'] as string | undefined;
    const secret = elevenLabsSecret.value();

    // Fail-CLOSED: si el secret no está configurado, NO procesamos. Nunca
    // aceptamos un webhook sin verificar firma (el endpoint es público).
    if (!secret) {
      logger.error('ELEVENLABS_WEBHOOK_SECRET no configurado — webhook rechazado');
      res.status(500).json({ error: 'Webhook secret not configured' });
      return;
    }
    if (!verifySignature(rawBody, signature, secret)) {
      res.status(403).json({ error: 'Invalid signature' });
      return;
    }

    const payload = req.body as ElevenLabsWebhookPayload;
    logger.info('ElevenLabs webhook received', { type: payload?.type });

    // Solo procesamos la transcripción — ignoramos post_call_audio y otros
    if (payload?.type !== 'post_call_transcription_otel') {
      res.status(200).json({ ok: true, skipped: true, type: payload?.type });
      return;
    }

    const { conversation_id, agent_id } = payload.data;
    if (!conversation_id) {
      res.status(400).json({ error: 'Missing conversation_id' });
      return;
    }

    const spans = getAllSpans(payload);
    const mainSpan = spans.find((s) => s.name === 'elevenlabs.conversation');
    const attrs = mainSpan?.attributes ?? [];

    const dc = (key: string) => {
      const raw = getStr(attrs, `elevenlabs.analysis.data_collection_results.${key}`);
      return raw ? extractDCValue(raw) : undefined;
    };

    const datosCapturados: DatosCapturados = {
      nombreCliente: dc('nombre_cliente'),
      telefono: dc('telefono'),
      especialidadJuridica: dc('especialidad_juridica'),
      nivelUrgencia: dc('nivel_urgencia'),
      descripcionCaso: dc('descripcion_caso'),
    };

    const historyRaw = getStr(
      attrs,
      'elevenlabs.dynamic_variable.system__conversation_history'
    );

    const llamada: LlamadaResumen = {
      conversationId: conversation_id,
      agentId: agent_id,
      estado: mapStatus(getStr(attrs, 'elevenlabs.status') ?? ''),
      duracionSegundos: Math.round((getInt(attrs, 'elevenlabs.session.duration_ms') ?? 0) / 1000),
      resumen: getStr(attrs, 'elevenlabs.analysis.transcript_summary') ?? '',
      tituloResumen: getStr(attrs, 'elevenlabs.analysis.call_summary_title'),
      transcripcion: historyRaw ? parseTranscript(historyRaw) : [],
      exitosa: getStr(attrs, 'elevenlabs.analysis.call_successful') === 'success',
      datosCapturados,
      creadoEn: admin.firestore.FieldValue.serverTimestamp(),
    };

    await admin
      .firestore()
      .collection('llamadas')
      .doc(conversation_id)
      .set(llamada);

    logger.info('Llamada guardada', {
      conversationId: conversation_id,
      cliente: datosCapturados.nombreCliente,
      especialidad: datosCapturados.especialidadJuridica,
    });

    res.status(200).json({ ok: true, conversationId: conversation_id });
  }
);

// ─── AEAT Verifactu ─────────────────────────────────────────────────────────
export { storeAeatCredential } from './aeat/storeCredential';
export { verifactuSubmit } from './aeat/verifactuSubmit';
export { verifactuDrain } from './aeat/verifactuDrain';

// ─── Generación de documentos ────────────────────────────────────────────────
export { generateDocx } from './htmlToDocx';

// ─── Notificaciones (in-app + push) ──────────────────────────────────────────
// Triggers de asignación. El callable sendPushNotification se eliminó: permitía
// a cualquier usuario autenticado enviar push a cualquier userId.
export {
  onLlamadaCreated,
  onCasoWritten,
  onContactoWritten,
  onEventoWritten,
  onHitoWritten,
} from './notificaciones/triggers';

// ─── Documentos clasificados ─────────────────────────────────────────────────
// URL firmada de corta vida + auditoría server-side (no falsificable).
export { getClassifiedDocUrl } from './classifiedDocUrl';

// ─── Acciones (mensajes con documento adjunto) ───────────────────────────────
// URL firmada de lectura para el .docx adjunto, abierta por el destinatario.
export { accionDocUrl } from './accionDocUrl';

// ─── Custom claims (Storage rules) ───────────────────────────────────────────
// Sincroniza companyId/role/estado/isSuperUser en el JWT para que las Storage
// rules puedan verificar membresía sin firestore.get() (que solo lee (default)).
export { syncMemberClaims, syncSuperuserClaim, backfillMemberClaims, syncMyClaims } from './customClaims';

// ─── Feed ICS del calendario ──────────────────────────────────────────────────
export { calendarFeed } from './calendarFeed/calendarFeedHttp';
export { createCalendarFeedToken, revokeCalendarFeedToken } from './calendarFeed/tokens';
export { validarQrFacturaRecibida } from './aeat/validarQrCallable';

// ─── Autoservicio: alta de despachos, demo y expiración de la prueba ─────────
export { crearEmpresaAutoservicio, crearDespachoDemo, sembrarLlamadasDemo } from './autoservicio/crearEmpresa';
export { sugerirPais } from './autoservicio/sugerirPais';
export { expirarPruebas } from './autoservicio/expirarPruebas';
export { solicitarPlan } from './autoservicio/solicitarPlan';

// ─── Planes: derechos denormalizados, contadores de uso y cupo de IA (fase 3) ─
export { sincronizarDerechos } from './planes/sincronizar';
export { avanzarPeriodosUso } from './planes/avanzarPeriodos';
export { onPlantillaUso, onMiembroUso, onArchivoCasoUso, onArchivoContactoUso, onAccionRegistroUso, onSlotCasoUso, onFacturaRecibidaUso, onDocTemplateUso, onLlamadaUso } from './uso/triggers';
export { recalcularUso } from './uso/recontar';
export { reservarIA } from './ia/reservarIA';
