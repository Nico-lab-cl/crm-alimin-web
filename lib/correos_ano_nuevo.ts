/**
 * Los dos correos de año nuevo 2027 (pedido del 30-12-2026): uno para los
 * clientes del portal de pagos y otro para los leads. Siguen el formato de los
 * correos del equipo: una pieza gráfica cortada en imágenes, cada trozo con su
 * enlace, y casi nada de texto escrito.
 *
 * El de clientes es solo un saludo: no habla de cuotas, pagos ni promociones,
 * porque también les llega a quienes están en mora y a quienes ya terminaron
 * de pagar. El de leads invita a visitar los terrenos, sin precios.
 *
 * Las imágenes son ano-nuevo-*.jpg en public/img/sec, a 1200 px (el doble de
 * como se ven). Como el mensaje va dentro de ellas, el alt lo repite completo:
 * es lo que lee quien tiene las imágenes bloqueadas.
 *
 * MARCA_NOMBRE se reemplaza por " Camila" al enviar. Va en el texto que se ve
 * en la bandeja junto al asunto; sin nombre queda "Hola,".
 */

const SITIO = 'https://aliminspa.cl';
const IMG = 'https://marketing.aliminspa.cl/img/sec';
const ICONOS = `${SITIO}/assets/email`;

const VERDE = '#2d544c';
const VERDE_FIRMA = '#4ba646';
const FONDO_SUAVE = '#f1f7f2';
const SUAVE = '#6b7c78';
/** El verde oscuro del cielo en ano-nuevo-fuegos.jpg: une la foto con las redes. */
const NOCHE = '#07201b';

export const MARCA_NOMBRE = '<!--NOMBRE-->';

const REDES = [
  ['Sitio web', SITIO, 'web'],
  ['Instagram', 'https://www.instagram.com/inmobiliaria.alimin/', 'instagram'],
  ['Facebook', 'https://www.facebook.com/alimininmobiliaria/', 'facebook'],
  ['TikTok', 'https://www.tiktok.com/@inmobiliaria.alimin', 'tiktok'],
  ['YouTube', 'https://www.youtube.com/@alimininmobiliaria', 'youtube'],
];

/**
 * Enlace al sitio con sus UTM. El contenido dice qué parte del correo se tocó
 * ("boton-agendar-lomas"), así se comparan los botones entre sí. Va con "&" y no
 * "&amp;" porque el enlace de seguimiento copia la dirección tal cual.
 */
function conUtm(ruta: string, campana: string, contenido: string): string {
  return `${SITIO}${ruta}?utm_source=email&utm_medium=masivo&utm_campaign=${campana}&utm_content=${contenido}`;
}

const UTM_CLIENTES = 'ano-nuevo-2027-clientes';
const UTM_LEADS = 'ano-nuevo-2027-leads';

interface Trozo {
  img: string;
  alt: string;
  url?: string;
  /** Ancho con que se ve, en px. 600 es el correo completo. */
  ancho?: number;
  fondo?: string;
}

/** Una celda con un trozo de la pieza. El fondo tapa la línea que puede quedar entre trozos. */
function celda({ img, alt, url, ancho = 600, fondo = FONDO_SUAVE }: Trozo): string {
  const color = fondo === FONDO_SUAVE ? VERDE : '#ffffff';
  const imagen = `<img src="${IMG}/ano-nuevo-${img}.jpg" alt="${alt}" width="${ancho}" style="display:block;width:100%;height:auto;border:0;font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:28px;font-weight:bold;text-align:left;color:${color};">`;
  return `<td bgcolor="${fondo}" width="${ancho}" style="width:${(ancho / 600) * 100}%;background:${fondo};font-size:0;line-height:0;">${
    url ? `<a href="${url}" target="_blank" style="text-decoration:none;color:${color};">${imagen}</a>` : imagen
  }</td>`;
}

/** Una fila de la pieza, con uno o más trozos lado a lado. */
function fila(...trozos: Trozo[]): string {
  return `<tr><td style="padding:0;font-size:0;line-height:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;"><tr>${trozos
    .map(celda)
    .join('')}</tr></table></td></tr>`;
}

function marco(campana: string, preheader: string, filas: string[], pie = ''): string {
  const relleno = '&#847;&zwnj;&nbsp;'.repeat(90);
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Feliz año nuevo 2027</title></head>
<body style="margin:0;padding:0;background:#f2f4f3;">
<!-- PREHEADER --><div style="display:none;font-size:1px;color:#f2f4f3;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${preheader}${relleno}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f4f3;">
<tr><td align="center" style="padding:16px 8px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;background:${FONDO_SUAVE};">
    ${filas.join('\n    ')}
    ${fila({ img: 'fuegos', alt: 'Por un gran 2027', fondo: NOCHE })}
    <tr><td bgcolor="${NOCHE}" style="background:${NOCHE};padding:6px 0 26px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td width="7%" style="width:7%;font-size:0;line-height:0;">&nbsp;</td><td align="left">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        ${REDES.map(
          ([nombre, url, icono]) =>
            `<td style="padding:0 14px 0 0;"><a href="${nombre === 'Sitio web' ? conUtm('/', campana, 'icono-web') : url}" target="_blank" title="${nombre}" style="text-decoration:none;"><img src="${ICONOS}/${icono}.png" width="38" height="38" alt="${nombre}" style="display:block;width:38px;height:38px;border:0;"></a></td>`
        ).join('\n        ')}
      </tr></table>
      </td></tr></table>
    </td></tr>
    ${fila({ img: 'firma', alt: 'Tu terreno, tu futuro.', url: conUtm('/', campana, 'firma'), fondo: VERDE_FIRMA })}
  </table>
  ${pie}
</td></tr></table>
</body></html>`;
}

export const CORREO_CLIENTES = {
  nombre: 'Año nuevo 2027 · Clientes (sale solo el 01-01 a las 00:00)',
  asunto: '¡Feliz 2027! Gracias por confiar en Alimin',
  html: marco(
    UTM_CLIENTES,
    `Hola${MARCA_NOMBRE}, un abrazo de todo el equipo para ti y los tuyos.`,
    [
      fila({
        img: 'clientes-portada',
        alt: 'Feliz año nuevo 2027. Gracias por confiar en nosotros. Detrás de cada terreno hay un sueño. Gracias por confiarnos el tuyo. Tu confianza es nuestro mejor regalo. Que este nuevo año te traiga momentos felices junto a quienes más quieres, y te acerque a todo lo que te propongas. Con cariño, el equipo de Alimin.',
        url: conUtm('/', UTM_CLIENTES, 'portada'),
      }),
      fila({ img: 'clientes-deseos', alt: 'Este 2027 te deseamos salud, familia y proyectos.' }),
    ],
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;"><tr>
    <td align="left" style="padding:18px 7% 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:${SUAVE};">Recibes este saludo porque eres cliente de Alimin Inmobiliaria.<br>Si prefieres no recibir más saludos por correo, responde &laquo;no quiero recibir más correos&raquo;.</td>
  </tr></table>`
  ),
};

export const CORREO_LEADS = {
  nombre: 'Año nuevo 2027 · Leads (sale solo el 01-01 a las 00:00)',
  asunto: '¡Feliz 2027! Un saludo de Alimin',
  html: marco(UTM_LEADS, `Hola${MARCA_NOMBRE}, que este año te acerque a lo que quieres construir.`, [
    fila({
      img: 'leads-portada',
      alt: 'Feliz año nuevo 2027. Que sea un año para cumplir tus proyectos. Que el 2027 llegue con buenas noticias, más tiempo con los tuyos y ganas de empezar algo nuevo. Un abrazo grande para ti y tu familia. Con cariño, el equipo de Alimin.',
      url: conUtm('/', UTM_LEADS, 'portada'),
    }),
    fila({
      img: 'leads-invitacion',
      alt: '¿Está en tus planes un terreno cerca del mar? Ven a conocer los nuestros en El Tabo.',
    }),
    fila(
      { img: 'leads-lomas', alt: 'Lomas del Mar, 200 y 390 m². Agendar visita.', url: conUtm('/agendar-visita', UTM_LEADS, 'boton-agendar-lomas'), ancho: 300 },
      { img: 'leads-arena', alt: 'Arena y Sol, 200 m². Agendar visita.', url: conUtm('/agendar-visita-arenas', UTM_LEADS, 'boton-agendar-arena'), ancho: 300 }
    ),
  ]),
};

/** Con RegExp y no literal: el tsconfig no fija target y tsc rechaza la marca "u". */
const SOLO_LETRAS = new RegExp('^\\p{L}{3,15}$', 'u');

/** Palabras que aparecen en el campo nombre y no son un nombre. */
const NO_ES_NOMBRE = new Set([
  'test', 'prueba', 'cliente', 'lead', 'usuario', 'sin', 'nombre', 'contacto', 'instagram', 'facebook', 'whatsapp',
  'messenger', 'web', 'señor', 'señora', 'don', 'doña', 'sociedad', 'inmobiliaria', 'comercial', 'inversiones', 'empresa',
]);

/**
 * Primer nombre listo para saludar ("CAMILA ROJAS" -> "Camila"), o '' si lo
 * que hay no parece un nombre: mejor "Hola," que "Hola 🌸xX,".
 */
export function primerNombre(crudo: string | null | undefined): string {
  const palabra = String(crudo || '').normalize('NFC').trim().split(/\s+/)[0] || '';
  if (!SOLO_LETRAS.test(palabra)) return '';
  // Sin vocales no es un nombre ("Xyz", "Jjjj").
  if (!/[aeiouyáéíóúü]/i.test(palabra)) return '';
  const min = palabra.toLocaleLowerCase('es');
  if (NO_ES_NOMBRE.has(min)) return '';
  return min.charAt(0).toLocaleUpperCase('es') + min.slice(1);
}

export function ponerNombre(html: string, nombre: string | null | undefined): string {
  const n = primerNombre(nombre);
  return html.split(MARCA_NOMBRE).join(n ? ` ${n}` : '');
}
