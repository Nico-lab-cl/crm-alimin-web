import { NextResponse } from 'next/server';
import { ACCIONES, alCrmMovilCorreo, type AccionCorreo } from '@/lib/correo_bandeja';
import { entregarVotos, recibirCalificacion } from '@/lib/calificar_chat';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * Bandeja de correo (app/contacts/correo). POST /api/correo/<accion> con JSON
 * se reenvía al CRM móvil (lib/correo_bandeja.ts). Dos extras:
 *   GET  /api/correo/adjunto?messageId&attachmentId&nombre&mime → abre el archivo.
 *   POST/GET /api/correo/calificar → 👍/👎 a Ali, igual que en WhatsApp Ali.
 */
export async function POST(request: Request, { params }: { params: { accion: string } }) {
  if (params.accion === 'calificar') return recibirCalificacion(request);
  if (!ACCIONES.includes(params.accion as AccionCorreo)) return NextResponse.json({ error: 'Acción desconocida' }, { status: 404 });
  const cuerpo = await request.json().catch(() => null);
  if (!cuerpo || typeof cuerpo !== 'object') return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  return alCrmMovilCorreo(params.accion as AccionCorreo, cuerpo);
}

export async function GET(request: Request, { params }: { params: { accion: string } }) {
  if (params.accion === 'calificar') return entregarVotos(request);
  if (params.accion !== 'adjunto') return NextResponse.json({ error: 'Usa POST' }, { status: 405 });
  const q = new URL(request.url).searchParams;
  return alCrmMovilCorreo('adjunto', {
    messageId: q.get('messageId') || '',
    attachmentId: q.get('attachmentId') || '',
    nombre: q.get('nombre') || '',
    mime: q.get('mime') || '',
  });
}
