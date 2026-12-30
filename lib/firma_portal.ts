/**
 * Firma con que el CRM web se identifica ante el portal de pagos, sin claves
 * en el Entorno (30-12-2026).
 *
 * El par de llaves Ed25519 se crea en memoria al partir el servicio y se pierde
 * al reiniciar. La pública se publica en /api/webhooks/firma-publica; el portal
 * la lee de https://marketing.aliminspa.cl, así que solo este servicio puede
 * firmar un pedido que el portal acepte. Vive en globalThis porque Next arma
 * por separado el arranque (instrumentation) y las rutas.
 */

import { generateKeyPairSync, sign, type KeyObject } from 'crypto';

const g = globalThis as unknown as { __firmaPortal?: { publicKey: KeyObject; privateKey: KeyObject } };

function llaves() {
  return (g.__firmaPortal ??= generateKeyPairSync('ed25519'));
}

/** Llave pública en SPKI/base64. No es secreta. */
export function firmaPublica(): string {
  return llaves().publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
}

/** Permiso de un minuto para un solo uso ("para"): datos.firma, en base64url. */
export function firmarPara(para: string, ahora = Date.now()): string {
  const datos = Buffer.from(JSON.stringify({ para, vence: ahora + 60_000 })).toString('base64url');
  return `${datos}.${sign(null, Buffer.from(datos), llaves().privateKey).toString('base64url')}`;
}
