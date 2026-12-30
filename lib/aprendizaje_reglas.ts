/**
 * Qué puede aprender Ali sola y qué necesita el visto bueno del equipo
 * (Nicolás, 30-12-2026). Va en código y no solo en el criterio de la IA: si la
 * IA no se da cuenta de que algo es delicado, estas palabras lo frenan igual.
 * Sin imports, para poder probarlo aparte.
 */

export type Delicado = 'precio_o_pago' | 'fechas_o_plazos' | 'legal' | 'contacto' | 'contradice' | 'dudoso';

export const DELICADO_ETIQUETA: Record<Delicado, string> = {
  precio_o_pago: 'habla de precios o formas de pago',
  fechas_o_plazos: 'habla de fechas o plazos',
  legal: 'habla de roles, escrituras o permisos',
  contacto: 'incluye un teléfono, correo o enlace',
  contradice: 'contradice algo que Ali ya sabe',
  dudoso: 'la IA no quedó segura de haberlo entendido bien',
};

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const PATRONES: [Delicado, RegExp][] = [
  [
    'precio_o_pago',
    /\$|%|\buf\b|\bpesos?\b|\bmillon(es)?\b|\blucas?\b|\d{1,3}(\.\d{3})+|\bprecios?\b|\bvalor(es)?\b|\bcuesta|\bcuotas?\b|(?<!\ba )\bpie\b|\bminipie\b|\bcredito|\bcontado\b|\bdescuent|\brebaj|\bpromoci|\bofertas?\b|\bgratis\b|\bgratuit|\bregal|\binteres(es)?\b(?! en)|\bdicom\b|\brenta\b|\bfinanci|\breservas?\b|\breservar|\babono|\bpag(o|os|ar|a|an|as|ando|ado|ados)\b|\bdevol|\bdevuelv|\bcomision|\bgastos? comun/,
  ],
  [
    'fechas_o_plazos',
    /\bentreg(a|as|amos|an|ar|ado|ados|aremos|ara|aran)\b|\b20[2-9]\d\b|\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b|\bplazos?\b|\bsemestre|\btrimestre|\b\d+\s*(dias?|semanas?|mes(es)?|anos?)\b|\bproxim[oa]s? (semana|mes|ano)|\bvence/,
  ],
  [
    'legal',
    /\brol(es)?\b|\bescritura|\brecepcion\b|\bpermisos?\b|\bsubdivi|\bpromesa|\bdom\b|\bsag\b|\bconservador|\bnotari|\bhipotec|\bmunicip|\bcertifica|\bley\b|\baprobad|\bautoriza|\bderechos\b|\bdominio\b|\bplan regulador|\bcontrato|\bclausula|\bregulariza/,
  ],
  ['contacto', /https?:\/\/|\bwww\.|\S+@\S+\.\S+|(\+?56)?[\s-]?9[\s-]?\d{4}[\s-]?\d{4}/],
];

/** Temas delicados que aparecen en estos textos. */
export function temasDelicados(...textos: string[]): Delicado[] {
  const t = sinTildes(textos.join('\n'));
  return PATRONES.filter(([, re]) => re.test(t)).map(([d]) => d);
}

const plano = (t: string) => sinTildes(t).replace(/[^a-z0-9ñ]+/g, ' ').trim();

/**
 * ¿La cita está de verdad en lo que escribió la persona del equipo? Evita que
 * Ali aprenda algo que inventó la IA o que dijo el cliente.
 */
export function citaValida(cita: string, respuestaManual: string) {
  const c = plano(cita);
  return c.length >= 8 && plano(respuestaManual).includes(c);
}

/** Saca teléfonos y correos de un texto que va al grupo de WhatsApp. */
export function sinDatosPersonales(t: string) {
  return t.replace(/\S+@\S+\.\S+/g, '[correo]').replace(/\+?\d[\d\s-]{7,}\d/g, '[teléfono]');
}
