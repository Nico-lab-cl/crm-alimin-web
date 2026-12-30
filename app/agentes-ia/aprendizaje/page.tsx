'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Loader2, Pencil, RefreshCcw, Trash2, Undo2 } from 'lucide-react';
import { DELICADO_ETIQUETA, type Delicado } from '@/lib/aprendizaje_reglas';
import { pedir, type Estado } from '../tipos';

/**
 * Lo que Ali aprendió de las respuestas manuales del equipo (30-12-2026). Lo
 * delicado espera un clic; el resto ya lo usa y se puede borrar.
 */

interface Aprendizaje {
  id: string;
  canal: string;
  nombre: string | null;
  pregunta: string | null;
  respuesta_manual: string;
  resultado: 'aprendida' | 'por_aprobar' | 'nada' | 'error';
  motivo: string | null;
  delicados: Delicado[];
  created_at: string;
  conocimiento_id: string | null;
  tema: string | null;
  como_lo_dice: string | null;
  respuesta: string | null;
  estado: Estado | null;
}

type Vista = 'espera' | 'usa' | 'borradas' | 'nada';
const VISTAS: [Vista, string][] = [
  ['espera', 'Esperan aprobación'],
  ['usa', 'Ali ya las usa'],
  ['borradas', 'Borradas'],
  ['nada', 'Nada que aprender'],
];

function vistaDe(a: Aprendizaje): Vista {
  if (!a.conocimiento_id || !a.estado) return 'nada';
  if (a.estado === 'aprobada') return 'usa';
  return a.estado === 'archivada' ? 'borradas' : 'espera';
}

const CANAL: Record<string, string> = { instagram: 'Instagram', facebook: 'Facebook', whatsapp: 'WhatsApp', tiktok: 'TikTok' };
const diaHora = (s: string) =>
  new Date(s).toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const entrada = 'w-full rounded-md border border-[#cbd6e2] px-2 py-1 text-sm text-[#33475b] focus:border-[#2d544c] focus:outline-none';
const secundario = 'inline-flex items-center gap-1.5 text-sm font-semibold rounded-lg px-3 py-1.5 border border-[#cbd6e2] bg-white text-[#33475b] hover:bg-[#f6f9fc] disabled:opacity-50';

function Fila({ a, onCambio }: { a: Aprendizaje; onCambio: () => Promise<void> }) {
  const vista = vistaDe(a);
  const [editando, setEditando] = useState(false);
  const [como, setComo] = useState(a.como_lo_dice || '');
  const [respuesta, setRespuesta] = useState(a.respuesta || '');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cambiar = async (estado?: Estado) => {
    setGuardando(true);
    setError(null);
    try {
      await pedir(`/api/agentes-ia/conocimiento/${a.conocimiento_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ ...(estado ? { estado } : {}), ...(editando ? { como_lo_dice: como, respuesta } : {}) }),
      });
      setEditando(false);
      await onCambio();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <li className="border border-[#9fc79b] rounded-xl bg-white p-4 space-y-3">
      <p className="text-xs text-[#516f90]">
        {CANAL[a.canal] || a.canal}{a.nombre ? ` · ${a.nombre}` : ''} · {diaHora(a.created_at)}
      </p>
      <div className="grid md:grid-cols-2 gap-3">
        <div className="space-y-2 text-sm text-[#33475b]">
          {a.pregunta && (
            <div>
              <p className="text-[11px] font-bold text-[#516f90]">El cliente escribió</p>
              <p className="whitespace-pre-line break-words">{a.pregunta}</p>
            </div>
          )}
          <div>
            <p className="text-[11px] font-bold text-[#516f90]">El equipo respondió</p>
            <p className="whitespace-pre-line break-words">{a.respuesta_manual || 'Sin texto'}</p>
          </div>
        </div>
        {vista === 'nada' ? (
          <p className="text-sm text-[#516f90]">{a.motivo || 'No había nada que sirviera para otros clientes.'}</p>
        ) : editando ? (
          <div className="space-y-2">
            <label className="block text-[11px] font-bold text-[#516f90]">
              Cuando pregunten
              <textarea value={como} onChange={(e) => setComo(e.target.value)} rows={2} className={entrada} />
            </label>
            <label className="block text-[11px] font-bold text-[#516f90]">
              Ali responde
              <textarea value={respuesta} onChange={(e) => setRespuesta(e.target.value)} rows={4} className={entrada} />
            </label>
          </div>
        ) : (
          <div className="space-y-2 text-sm text-[#33475b] rounded-lg bg-[#e8f3e6] px-3 py-2">
            <div>
              <p className="text-[11px] font-bold text-[#516f90]">Cuando pregunten</p>
              <p className="whitespace-pre-line break-words">{a.como_lo_dice || a.tema}</p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-[#516f90]">Ali responde</p>
              <p className="whitespace-pre-line break-words">{a.respuesta}</p>
            </div>
          </div>
        )}
      </div>
      {vista === 'espera' && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Espera aprobación porque {a.delicados.map((d) => DELICADO_ETIQUETA[d]).filter(Boolean).join('; ') || a.motivo || 'conviene revisarlo'}.
          {a.delicados.includes('contradice') && a.motivo ? ` ${a.motivo}` : ''}
        </p>
      )}
      {error && <p className="text-xs text-rose-700">{error}</p>}
      {vista !== 'nada' && (
        <div className="flex flex-wrap items-center gap-2">
          {vista === 'espera' && (
            <button
              onClick={() => cambiar('aprobada')}
              disabled={guardando || !respuesta.trim()}
              className="inline-flex items-center gap-1.5 text-sm font-bold rounded-lg px-3 py-1.5 bg-[#2d544c] text-white disabled:opacity-50"
            >
              {guardando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} {editando ? 'Guardar y aprobar' : 'Aprobar'}
            </button>
          )}
          {vista === 'usa' && editando && (
            <button onClick={() => cambiar()} disabled={guardando || !respuesta.trim()} className="inline-flex items-center gap-1.5 text-sm font-bold rounded-lg px-3 py-1.5 bg-[#2d544c] text-white disabled:opacity-50">
              <Check className="w-4 h-4" /> Guardar cambios
            </button>
          )}
          {vista === 'borradas' ? (
            <button onClick={() => cambiar('aprobada')} disabled={guardando} className={secundario}>
              <Undo2 className="w-4 h-4" /> Recuperar
            </button>
          ) : (
            <>
              <button onClick={() => setEditando((v) => !v)} disabled={guardando} className={secundario}>
                <Pencil className="w-4 h-4" /> {editando ? 'Cancelar' : 'Editar'}
              </button>
              <button onClick={() => cambiar('archivada')} disabled={guardando || editando} className={`${secundario} text-rose-700`}>
                <Trash2 className="w-4 h-4" /> Borrar
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export default function AprendizajePage() {
  const [lista, setLista] = useState<Aprendizaje[] | null>(null);
  const [activo, setActivo] = useState(true);
  const [vista, setVista] = useState<Vista>('espera');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const d = await pedir<{ activo: boolean; aprendizajes: Aprendizaje[] }>('/api/agentes-ia/aprendizaje?dias=90');
      setLista(d.aprendizajes);
      setActivo(d.activo);
      setError(null);
      return d.aprendizajes;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    // Sin nada por aprobar, se abre en lo que Ali ya usa.
    cargar().then((l) => l && !l.some((a) => vistaDe(a) === 'espera') && setVista('usa'));
  }, [cargar]);

  const cuenta = (v: Vista) => (lista || []).filter((a) => vistaDe(a) === v).length;
  const visibles = (lista || []).filter((a) => vistaDe(a) === vista);

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-5 bg-[#f5f8fa] min-h-screen">
      <header className="flex items-start gap-4">
        <div className="flex-1">
          <Link href="/agentes-ia" className="inline-flex items-center gap-1 text-xs font-semibold text-[#516f90] hover:underline">
            <ArrowLeft className="w-3.5 h-3.5" /> Agentes IA
          </Link>
          <h1 className="text-2xl font-bold text-[#2d544c] mt-1">Lo que Ali aprende del equipo</h1>
          <p className="text-sm text-[#516f90] mt-1">
            Cuando alguien responde a mano en las redes, Ali aprende esa respuesta para los demás clientes. Precios, pagos, fechas,
            temas legales y lo que contradiga su información esperan aprobación. Los cambios le llegan en unos 5 minutos.
          </p>
        </div>
        <button onClick={cargar} className="p-2 rounded-lg border border-[#cbd6e2] bg-white shrink-0" aria-label="Actualizar">
          <RefreshCcw className={`w-4 h-4 text-[#516f90] ${cargando ? 'animate-spin' : ''}`} />
        </button>
      </header>

      {!activo && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          El aprendizaje está apagado: Ali no está leyendo las respuestas manuales.
        </p>
      )}

      <section className="flex flex-wrap gap-2">
        {VISTAS.map(([id, nombre]) => (
          <button
            key={id}
            onClick={() => setVista(id)}
            className={`text-sm font-semibold rounded-xl px-3 py-1.5 border ${vista === id ? 'bg-[#2d544c] text-white border-[#2d544c]' : 'bg-white text-[#2d544c] border-[#9fc79b] hover:bg-[#e8f3e6]'}`}
          >
            {nombre} ({cuenta(id)})
          </button>
        ))}
      </section>

      {error && <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-4 py-3">{error}</p>}

      {!lista && cargando ? (
        <p className="text-sm text-[#516f90] inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Cargando…</p>
      ) : !visibles.length ? (
        <p className="text-sm text-[#516f90] bg-white rounded-xl border border-[#cbd6e2] px-4 py-6 text-center">
          {vista === 'espera' ? 'No hay nada esperando aprobación.' : 'Todavía no hay nada aquí.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {visibles.map((a) => <Fila key={`${a.id}-${a.estado}-${a.respuesta}`} a={a} onCambio={async () => { await cargar(); }} />)}
        </ul>
      )}
    </div>
  );
}
