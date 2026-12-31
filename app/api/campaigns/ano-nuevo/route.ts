import { NextResponse } from 'next/server';
import { queryMarketing } from '@/lib/db';
import {
  HORA_ENVIO,
  anoNuevoActivo,
  asegurarCampanasAnoNuevo,
  clientesDelPortal,
  conCopias,
  destinatariosClientes,
  destinatariosLeads,
} from '@/lib/campanas_ano_nuevo';

export const dynamic = 'force-dynamic';

/**
 * Revisión previa de los correos de año nuevo: si están programados y a
 * cuántas personas les llega cada uno. No envía nada ni muestra direcciones.
 * Pide sesión del CRM (middleware).
 */
export async function GET() {
  try {
    const ids = await asegurarCampanasAnoNuevo();
    let clientes: Awaited<ReturnType<typeof clientesDelPortal>> = [];
    let portal = 'OK';
    try {
      clientes = await clientesDelPortal();
    } catch (e) {
      portal = (e as Error).message;
    }
    const [aClientes, aLeads, campanas] = await Promise.all([
      destinatariosClientes(clientes),
      destinatariosLeads(new Set(clientes.map((c) => c.email))),
      queryMarketing(`SELECT id, subject, programado_estado, programado_detalle FROM campaigns WHERE id = ANY($1::uuid[])`, [
        Object.values(ids),
      ]),
    ]);
    const [cClientes, cLeads] = await Promise.all([
      conCopias(ids.clientes, aClientes.destinatarios),
      conCopias(ids.leads, aLeads.destinatarios),
    ]);
    const de = (id: string) => campanas.rows.find((r) => r.id === id);
    const listo = anoNuevoActivo() && portal === 'OK' && Boolean(process.env.N8N_WEBHOOK_URL);
    return NextResponse.json({
      listo,
      hora: `${HORA_ENVIO.toLocaleString('es-CL', { timeZone: 'America/Santiago' })} (Chile)`,
      portalDePagos: portal,
      clientes: {
        estado: de(ids.clientes)?.programado_estado,
        detalle: de(ids.clientes)?.programado_detalle,
        asunto: de(ids.clientes)?.subject,
        destinatarios: cClientes.lista.length,
        copiasEquipo: cClientes.copias,
        fuera: aClientes.fuera,
      },
      leads: {
        estado: de(ids.leads)?.programado_estado,
        detalle: de(ids.leads)?.programado_detalle,
        asunto: de(ids.leads)?.subject,
        destinatarios: cLeads.lista.length,
        copiasEquipo: cLeads.copias,
        noAbren: aLeads.noAbren,
        fuera: aLeads.fuera,
      },
    });
  } catch (error) {
    console.error('[ano-nuevo] Falló la revisión previa:', error);
    return NextResponse.json({ listo: false, error: (error as Error).message }, { status: 500 });
  }
}
