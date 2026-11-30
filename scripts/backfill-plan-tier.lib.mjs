/**
 * Planes vigentes y traducción de los antiguos (misma regla que `normalizarPlan` y `suscripcionLegada` en
 * core/planes/derechos.ts; el script no importa TypeScript y un spec de functions vigila que coincidan).
 */
export const PLANES_VIGENTES = ['demo', 'esencial', 'equipo', 'firma'];
const PLAN_ANTIGUO = { pro: 'equipo', enterprise: 'firma' };

const planVigente = (plan) =>
  PLANES_VIGENTES.includes(plan) ? plan : (Object.hasOwn(PLAN_ANTIGUO, plan) ? PLAN_ANTIGUO[plan] : 'equipo');

/**
 * Parche (dot-paths) que deja una empresa con un plan vigente. Idempotente: si no hay nada que cambiar
 * devuelve `{}`. Guarda el valor previo en `suscripcion.planAnterior` para poder revertir.
 * - suscripcion con plan antiguo: pro => equipo, enterprise => firma, cualquier otro (free) => equipo.
 * - suscripcion con origen 'free' => 'autoservicio'.
 * - sin suscripcion (empresa legada): se crea activa con la regla legada (enterprise/firma => firma; resto => equipo).
 * - suscripcion que no es un mapa (array, texto): se reemplaza entera igual que la legada y su valor previo
 *   queda en `planAnterior` como JSON (un update por dot-path la convertiría en un mapa a medias).
 * - plan 'free' + estado 'activa' + origen 'free': es una prueba de autoservicio que YA venció con el modelo
 *   anterior (al vencer quedaba 'activa' en free). Pasa a 'vencida' (solo lectura), igual que una prueba que
 *   vence hoy; si no, quedaría como Equipo de pago sin pagar. Un free puesto a mano conserva su estado.
 * Fuera de ese caso nunca toca estado, periodoFin, complementos ni ajustes de una suscripcion válida.
 */
export function parchePlan(data) {
  const s = data.suscripcion;
  const esMapa = s !== null && typeof s === 'object' && !Array.isArray(s);
  if (!esMapa) {
    const legado = typeof data.plan === 'string' && data.plan ? data.plan : null;
    const anterior = s === undefined || s === null ? legado : JSON.stringify(s);
    return {
      suscripcion: {
        plan: legado === 'enterprise' || legado === 'firma' ? 'firma' : 'equipo',
        complementos: [],
        estado: 'activa',
        origen: 'manual',
        planAnterior: anterior,
      },
    };
  }
  const parche = {};
  if (!PLANES_VIGENTES.includes(s.plan)) {
    parche['suscripcion.plan'] = planVigente(s.plan);
    parche['suscripcion.planAnterior'] = s.plan ?? null;
  }
  if (s.origen === 'free') parche['suscripcion.origen'] = 'autoservicio';
  if (s.plan === 'free' && s.estado === 'activa' && s.origen === 'free') parche['suscripcion.estado'] = 'vencida';
  return parche;
}
