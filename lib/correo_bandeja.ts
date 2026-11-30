import { NextResponse } from 'next/server';

/**
 * Bandeja de correo bienesraices@ en el CRM web (Nicolás, 29-11-2026).
 *
 * Gmail lo maneja el CRM móvil (lib/bandejaCorreo.ts y lib/aliCorreo.ts,
 * que es donde vive el acceso a la cuenta): esta app solo reenvía a
 * /api/public/correo/<accion> con la API key, que nunca sale de este
 * servidor. Variables: CRM_ASESORES_URL y WEB_CHAT_API_KEY (las mismas de
 * Chat web y WhatsApp Ali).
 */

const CRM_ASESORES_URL = (process.env.CRM_ASESORES_URL || 'https://crm.aliminlomasdelmar.com').replace(/\/$/, '');

export const ACCIONES = ['lista', 'hilo', 'adjunto', 'responder', 'pausa', 'contacto'] as const;
export type AccionCorreo = (typeof ACCIONES)[number];

export async function alCrmMovilCorreo(accion: AccionCorreo, cuerpo: unknown): Promise<Response> {
  const apiKey = process.env.WEB_CHAT_API_KEY;
  if (!apiKey) {
    console.error('[correo] Falta la variable de entorno WEB_CHAT_API_KEY.');
    return NextResponse.json({ error: 'El correo no está configurado en este servidor' }, { status: 503 });
  }
  try {
    const res = await fetch(`${CRM_ASESORES_URL}/api/public/correo/${accion}`, {
      method: 'POST',
      headers: { 'x-crm-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      cache: 'no-store',
      // Responder con un archivo adjunto puede tardar.
      signal: AbortSignal.timeout(accion === 'responder' || accion === 'adjunto' ? 90000 : 30000),
    });
    if (accion === 'adjunto' && res.ok) {
      return new NextResponse(res.body, {
        status: 200,
        headers: {
          'content-type': res.headers.get('content-type') || 'application/octet-stream',
          'content-disposition': res.headers.get('content-disposition') || 'inline',
        },
      });
    }
    const datos = await res.json().catch(() => ({ error: 'Respuesta inválida del CRM móvil' }));
    return NextResponse.json(datos, { status: res.status });
  } catch (error) {
    console.error(`[correo] El CRM móvil no respondió (${accion}):`, error);
    return NextResponse.json({ error: 'No se pudo conectar con el CRM móvil' }, { status: 502 });
  }
}
