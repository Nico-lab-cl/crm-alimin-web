import { NextResponse } from 'next/server';
import { secretoValido } from '@/lib/ia_secreto';
import { decidir, devolverAviso, reclamarAviso, type MensajeChat } from '@/lib/aprendizaje_ali';

export const dynamic = 'force-dynamic';

/**
 * Lo que Ali aprendió de las respuestas manuales (lib/aprendizaje_ali.ts).
 * Solo con x-ia-secret = IA_SECRET.
 *
 * POST { accion: 'reclamar' }        → { aviso: { ids, texto } | null }, para el grupo de WhatsApp (CRM móvil).
 * POST { accion: 'devolver', ids }   → WhatsApp lo rechazó: queda para la próxima pasada.
 * POST { accion: 'probar', mensajes } → qué aprendería de ese chat, sin guardar nada (scripts/casos-aprendizaje.mjs).
 */
export async function POST(request: Request) {
  if (!secretoValido(request)) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  try {
    if (body.accion === 'reclamar') return NextResponse.json({ aviso: await reclamarAviso() });
    if (body.accion === 'devolver') {
      const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).filter((x) => /^\d+$/.test(x)).slice(0, 100);
      if (ids.length) await devolverAviso(ids);
      return NextResponse.json({ ok: true });
    }
    if (body.accion === 'probar') {
      const mensajes = (Array.isArray(body.mensajes) ? body.mensajes : []).slice(-30).flatMap((m): MensajeChat[] =>
        m && ['cliente', 'ali', 'asesor'].includes(m.de) && typeof m.texto === 'string'
          ? [{ de: m.de, texto: m.texto.slice(0, 1200), nueva: m.de === 'asesor' && Boolean(m.nueva) }]
          : []
      );
      if (!mensajes.some((m) => m.nueva)) return NextResponse.json({ error: 'Falta la respuesta manual (nueva: true)' }, { status: 400 });
      return NextResponse.json(await decidir(mensajes, 'prueba', 'prueba'));
    }
    return NextResponse.json({ error: 'Acción desconocida' }, { status: 400 });
  } catch (error) {
    console.error('[aprendizaje] Error en el webhook:', error);
    return NextResponse.json({ error: 'No se pudo completar' }, { status: 500 });
  }
}
