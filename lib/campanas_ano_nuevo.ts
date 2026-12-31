/**
 * Envío de los correos de año nuevo 2027 a las 00:00 de Chile del 1 de enero.
 *
 * No usa el lanzador de campanas_ebook.ts porque ese corre a las 10:00 todo lo
 * que caiga entre las 22:00 y las 8:00 (y debe seguir así para los demás
 * masivos). Estas dos campañas usan estados propios en programado_estado, así
 * que aquel nunca las toma:
 *
 *   PROGRAMADA -> ENVIANDO -> LANZADA   (VENCIDA si el CRM estuvo abajo hasta el mediodía)
 *
 * - Clientes: la lista la entrega el portal de pagos
 *   (GET /api/webhooks/clientes-correo, con la firma de firma_portal.ts). No se
 *   guardan en Lead ni pasan por las secuencias. Un correo por dirección
 *   aunque la persona tenga varios terrenos.
 * - Leads: todos los que tienen correo, también los que no abren (email_sunset),
 *   que en los demás masivos quedan fuera. Nico lo pidió así para este saludo
 *   (31-12-2026). Esos van al final. Fuera solo bajas, rebotes y clientes.
 * - Nadie recibe dos veces: antes de cada envío se anota en campaign_logs solo
 *   si ese correo no está. Si el proceso se reinicia a la mitad, sigue con
 *   los que faltan.
 *
 * - Quien recibió la prueba de un correo recibe también el real, de los primeros:
 *   así el equipo ve que salió a la hora sin escribir direcciones acá.
 *
 * Se frena con ANO_NUEVO_ACTIVO=false, o poniendo programado_estado =
 * 'CANCELADA' en la campaña (se revisa durante el envío, no solo al partir).
 */

import { queryMain, queryMarketing } from './db';
import { getTodaySentCount, rewriteHtmlLinks } from './batch_engine';
import { agregarUtm, appendUnsubscribeFooter, isValidEmailSyntax, optimizeHtmlForDarkMode } from './email_utils';
import { emailsDormidos } from './email_sequences';
import { ESTADOS_CLIENTE } from './lead_score';
import { firmarPara } from './firma_portal';
import { CORREO_CLIENTES, CORREO_LEADS, ponerNombre } from './correos_ano_nuevo';

/** 00:00 del 1 de enero de 2027 en Chile (horario de verano, UTC-3). */
export const HORA_ENVIO = new Date('2027-01-01T00:00:00-03:00');
/** Un "feliz año" que no alcanzó a salir a mediodía ya no sale. */
const HORA_LIMITE = new Date('2027-01-01T12:00:00-03:00');
/** Los leads esperan la lista de clientes hasta esta hora, para no saludar a un cliente como lead. */
const LEADS_ESPERAN_HASTA = new Date('2027-01-01T00:30:00-03:00');

/** Unos 32.700 leads: con esta pausa terminan cerca de las 07:00. */
const PAUSA_MS = 600;
const LIMITE_DIARIO = 50000;
const REVISAR_CANCELACION_CADA = 25;
const SIN_LEAD = '00000000-0000-0000-0000-000000000000';

type Clave = 'clientes' | 'leads';
const CORREOS = { clientes: CORREO_CLIENTES, leads: CORREO_LEADS } as const;

export interface Destinatario {
  email: string;
  nombre: string | null;
  leadId: string | null;
}

const normal = (e: string | null | undefined) => String(e || '').trim().toLowerCase();
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function anoNuevoActivo(): boolean {
  return process.env.ANO_NUEVO_ACTIVO !== 'false';
}

// ---------------------------------------------------------------------------
// Campañas
// ---------------------------------------------------------------------------

let listas: Promise<Record<Clave, string>> | null = null;

async function preparar(): Promise<Record<Clave, string>> {
  await queryMarketing(`ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS programado_para TIMESTAMPTZ`);
  await queryMarketing(`ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS programado_estado TEXT`);
  await queryMarketing(`ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS programado_detalle TEXT`);

  const ids = {} as Record<Clave, string>;
  for (const clave of Object.keys(CORREOS) as Clave[]) {
    const c = CORREOS[clave];
    const ya = await queryMarketing(`SELECT id FROM campaigns WHERE name = $1 ORDER BY created_at LIMIT 1`, [c.nombre]);
    if (ya.rows[0]) {
      ids[clave] = ya.rows[0].id;
      // Mientras no salga, manda el texto del código: así un cambio de última hora solo pide implementar.
      await queryMarketing(
        `UPDATE campaigns SET subject = $2, html_content = $3, updated_at = CURRENT_TIMESTAMP
          WHERE id = $1 AND programado_estado = 'PROGRAMADA' AND (subject <> $2 OR html_content <> $3)`,
        [ids[clave], c.asunto, c.html]
      );
      continue;
    }
    const ins = await queryMarketing(
      `INSERT INTO campaigns (name, title, subject, html_content, mjml_content, status, programado_para, programado_estado)
       VALUES ($1, $2, $3, $4, NULL, 'DRAFT', $5, 'PROGRAMADA') RETURNING id`,
      [c.nombre, c.nombre, c.asunto, c.html, HORA_ENVIO]
    );
    ids[clave] = ins.rows[0].id;
    console.log(`[ano-nuevo] Correo de ${clave} creado y programado para ${HORA_ENVIO.toISOString()}.`);
  }
  return ids;
}

export function asegurarCampanasAnoNuevo(): Promise<Record<Clave, string>> {
  if (!listas) {
    listas = preparar().catch((e) => {
      listas = null;
      throw e;
    });
  }
  return listas;
}

// ---------------------------------------------------------------------------
// Destinatarios
// ---------------------------------------------------------------------------

/** Clientes según el portal de pagos. Lanza error si no se pudo leer o vino vacía. */
export async function clientesDelPortal(): Promise<Array<{ email: string; nombre: string | null }>> {
  const base = (process.env.PORTAL_PAGOS_URL || 'https://pagos.aliminspa.cl').replace(/\/+$/, '');
  const res = await fetch(`${base}/api/webhooks/clientes-correo`, {
    headers: { Authorization: `Bearer ${firmarPara('clientes-correo')}` },
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`El portal de pagos respondió ${res.status} al pedir los clientes`);
  const json = (await res.json()) as { clientes?: Array<{ email?: string; nombre?: string | null }> };
  const clientes = (json.clientes || [])
    .map((c) => ({ email: normal(c.email), nombre: c.nombre || null }))
    .filter((c) => c.email);
  if (!clientes.length) throw new Error('El portal de pagos no entregó ningún cliente');
  return clientes;
}

export interface Resumen {
  destinatarios: Destinatario[];
  /** Fuera por correo mal escrito, baja o rebote. */
  fuera: number;
  /** Cuántos de los destinatarios no abren correos (solo leads). */
  noAbren?: number;
}

export async function destinatariosClientes(
  clientes: Array<{ email: string; nombre: string | null }>
): Promise<Resumen> {
  const unicos = new Map<string, string | null>();
  for (const c of clientes) if (!unicos.has(c.email) || !unicos.get(c.email)) unicos.set(c.email, c.nombre);

  // Si esa dirección también es un lead, valen su baja y su rebote.
  const res = await queryMain(
    `SELECT lower(trim(email)) AS email, min(id::text) AS id,
            bool_or("emailEnabled" IS FALSE OR "emailBounced" IS TRUE) AS no_escribir
       FROM "Lead" WHERE lower(trim(email)) = ANY($1) GROUP BY 1`,
    [Array.from(unicos.keys())]
  );
  const enCrm = new Map<string, { id: string; no_escribir: boolean }>(res.rows.map((r) => [r.email, r]));

  const destinatarios: Destinatario[] = [];
  let fuera = 0;
  unicos.forEach((nombre, email) => {
    const lead = enCrm.get(email);
    if (!isValidEmailSyntax(email) || lead?.no_escribir) fuera++;
    else destinatarios.push({ email, nombre, leadId: lead?.id || null });
  });
  return { destinatarios, fuera };
}

export async function destinatariosLeads(correosClientes: Set<string>): Promise<Resumen> {
  // Por dirección y no por lead: basta que una de sus fichas sea cliente, baja o rebote.
  const res = await queryMain(
    `SELECT lower(trim(email)) AS email,
            (array_agg(id::text ORDER BY "createdAt" DESC))[1] AS id,
            (array_agg("firstName" ORDER BY "createdAt" DESC))[1] AS nombre,
            bool_or(upper(COALESCE(status::text, '')) = ANY($1)) AS cliente,
            bool_or("emailEnabled" IS FALSE OR "emailBounced" IS TRUE) AS no_escribir
       FROM "Lead"
      WHERE email IS NOT NULL AND trim(email) <> ''
      GROUP BY 1
      ORDER BY max("createdAt") DESC`,
    [ESTADOS_CLIENTE]
  );
  const dormidos = new Set(Array.from(await emailsDormidos()).map(normal));
  const abren: Destinatario[] = [];
  const noAbren: Destinatario[] = [];
  let fuera = 0;
  for (const r of res.rows) {
    if (r.cliente || correosClientes.has(r.email)) continue;
    if (r.no_escribir || !isValidEmailSyntax(r.email)) fuera++;
    else (dormidos.has(r.email) ? noAbren : abren).push({ email: r.email, nombre: r.nombre, leadId: r.id });
  }
  return { destinatarios: [...abren, ...noAbren], fuera, noAbren: noAbren.length };
}

/** Los que recibieron la prueba de este correo, primero y una sola vez. */
export async function conCopias(campaignId: string, destinatarios: Destinatario[]): Promise<{ lista: Destinatario[]; copias: number }> {
  const res = await queryMarketing(
    `SELECT DISTINCT lower(trim(email)) AS email FROM campaign_logs WHERE campaign_id = $1 AND is_test IS TRUE`,
    [campaignId]
  );
  const equipo = new Set<string>(res.rows.map((r: { email: string }) => r.email).filter(isValidEmailSyntax));
  const copias = Array.from(equipo).map(
    (email) => destinatarios.find((d) => d.email === email) || { email, nombre: null, leadId: null }
  );
  return { lista: [...copias, ...destinatarios.filter((d) => !equipo.has(d.email))], copias: copias.length };
}

// ---------------------------------------------------------------------------
// Envío
// ---------------------------------------------------------------------------

/** HTML final para una persona: nombre, seguimiento, baja y modo oscuro. */
export function armarHtml(clave: Clave, d: Destinatario, logId: string, appUrl: string): string {
  let html = ponerNombre(CORREOS[clave].html, d.nombre);
  if (clave === 'leads' && d.leadId) {
    html = agregarUtm(html, { utm_source: 'email', utm_medium: 'masivo', utm_campaign: 'ano-nuevo-2027-leads' }, true);
    html = rewriteHtmlLinks(html, logId, appUrl);
    html = appendUnsubscribeFooter(html, d.leadId, d.email, appUrl);
  }
  const pixel = `<img src="${appUrl}/api/track/open?log_id=${logId}" width="1" height="1" alt="" style="display:none;" />`;
  return optimizeHtmlForDarkMode(html.replace('</body>', `${pixel}</body>`));
}

async function postear(cuerpo: Record<string, unknown>): Promise<string | null> {
  try {
    const res = await fetch(process.env.N8N_WEBHOOK_URL!, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(30000),
    });
    return res.ok ? null : `HTTP ${res.status}`;
  } catch (e) {
    return (e as Error).message;
  }
}

async function enviarLista(clave: Clave, campaignId: string, lista: Destinatario[], pausaMs: number) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://marketing.aliminspa.cl';
  const c = CORREOS[clave];
  let enviados = 0;
  let fallidos = 0;
  let yaEstaban = 0;

  for (let i = 0; i < lista.length; i++) {
    if (i % REVISAR_CANCELACION_CADA === 0) {
      const e = await queryMarketing(`SELECT programado_estado FROM campaigns WHERE id = $1`, [campaignId]);
      if (e.rows[0]?.programado_estado !== 'ENVIANDO') return { enviados, fallidos, yaEstaban, cancelado: true };
    }
    const d = lista[i];
    let logId: string | null = null;
    try {
      const log = await queryMarketing(
        `INSERT INTO campaign_logs (campaign_id, lead_id, email, status)
         SELECT $1::uuid, $2::uuid, $3::varchar, 'PENDING'
          WHERE NOT EXISTS (
            SELECT 1 FROM campaign_logs
             WHERE campaign_id = $1::uuid AND lower(email) = lower($3::varchar)
               AND is_test IS NOT TRUE AND status <> 'FAILED')
         RETURNING id`,
        [campaignId, d.leadId || SIN_LEAD, d.email]
      );
      logId = log.rows[0]?.id || null;
      if (!logId) {
        yaEstaban++;
        continue;
      }
      const cuerpo = {
        log_id: logId,
        campaign_id: campaignId,
        title: c.nombre,
        email: d.email,
        subject: c.asunto,
        html: armarHtml(clave, d, logId, appUrl),
        senderIndex: i % 5,
        senderName: 'Alimin Inmobiliaria',
        lead_id: d.leadId || SIN_LEAD,
        appUrl,
      };
      const error = await postear(cuerpo);
      await queryMarketing(
        `UPDATE campaign_logs SET status = CASE WHEN status = 'PENDING' THEN $2 ELSE status END, sent_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [logId, error ? 'FAILED' : 'SENT']
      );
      if (error) {
        fallidos++;
        console.error(`[ano-nuevo] ${clave}: un envío falló (${error}).`);
      } else enviados++;
    } catch (e) {
      fallidos++;
      console.error(`[ano-nuevo] ${clave}: un envío falló:`, (e as Error).message);
    }
    await esperar(pausaMs);
  }
  return { enviados, fallidos, yaEstaban, cancelado: false };
}

const enCurso = new Set<Clave>();

async function anotar(id: string, detalle: string) {
  await queryMarketing(`UPDATE campaigns SET programado_detalle = $2 WHERE id = $1`, [id, detalle]);
}

async function lanzar(clave: Clave, id: string, ahora: Date, pausaMs: number): Promise<void> {
  const estado = (await queryMarketing(`SELECT programado_estado FROM campaigns WHERE id = $1`, [id])).rows[0]
    ?.programado_estado;
  if (estado !== 'PROGRAMADA' && estado !== 'ENVIANDO') return;
  if (ahora >= HORA_LIMITE) {
    await queryMarketing(
      `UPDATE campaigns SET programado_estado = 'VENCIDA', programado_detalle = COALESCE(programado_detalle || ' · ', '') || 'Pasó el mediodía del 1 de enero' WHERE id = $1`,
      [id]
    );
    return;
  }
  if (!process.env.N8N_WEBHOOK_URL) return anotar(id, 'Falta N8N_WEBHOOK_URL');

  let clientes: Array<{ email: string; nombre: string | null }> = [];
  try {
    clientes = await clientesDelPortal();
  } catch (e) {
    const motivo = (e as Error).message;
    console.error(`[ano-nuevo] ${clave}: ${motivo}`);
    // Se reintenta en la próxima revisión. Los leads no esperan más allá de las 00:30.
    if (clave === 'clientes' || ahora < LEADS_ESPERAN_HASTA) return anotar(id, `Esperando la lista de clientes: ${motivo}`);
  }

  const { destinatarios, fuera } =
    clave === 'clientes'
      ? await destinatariosClientes(clientes)
      : await destinatariosLeads(new Set(clientes.map((c) => c.email)));
  const cupo = Math.max(0, LIMITE_DIARIO - (await getTodaySentCount()));
  // Sin los que ya lo recibieron: tras un reinicio, el cupo que queda es solo para los que faltan.
  const ya = await queryMarketing(
    `SELECT DISTINCT lower(email) AS email FROM campaign_logs
      WHERE campaign_id = $1 AND is_test IS NOT TRUE AND status <> 'FAILED'`,
    [id]
  );
  const recibidos = new Set(ya.rows.map((r: { email: string }) => r.email));
  const lista = (await conCopias(id, destinatarios)).lista.filter((d) => !recibidos.has(d.email)).slice(0, cupo);

  const tomada = await queryMarketing(
    `UPDATE campaigns SET programado_estado = 'ENVIANDO', programado_detalle = $2
      WHERE id = $1 AND programado_estado IN ('PROGRAMADA', 'ENVIANDO') RETURNING id`,
    [id, `Enviando a ${lista.length}`]
  );
  if (!tomada.rowCount) return;
  console.log(`[ano-nuevo] ${clave}: parte el envío a ${lista.length} (${fuera} fuera).`);

  const total = { enviados: 0, fallidos: 0 };
  // Segunda vuelta solo para los que fallaron: los demás ya están anotados.
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    const r = await enviarLista(clave, id, lista, pausaMs);
    total.enviados += r.enviados;
    total.fallidos = r.fallidos;
    if (r.cancelado) {
      await anotar(id, `Detenida: ${total.enviados} enviados`);
      return;
    }
    if (!r.fallidos) break;
  }
  await queryMarketing(
    `UPDATE campaigns SET programado_estado = 'LANZADA', programado_detalle = $2 WHERE id = $1 AND programado_estado = 'ENVIANDO'`,
    [id, `${total.enviados} enviados, ${total.fallidos} fallidos, ${fuera} fuera por baja, rebote o dirección inválida`]
  );
  console.log(`[ano-nuevo] ${clave}: ${total.enviados} enviados, ${total.fallidos} fallidos.`);
}

/** La llama el temporizador de instrumentation.ts. Antes de la hora solo mira el reloj. */
export async function revisarAnoNuevo(ahora: Date = new Date(), pausaMs: number = PAUSA_MS): Promise<void> {
  if (!anoNuevoActivo() || ahora < HORA_ENVIO) return;
  const ids = await asegurarCampanasAnoNuevo();
  await Promise.all(
    (Object.keys(CORREOS) as Clave[]).map(async (clave) => {
      if (enCurso.has(clave)) return;
      enCurso.add(clave);
      try {
        await lanzar(clave, ids[clave], ahora, pausaMs);
      } catch (e) {
        console.error(`[ano-nuevo] ${clave}: falló la revisión:`, e);
      } finally {
        enCurso.delete(clave);
      }
    })
  );
}
