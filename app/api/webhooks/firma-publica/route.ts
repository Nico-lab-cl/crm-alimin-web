import { NextResponse } from 'next/server';
import { firmaPublica } from '@/lib/firma_portal';

export const dynamic = 'force-dynamic';

/** Llave pública con que el portal de pagos comprueba los pedidos del CRM web (lib/firma_portal.ts). */
export async function GET() {
  return NextResponse.json({ llave: firmaPublica() }, { headers: { 'Cache-Control': 'no-store' } });
}
