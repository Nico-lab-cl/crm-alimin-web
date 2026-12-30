import { NextResponse } from 'next/server';
import { aprendizajeActivo, listarAprendizajes } from '@/lib/aprendizaje_ali';

export const dynamic = 'force-dynamic';

/** GET ?dias=30 → lo que Ali aprendió, lo que espera aprobación y lo descartado. */
export async function GET(request: Request) {
  try {
    const dias = Number(new URL(request.url).searchParams.get('dias')) || 30;
    return NextResponse.json({ activo: aprendizajeActivo(), aprendizajes: await listarAprendizajes(dias) });
  } catch (error) {
    console.error('[aprendizaje] Error leyendo la lista:', error);
    return NextResponse.json({ error: 'No se pudo leer lo que aprendió Ali' }, { status: 500 });
  }
}
