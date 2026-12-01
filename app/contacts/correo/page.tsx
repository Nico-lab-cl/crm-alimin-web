'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bot,
  ExternalLink,
  FileText,
  Inbox,
  Mail,
  Paperclip,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  ThumbsDown,
  ThumbsUp,
  UserPlus,
  X,
} from 'lucide-react';

/**
 * Bandeja de correo bienesraices@aliminspa.cl (Nicolás, 29-11-2026).
 *
 * Para ver lo que llega y lo que hace Ali, con las categorías de Gmail
 * (Principal, Notificaciones, Promociones, Social, Foros) y las etiquetas de
 * Ali (respondió, postventa, para revisar, en pausa, bajas, ignorados).
 * Decisiones:
 *   - Se lee en vivo desde Gmail a través del CRM móvil (lib/correo_bandeja.ts).
 *   - Abrir un correo aquí NO lo marca como leído en Gmail.
 *   - Se responde con una de las firmas guardadas (Email Marketing → Firmas);
 *     responder deja a Ali en pausa con ese contacto hasta que alguien la
 *     reactive. Se pueden adjuntar planos y guías, o un archivo propio.
 *   - Cada respuesta de Ali tiene 👍/👎 (va a Agentes IA → Pruebas del equipo).
 *   - Cada hilo se enlaza con la ficha del contacto; si no existe, "Crear contacto".
 * Este CRM entra con una contraseña compartida: la firma elegida dice quién responde.
 */

const FIRMA_GUARDADA = 'correo_firma_id';
const NOMBRE_GUARDADO = 'correo_nombre';
const INTERVALO_MS = 60_000;
const MAX_ARCHIVO = 8 * 1024 * 1024;

const GRUPOS: { titulo: string | null; categorias: { id: string; nombre: string }[] }[] = [
  {
    titulo: null,
    categorias: [
      { id: 'principal', nombre: 'Principal' },
      { id: 'notificaciones', nombre: 'Notificaciones' },
      { id: 'promociones', nombre: 'Promociones' },
      { id: 'social', nombre: 'Social' },
      { id: 'foros', nombre: 'Foros' },
      { id: 'enviados', nombre: 'Enviados' },
      { id: 'todos', nombre: 'Todos' },
    ],
  },
  {
    titulo: 'Ali',
    categorias: [
      { id: 'ali_respondido', nombre: 'Ali respondió' },
      { id: 'ali_redes', nombre: 'Desde redes' },
      { id: 'ali_postventa', nombre: 'Postventa' },
      { id: 'ali_comercial', nombre: 'Comercial' },
      { id: 'ali_revisar', nombre: 'Para revisar' },
      { id: 'ali_pausada', nombre: 'Ali en pausa' },
      { id: 'ali_baja', nombre: 'Bajas' },
      { id: 'ali_ignorado', nombre: 'Ignorados por Ali' },
    ],
  },
  { titulo: null, categorias: [{ id: 'spam', nombre: 'Spam' }] },
];

const DOCUMENTOS = [
  { id: 'plano_lomas_del_mar', nombre: 'Plano Lomas del Mar' },
  { id: 'plano_arena_y_sol', nombre: 'Plano Arena y Sol' },
  { id: 'brochure_lomas_del_mar', nombre: 'Guía Lomas del Mar' },
  { id: 'brochure_arena_y_sol', nombre: 'Guía Arena y Sol' },
];

/** Color de cada etiqueta de Ali. */
const ETIQUETA_ESTILO: Record<string, string> = {
  'Ali/Respondido': 'bg-violet-100 text-violet-700 border-violet-200',
  'Ali/Borrador': 'bg-violet-50 text-violet-600 border-violet-200',
  'Ali/Postventa': 'bg-amber-100 text-amber-800 border-amber-200',
  'Ali/Revisar': 'bg-rose-100 text-rose-700 border-rose-200',
  'Ali/Pausada': 'bg-slate-200 text-slate-700 border-slate-300',
  'Ali/Baja': 'bg-slate-100 text-slate-600 border-slate-200',
  'Ali/Ignorado': 'bg-slate-50 text-slate-400 border-slate-200',
  'Ali/Equipo': 'bg-emerald-100 text-emerald-700 border-emerald-200',
  'Ali/Comercial': 'bg-sky-100 text-sky-800 border-sky-200',
};

interface Persona {
  nombre: string | null;
  email: string;
}
interface HiloResumen {
  id: string;
  asunto: string;
  snippet: string;
  fecha: string;
  cantidad: number;
  noLeido: boolean;
  contraparte: Persona;
  ultimoNuestro: boolean;
  etiquetasAli: string[];
  borrador: boolean;
  lead: { id: string; nombre: string | null } | null;
  respondioAli: boolean;
}
interface MensajeHilo {
  id: string;
  de: Persona;
  para: string;
  cc: string;
  asunto: string;
  fecha: string;
  nuestro: boolean;
  crmMessageId: string | null;
  borrador: boolean;
  etiquetasAli: string[];
  html: string;
  texto: string;
  adjuntos: { id: string; nombre: string; mime: string; tamano: number }[];
}
interface Hilo {
  id: string;
  asunto: string;
  contraparte: Persona;
  lead: { id: string; nombre: string | null } | null;
  conversationId: string | null;
  pausa: { desde: string; por: string | null; motivo: string | null } | null;
  mensajes: MensajeHilo[];
}
interface Firma {
  id: string;
  name: string;
  html_content: string;
  personal_info?: { name?: string; job_title?: string } | null;
  is_active?: boolean;
}
type VotoAli = { voto: 'bien' | 'mal'; correccion: string | null; autor: string | null };

const decodificarEntidades = (s: string) =>
  s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

function fechaCorta(iso: string) {
  const d = new Date(iso);
  const hoy = new Date();
  if (d.toDateString() === hoy.toDateString()) return d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', ...(d.getFullYear() !== hoy.getFullYear() ? { year: 'numeric' } : {}) });
}
const fechaLarga = (iso: string) =>
  new Date(iso).toLocaleString('es-CL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const nombreDe = (p: Persona) => p.nombre || p.email || '(desconocido)';
const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

async function api<T>(accion: string, cuerpo: unknown): Promise<T> {
  const res = await fetch(`/api/correo/${accion}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
  return d as T;
}

/* ── Etiquetas de Ali ──────────────────────────────────────────────────── */

function Etiquetas({ lista }: { lista: string[] }) {
  if (!lista.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {lista
        .filter((e) => e !== 'Ali/Visto')
        .map((e) => (
          <span key={e} className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${ETIQUETA_ESTILO[e] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
            {e.replace('Ali/', '')}
          </span>
        ))}
    </span>
  );
}

/* ── Correo en HTML, aislado ───────────────────────────────────────────── */

/**
 * El HTML del correo va en un iframe sin scripts (sandbox): no puede tocar el
 * CRM. Los enlaces abren en otra pestaña. La altura se ajusta al contenido.
 */
function CuerpoCorreo({ html }: { html: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [alto, setAlto] = useState(120);
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#2b2f2b;word-break:break-word}img{max-width:100%;height:auto}blockquote{margin:8px 0 8px 4px;padding-left:10px;border-left:2px solid #cbd6e2;color:#6b726b}</style></head><body>${html}</body></html>`;
  const medir = () => {
    const b = ref.current?.contentDocument?.body;
    if (b) setAlto(Math.min(Math.max(b.scrollHeight + 16, 60), 4000));
  };
  return (
    <iframe
      ref={ref}
      title="Contenido del correo"
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={doc}
      onLoad={() => {
        medir();
        setTimeout(medir, 400);
      }}
      style={{ width: '100%', height: alto, border: 0 }}
    />
  );
}

/* ── 👍/👎 a Ali ──────────────────────────────────────────────────────── */

function CalificarAli({ actual, onCalificar }: { actual: VotoAli | undefined; onCalificar: (voto: 'bien' | 'mal' | null, correccion?: string) => Promise<boolean> }) {
  const [escribiendo, setEscribiendo] = useState(false);
  const [correccion, setCorreccion] = useState(actual?.correccion || '');
  const [guardando, setGuardando] = useState(false);
  const votar = async (voto: 'bien' | 'mal' | null, texto?: string) => {
    setGuardando(true);
    const ok = await onCalificar(voto, texto);
    setGuardando(false);
    if (ok) setEscribiendo(false);
  };
  return (
    <div className="mt-2 pt-2 border-t border-violet-200/70 text-[11px] text-slate-500">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-violet-700">¿Cómo respondió Ali?</span>
        <button
          type="button"
          disabled={guardando}
          onClick={() => votar(actual?.voto === 'bien' ? null : 'bien')}
          title="Ali respondió bien"
          className={`p-1 rounded ${actual?.voto === 'bien' ? 'bg-emerald-100 text-emerald-700' : 'hover:bg-violet-100'}`}
        >
          <ThumbsUp size={13} />
        </button>
        <button
          type="button"
          disabled={guardando}
          onClick={() => {
            if (actual?.voto === 'mal' && !escribiendo) return votar(null);
            setEscribiendo(true);
          }}
          title="Ali respondió mal: escribe qué debió decir"
          className={`p-1 rounded ${actual?.voto === 'mal' ? 'bg-rose-100 text-rose-700' : 'hover:bg-violet-100'}`}
        >
          <ThumbsDown size={13} />
        </button>
        {actual?.autor && <span>calificó {actual.autor}</span>}
      </div>
      {actual?.voto === 'mal' && actual.correccion && !escribiendo && <p className="mt-1 text-rose-700 whitespace-pre-wrap">Debió decir: {actual.correccion}</p>}
      {escribiendo && (
        <div className="mt-1.5 space-y-1.5">
          <textarea
            value={correccion}
            onChange={(e) => setCorreccion(e.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="¿Qué debió decir Ali? (opcional, pero ayuda mucho)"
            className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-xs text-[#33475b] outline-none focus:ring-2 focus:ring-rose-100"
          />
          <div className="flex gap-2">
            <button type="button" disabled={guardando} onClick={() => votar('mal', correccion)} className="px-2.5 py-1 rounded-md bg-rose-600 text-white font-semibold disabled:opacity-50">
              {guardando ? 'Guardando...' : 'Guardar 👎'}
            </button>
            <button type="button" onClick={() => setEscribiendo(false)} className="px-2.5 py-1 rounded-md hover:bg-slate-100">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Página ────────────────────────────────────────────────────────────── */

export default function BandejaCorreoPage() {
  const [categoria, setCategoria] = useState('principal');
  const [busqueda, setBusqueda] = useState('');
  const [buscando, setBuscando] = useState('');
  const [hilos, setHilos] = useState<HiloResumen[]>([]);
  const [siguiente, setSiguiente] = useState<string | null>(null);
  const [noLeidos, setNoLeidos] = useState<Record<string, number>>({});
  const [conectado, setConectado] = useState<boolean | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorLista, setErrorLista] = useState<string | null>(null);

  const [hiloId, setHiloId] = useState<string | null>(null);
  const [hilo, setHilo] = useState<Hilo | null>(null);
  const [cargandoHilo, setCargandoHilo] = useState(false);
  const [errorHilo, setErrorHilo] = useState<string | null>(null);
  const [votos, setVotos] = useState<Record<string, VotoAli>>({});

  const [firmas, setFirmas] = useState<Firma[]>([]);
  const [firmaId, setFirmaId] = useState('');
  const [texto, setTexto] = useState('');
  const [docs, setDocs] = useState<string[]>([]);
  const [archivos, setArchivos] = useState<{ nombre: string; mime: string; base64: string; tamano: number }[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [accionando, setAccionando] = useState(false);
  const archivoRef = useRef<HTMLInputElement>(null);

  // Sin firma guardada se responde con el nombre escrito (el CRM móvil arma una firma simple).
  const [nombreLibre, setNombreLibre] = useState('');
  const firma = firmas.find((f) => f.id === firmaId) || null;
  const quien = firma ? firma.personal_info?.name || firma.name : nombreLibre.trim();

  /* Lista */
  const cargarLista = useCallback(
    async (opciones: { mas?: boolean; silencioso?: boolean } = {}) => {
      if (!opciones.silencioso) setCargando(true);
      setErrorLista(null);
      try {
        const r = await api<{ hilos: HiloResumen[]; siguiente: string | null; noLeidos: Record<string, number>; conexion: { conectado: boolean } }>('lista', {
          categoria,
          q: buscando,
          pageToken: opciones.mas ? siguiente : null,
        });
        setConectado(r.conexion?.conectado ?? true);
        setHilos((prev) => (opciones.mas ? [...prev, ...r.hilos] : r.hilos));
        setSiguiente(r.siguiente);
        if (!opciones.mas && r.noLeidos) setNoLeidos(r.noLeidos);
      } catch (e) {
        setErrorLista((e as Error).message);
      } finally {
        setCargando(false);
      }
    },
    [categoria, buscando, siguiente]
  );

  // Se recarga al cambiar de categoría o búsqueda (no al cambiar "siguiente").
  const cargarRef = useRef(cargarLista);
  cargarRef.current = cargarLista;
  useEffect(() => {
    cargarRef.current();
  }, [categoria, buscando]);
  useEffect(() => {
    const t = setInterval(() => cargarRef.current({ silencioso: true }), INTERVALO_MS);
    return () => clearInterval(t);
  }, []);

  /* Enlaces desde la ficha: ?q=<correo> o ?mensaje=<id de Gmail> */
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const q = p.get('q');
    if (q) {
      setCategoria('todos');
      setBusqueda(q);
      setBuscando(q);
    }
    const mensaje = p.get('mensaje');
    if (mensaje) abrirHilo({ messageId: mensaje });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Firmas */
  useEffect(() => {
    fetch('/api/signatures')
      .then((r) => r.json())
      .then((lista: Firma[]) => {
        if (!Array.isArray(lista)) return;
        setFirmas(lista);
        let guardada = '';
        try {
          guardada = window.localStorage.getItem(FIRMA_GUARDADA) || '';
        } catch {}
        if (guardada && lista.some((f) => f.id === guardada)) setFirmaId(guardada);
      })
      .catch(() => {});
    try {
      setNombreLibre(window.localStorage.getItem(NOMBRE_GUARDADO) || '');
    } catch {}
  }, []);
  const escribirNombre = (v: string) => {
    setNombreLibre(v);
    try {
      window.localStorage.setItem(NOMBRE_GUARDADO, v);
    } catch {}
  };
  const elegirFirma = (id: string) => {
    setFirmaId(id);
    try {
      window.localStorage.setItem(FIRMA_GUARDADA, id);
    } catch {}
  };

  /* Hilo */
  const cargarVotos = useCallback(async (conversationId: string | null) => {
    if (!conversationId) return setVotos({});
    try {
      const r = await fetch(`/api/correo/calificar?conversationId=${encodeURIComponent(conversationId)}`).then((x) => x.json());
      setVotos(r.votos || {});
    } catch {
      setVotos({});
    }
  }, []);

  const abrirHilo = useCallback(
    async (ref: { threadId?: string; messageId?: string }) => {
      setCargandoHilo(true);
      setErrorHilo(null);
      setAviso(null);
      if (ref.threadId) setHiloId(ref.threadId);
      try {
        const h = await api<Hilo>('hilo', ref);
        setHilo(h);
        setHiloId(h.id);
        cargarVotos(h.conversationId);
      } catch (e) {
        setErrorHilo((e as Error).message);
        setHilo(null);
      } finally {
        setCargandoHilo(false);
      }
    },
    [cargarVotos]
  );

  const calificar = async (messageId: string, voto: 'bien' | 'mal' | null, correccion?: string) => {
    if (!hilo?.conversationId) return false;
    if (!quien) {
      setAviso({ ok: false, texto: 'Elige tu firma o escribe tu nombre abajo para que quede quién calificó.' });
      return false;
    }
    try {
      const res = await fetch('/api/correo/calificar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: hilo.conversationId, messageId, voto, correccion, asesor: quien }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'No se pudo guardar');
      setVotos(d.votos || {});
      return true;
    } catch (e) {
      setAviso({ ok: false, texto: (e as Error).message });
      return false;
    }
  };

  /* Acciones del contacto */
  const cambiarPausa = async (accion: 'pausar' | 'reactivar') => {
    if (!hilo) return;
    setAccionando(true);
    try {
      await api('pausa', { email: hilo.contraparte.email, nombre: hilo.contraparte.nombre, accion, quien: quien || 'Alguien del equipo' });
      await abrirHilo({ threadId: hilo.id });
    } catch (e) {
      setAviso({ ok: false, texto: (e as Error).message });
    } finally {
      setAccionando(false);
    }
  };
  const crearContacto = async () => {
    if (!hilo) return;
    setAccionando(true);
    try {
      await api('contacto', { email: hilo.contraparte.email, nombre: hilo.contraparte.nombre, quien: quien || 'Alguien del equipo' });
      await abrirHilo({ threadId: hilo.id });
      setAviso({ ok: true, texto: 'Contacto creado.' });
    } catch (e) {
      setAviso({ ok: false, texto: (e as Error).message });
    } finally {
      setAccionando(false);
    }
  };

  /* Responder */
  const agregarArchivos = async (lista: FileList | null) => {
    if (!lista) return;
    const nuevos: { nombre: string; mime: string; base64: string; tamano: number }[] = [];
    for (const f of Array.from(lista)) {
      if (f.size > MAX_ARCHIVO) {
        setAviso({ ok: false, texto: `${f.name} pesa más de 8 MB.` });
        continue;
      }
      const base64 = await new Promise<string>((ok, mal) => {
        const r = new FileReader();
        r.onload = () => ok(String(r.result).split(',')[1] || '');
        r.onerror = () => mal(r.error);
        r.readAsDataURL(f);
      });
      nuevos.push({ nombre: f.name, mime: f.type || 'application/octet-stream', base64, tamano: f.size });
    }
    setArchivos((prev) => [...prev, ...nuevos].slice(0, 5));
    if (archivoRef.current) archivoRef.current.value = '';
  };

  const enviar = async () => {
    if (!hilo) return;
    if (!quien) return setAviso({ ok: false, texto: 'Elige tu firma o escribe tu nombre.' });
    if (!texto.trim()) return setAviso({ ok: false, texto: 'Escribe la respuesta.' });
    if (!window.confirm(`¿Enviar la respuesta a ${hilo.contraparte.email}? Ali quedará en pausa con este contacto.`)) return;
    setEnviando(true);
    setAviso(null);
    try {
      await api('responder', {
        threadId: hilo.id,
        texto,
        quien,
        firmaHtml: firma ? firma.html_content : null,
        firmaTexto: firma ? `--\n${quien}${firma.personal_info?.job_title ? `\n${firma.personal_info.job_title}` : ''}\nAlimin` : null,
        documentos: docs,
        archivos: archivos.map(({ nombre, mime, base64 }) => ({ nombre, mime, base64 })),
      });
      setTexto('');
      setDocs([]);
      setArchivos([]);
      setAviso({ ok: true, texto: 'Respuesta enviada. Ali quedó en pausa con este contacto.' });
      await abrirHilo({ threadId: hilo.id });
      cargarLista({ silencioso: true });
    } catch (e) {
      setAviso({ ok: false, texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  };

  /* ── Vista ── */

  return (
    <div className="h-[calc(100vh-64px)] flex bg-[#f4f6f4] text-[#33475b]">
      {/* Categorías */}
      <aside className="w-52 shrink-0 border-r border-[#dfe5df] bg-white flex flex-col">
        <div className="px-4 py-4 border-b border-[#dfe5df]">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Mail size={16} className="text-emerald-700" /> Correo
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">bienesraices@aliminspa.cl</div>
        </div>
        <nav className="flex-1 overflow-y-auto py-2">
          {GRUPOS.map((g, i) => (
            <div key={i} className={i ? 'mt-2 pt-2 border-t border-[#eef1ee]' : ''}>
              {g.titulo && (
                <div className="px-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-violet-600 flex items-center gap-1">
                  <Bot size={11} /> {g.titulo}
                </div>
              )}
              {g.categorias.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setCategoria(c.id);
                    setHilos([]);
                  }}
                  className={`w-full flex items-center justify-between px-4 py-1.5 text-[13px] text-left ${
                    categoria === c.id ? 'bg-emerald-50 text-emerald-800 font-semibold border-l-[3px] border-emerald-600 pl-[13px]' : 'hover:bg-slate-50'
                  }`}
                >
                  <span>{c.nombre}</span>
                  {noLeidos[c.id] ? <span className="text-[11px] font-bold text-emerald-700">{noLeidos[c.id]}</span> : null}
                </button>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      {/* Lista */}
      <section className="w-[380px] shrink-0 border-r border-[#dfe5df] bg-white flex flex-col min-w-0">
        <div className="p-3 border-b border-[#dfe5df] flex gap-2">
          <form
            className="flex-1 flex items-center gap-2 border border-[#cbd6e2] rounded-lg px-2.5 py-1.5 focus-within:ring-2 focus-within:ring-emerald-100"
            onSubmit={(e) => {
              e.preventDefault();
              setBuscando(busqueda.trim());
            }}
          >
            <Search size={14} className="text-slate-400" />
            <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar (como en Gmail)" className="flex-1 text-sm outline-none bg-transparent" />
            {buscando && (
              <button
                type="button"
                onClick={() => {
                  setBusqueda('');
                  setBuscando('');
                }}
                className="text-slate-400 hover:text-slate-600"
                title="Limpiar búsqueda"
              >
                <X size={14} />
              </button>
            )}
          </form>
          <button onClick={() => cargarLista()} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" title="Actualizar">
            <RefreshCw size={15} className={cargando ? 'animate-spin' : ''} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {conectado === false ? (
            <div className="p-6 text-sm text-slate-500">
              <AlertTriangle size={18} className="text-amber-500 mb-2" />
              La cuenta bienesraices@ no está conectada. Un administrador del CRM móvil debe abrir <b>/api/correo/conectar</b>.
            </div>
          ) : errorLista ? (
            <div className="p-6 text-sm text-rose-600">No se pudo leer la bandeja: {errorLista}</div>
          ) : cargando && !hilos.length ? (
            <div className="p-6 text-sm text-slate-400">Cargando correos...</div>
          ) : !hilos.length ? (
            <div className="p-6 text-sm text-slate-400 flex items-center gap-2">
              <Inbox size={16} /> No hay correos aquí.
            </div>
          ) : (
            <>
              {hilos.map((h) => (
                <button
                  key={h.id}
                  onClick={() => abrirHilo({ threadId: h.id })}
                  className={`w-full text-left px-3.5 py-2.5 border-b border-[#eef1ee] hover:bg-[#f7faf7] ${hiloId === h.id ? 'bg-emerald-50/70 border-l-[3px] border-l-emerald-600 pl-[11px]' : ''}`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`flex-1 truncate text-[13px] ${h.noLeido ? 'font-bold text-slate-900' : 'text-slate-700'}`}>
                      {h.ultimoNuestro && categoria !== 'enviados' ? <span className="text-slate-400 font-normal">Para: </span> : null}
                      {nombreDe(h.contraparte)}
                      {h.cantidad > 1 && <span className="text-slate-400 font-normal text-[11px]"> {h.cantidad}</span>}
                    </span>
                    {h.respondioAli && (
                      <span title="Ali respondió en este hilo" className="text-violet-600">
                        <Bot size={13} />
                      </span>
                    )}
                    <span className={`text-[11px] shrink-0 ${h.noLeido ? 'font-bold text-emerald-700' : 'text-slate-400'}`}>{fechaCorta(h.fecha)}</span>
                  </div>
                  <div className={`truncate text-[12.5px] ${h.noLeido ? 'font-semibold text-slate-800' : 'text-slate-600'}`}>{h.asunto}</div>
                  <div className="truncate text-[12px] text-slate-400">{decodificarEntidades(h.snippet)}</div>
                  {(h.etiquetasAli.length > 1 || (h.etiquetasAli.length === 1 && h.etiquetasAli[0] !== 'Ali/Visto') || h.lead || h.borrador) && (
                    <div className="mt-1 flex items-center gap-1 flex-wrap">
                      {h.lead && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-sky-50 text-sky-700 border-sky-200">Contacto</span>}
                      {h.borrador && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-amber-50 text-amber-700 border-amber-200">Borrador</span>}
                      <Etiquetas lista={h.etiquetasAli} />
                    </div>
                  )}
                </button>
              ))}
              {siguiente && (
                <button onClick={() => cargarLista({ mas: true })} disabled={cargando} className="w-full py-3 text-sm text-emerald-700 font-semibold hover:bg-slate-50 disabled:opacity-50">
                  {cargando ? 'Cargando...' : 'Cargar más'}
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {/* Lectura */}
      <main className="flex-1 min-w-0 flex flex-col">
        {!hiloId && !cargandoHilo ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
            <div className="text-center">
              <Mail size={28} className="mx-auto mb-2 text-slate-300" />
              Elige un correo para verlo
            </div>
          </div>
        ) : cargandoHilo && !hilo ? (
          <div className="p-8 text-sm text-slate-400">Cargando el correo...</div>
        ) : errorHilo ? (
          <div className="p-8 text-sm text-rose-600">No se pudo abrir el correo: {errorHilo}</div>
        ) : hilo ? (
          <>
            {/* Encabezado del hilo */}
            <div className="bg-white border-b border-[#dfe5df] px-6 py-4">
              <h1 className="text-lg font-bold text-slate-800 leading-snug">{hilo.asunto}</h1>
              <div className="mt-2 flex items-center gap-2 flex-wrap text-[12px]">
                <span className="text-slate-600">
                  <b>{nombreDe(hilo.contraparte)}</b> {hilo.contraparte.nombre && <span className="text-slate-400">&lt;{hilo.contraparte.email}&gt;</span>}
                </span>
                {hilo.lead ? (
                  <Link
                    href={`/contacts?lead=${hilo.lead.id}`}
                    target="_blank"
                    className="flex items-center gap-1 px-2 py-1 rounded-md border border-sky-200 bg-sky-50 text-sky-700 font-semibold hover:bg-sky-100"
                  >
                    Ficha {hilo.lead.nombre ? `de ${hilo.lead.nombre}` : 'del contacto'} <ExternalLink size={11} />
                  </Link>
                ) : (
                  hilo.contraparte.email && (
                    <button
                      onClick={crearContacto}
                      disabled={accionando}
                      className="flex items-center gap-1 px-2 py-1 rounded-md border border-[#cbd6e2] text-slate-600 font-semibold hover:bg-slate-50 disabled:opacity-50"
                    >
                      <UserPlus size={12} /> Crear contacto
                    </button>
                  )
                )}
                {hilo.contraparte.email && (
                  <span className="ml-auto flex items-center gap-2">
                    {hilo.pausa ? (
                      <>
                        <span className="text-slate-500 flex items-center gap-1">
                          <Pause size={12} /> Ali en pausa{hilo.pausa.por ? ` (${hilo.pausa.por})` : ''}
                        </span>
                        <button
                          onClick={() => cambiarPausa('reactivar')}
                          disabled={accionando}
                          className="flex items-center gap-1 px-2 py-1 rounded-md bg-violet-600 text-white font-semibold hover:bg-violet-700 disabled:opacity-50"
                        >
                          <Play size={12} /> Reactivar Ali
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => cambiarPausa('pausar')}
                        disabled={accionando}
                        className="flex items-center gap-1 px-2 py-1 rounded-md border border-violet-200 text-violet-700 font-semibold hover:bg-violet-50 disabled:opacity-50"
                        title="Ali deja de responderle a este contacto hasta que la reactives"
                      >
                        <Pause size={12} /> Pausar Ali
                      </button>
                    )}
                  </span>
                )}
              </div>
            </div>

            {/* Mensajes */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {hilo.mensajes.map((m) => {
                const deAli = Boolean(m.crmMessageId);
                return (
                  <article
                    key={m.id}
                    className={`rounded-xl border bg-white shadow-sm ${deAli ? 'border-violet-200' : m.nuestro ? 'border-emerald-200' : 'border-[#dfe5df]'} ${m.borrador ? 'border-dashed opacity-80' : ''}`}
                  >
                    <header className={`px-4 py-2.5 border-b flex items-start gap-3 rounded-t-xl ${deAli ? 'bg-violet-50/60 border-violet-100' : m.nuestro ? 'bg-emerald-50/50 border-emerald-100' : 'border-[#eef1ee]'}`}>
                      <div className="flex-1 min-w-0 text-[12.5px]">
                        <div className="flex items-center gap-2 flex-wrap">
                          {deAli && (
                            <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-violet-700">
                              <Bot size={12} /> Ali
                            </span>
                          )}
                          {m.borrador && <span className="text-[10px] font-bold uppercase text-amber-700">Borrador</span>}
                          <b className="text-slate-800">{nombreDe(m.de)}</b>
                          <span className="text-slate-400 truncate">&lt;{m.de.email}&gt;</span>
                          <Etiquetas lista={m.etiquetasAli} />
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">Para: {m.para}{m.cc ? ` · Cc: ${m.cc}` : ''}</div>
                      </div>
                      <time className="text-[11px] text-slate-400 shrink-0">{fechaLarga(m.fecha)}</time>
                    </header>
                    <div className="px-4 py-3">
                      <CuerpoCorreo html={m.html} />
                      {m.adjuntos.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {m.adjuntos.map((a) => (
                            <a
                              key={a.id}
                              href={`/api/correo/adjunto?${new URLSearchParams({ messageId: m.id, attachmentId: a.id, nombre: a.nombre, mime: a.mime })}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1.5 text-[12px] px-2.5 py-1.5 rounded-lg border border-[#cbd6e2] hover:bg-slate-50"
                            >
                              <Paperclip size={12} /> {a.nombre} <span className="text-slate-400">{kb(a.tamano)}</span>
                            </a>
                          ))}
                        </div>
                      )}
                      {deAli && hilo.conversationId && m.crmMessageId && (
                        <CalificarAli
                          key={`${m.crmMessageId}-${votos[m.crmMessageId]?.voto || ''}`}
                          actual={votos[m.crmMessageId]}
                          onCalificar={(voto, correccion) => calificar(m.crmMessageId as string, voto, correccion)}
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Responder */}
            <div className="bg-white border-t border-[#dfe5df] px-6 py-3">
              {aviso && <div className={`mb-2 text-[12px] ${aviso.ok ? 'text-emerald-700' : 'text-rose-600'}`}>{aviso.texto}</div>}
              <div className="flex items-center gap-2 mb-2 text-[12px]">
                <span className="text-slate-500">Respondo como</span>
                <select value={firmaId} onChange={(e) => elegirFirma(e.target.value)} className="border border-[#cbd6e2] rounded-md px-2 py-1 bg-white text-[#33475b]">
                  <option value="">{firmas.length ? 'Sin firma guardada (escribe tu nombre)' : 'No hay firmas guardadas'}</option>
                  {firmas.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.personal_info?.name || f.name}
                      {f.personal_info?.job_title ? ` · ${f.personal_info.job_title}` : ''}
                    </option>
                  ))}
                </select>
                {!firma && (
                  <input
                    value={nombreLibre}
                    onChange={(e) => escribirNombre(e.target.value)}
                    placeholder="Tu nombre"
                    maxLength={80}
                    className="border border-[#cbd6e2] rounded-md px-2 py-1 w-40 outline-none focus:ring-2 focus:ring-emerald-100"
                  />
                )}
                <Link href="/campaigns/signatures" target="_blank" className="text-emerald-700 hover:underline">
                  {firmas.length ? 'Firmas' : 'Crear una firma'}
                </Link>
                <span className="ml-auto text-[11px] text-slate-400">Al enviar, Ali queda en pausa con este contacto.</span>
              </div>
              <textarea
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                rows={4}
                placeholder={`Responder a ${nombreDe(hilo.contraparte)}…`}
                className="w-full border border-[#cbd6e2] rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-100 resize-y"
              />
              <div className="mt-2 flex items-center gap-2 flex-wrap">
                {DOCUMENTOS.map((d) => {
                  const activo = docs.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      onClick={() => setDocs((prev) => (activo ? prev.filter((x) => x !== d.id) : [...prev, d.id]))}
                      className={`flex items-center gap-1 text-[11.5px] px-2 py-1 rounded-md border ${activo ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold' : 'border-[#cbd6e2] text-slate-600 hover:bg-slate-50'}`}
                    >
                      <FileText size={12} /> {d.nombre}
                    </button>
                  );
                })}
                <button onClick={() => archivoRef.current?.click()} className="flex items-center gap-1 text-[11.5px] px-2 py-1 rounded-md border border-[#cbd6e2] text-slate-600 hover:bg-slate-50">
                  <Paperclip size={12} /> Adjuntar archivo
                </button>
                <input ref={archivoRef} type="file" multiple accept="application/pdf,image/*" className="hidden" onChange={(e) => agregarArchivos(e.target.files)} />
                {archivos.map((a, i) => (
                  <span key={i} className="flex items-center gap-1 text-[11.5px] px-2 py-1 rounded-md bg-slate-100 text-slate-700">
                    {a.nombre} <span className="text-slate-400">{kb(a.tamano)}</span>
                    <button onClick={() => setArchivos((prev) => prev.filter((_, j) => j !== i))} className="text-slate-400 hover:text-rose-600" title="Quitar">
                      <X size={11} />
                    </button>
                  </span>
                ))}
                <button
                  onClick={enviar}
                  disabled={enviando}
                  className="ml-auto flex items-center gap-1.5 text-sm font-semibold px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Send size={14} /> {enviando ? 'Enviando...' : 'Enviar'}
                </button>
              </div>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
