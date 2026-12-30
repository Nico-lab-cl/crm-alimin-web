/**
 * Temporizadores internos del CRM web: recalcula el lead score cada 15 minutos
 * y avanza las secuencias de correo cada 5.
 *
 * Va dentro del proceso por lo mismo que en el CRM móvil: si el CRM está
 * arriba, el cálculo está arriba, sin un agendador externo que se pueda caer
 * en silencio. Los avisos a los asesores no salen de acá: los manda el CRM
 * móvil leyendo public.lead_score.
 */

import type { ResultadoPasada } from './lib/email_sequences';

const CADA_MS = 15 * 60 * 1000;
/** La primera pasada espera a que el servidor termine de arrancar. */
const PRIMERA_PASADA_MS = 60 * 1000;

export async function register() {
  // El import va dentro del if en positivo: así el build de edge descarta el
  // bloque entero y no intenta empaquetar 'pg'.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const global_ = globalThis as { __leadScoreTimer?: boolean };
    if (global_.__leadScoreTimer) return;
    global_.__leadScoreTimer = true;

    if (process.env.SECUENCIAS_DESACTIVADAS === 'true') {
      console.log('[secuencias] Desactivadas por SECUENCIAS_DESACTIVADAS.');
    } else {
      const { pasadaSinSolapar } = await import('./lib/email_sequences');
      iniciarSecuencias(pasadaSinSolapar);
    }

    // Masivos programados (campanas_ebook.ts): una revisión por minuto.
    const { lanzarProgramados } = await import('./lib/campanas_ebook');
    const revisarMasivos = async () => {
      try {
        await lanzarProgramados();
      } catch (error) {
        console.error('[masivos] Falló la revisión de programados:', error);
      }
    };
    setTimeout(revisarMasivos, PRIMERA_PASADA_MS).unref?.();
    setInterval(revisarMasivos, 60 * 1000).unref?.();
    console.log('[masivos] Programados activos: una revisión por minuto.');

    // Correos de año nuevo 2027 (lib/campanas_ano_nuevo.ts): a las 00:00 de
    // Chile, por eso revisa cada 10 segundos. Antes de la hora solo mira el
    // reloj. Se apaga con ANO_NUEVO_ACTIVO=false.
    const { anoNuevoActivo, asegurarCampanasAnoNuevo, revisarAnoNuevo } = await import('./lib/campanas_ano_nuevo');
    if (anoNuevoActivo()) {
      const saludar = () => {
        revisarAnoNuevo().catch((error) => console.error('[ano-nuevo] Falló la revisión:', error));
      };
      // Deja las dos campañas creadas en el panel, para verlas y probarlas antes.
      setTimeout(() => {
        asegurarCampanasAnoNuevo().catch((error) => console.error('[ano-nuevo] No se pudieron crear las campañas:', error));
      }, PRIMERA_PASADA_MS / 2).unref?.();
      setInterval(saludar, 10 * 1000).unref?.();
      console.log('[ano-nuevo] Correos programados para las 00:00 del 1 de enero de 2027 (Chile).');
    } else {
      console.log('[ano-nuevo] Apagado por ANO_NUEVO_ACTIVO=false.');
    }

    // Calificador IA (lib/calificador_ia.ts): sin CALIFICADOR_ACTIVO=true no corre.
    const { calificadorConfigurado, pasadaCalificadorSinSolapar } = await import('./lib/calificador_ia');
    if (calificadorConfigurado()) {
      const calificar = async () => {
        try {
          const r = await pasadaCalificadorSinSolapar();
          if (r.revisadas || r.motivo) {
            console.log(
              `[calificador] ${r.calificadas}/${r.revisadas} calificadas, ${r.errores} errores, US$${r.costoUSD.toFixed(4)}${r.motivo ? ` (${r.motivo})` : ''}.`
            );
          }
        } catch (error) {
          // Nunca se relanza: mataría el temporizador hasta el próximo reinicio.
          console.error('[calificador] Falló la pasada:', error);
        }
      };
      setTimeout(calificar, PRIMERA_PASADA_MS * 3).unref?.();
      setInterval(calificar, 10 * 60 * 1000).unref?.();
      console.log('[calificador] Activo: una pasada cada 10 minutos.');
    } else {
      console.log('[calificador] Apagado (falta CALIFICADOR_ACTIVO=true o ANTHROPIC_API_KEY_CALIFICADOR).');
    }

    // Investigadores (lib/investigacion): Competencia 08:00 y Mercado 08:30
    // todos los días, informe semanal con IA los lunes. Se apaga con
    // INVESTIGACION_ACTIVA=false.
    const { investigacionActiva, pasadaInvestigacion } = await import('./lib/investigacion/investigacion');
    if (investigacionActiva()) {
      const investigar = async () => {
        try {
          const hechos = await pasadaInvestigacion();
          if (hechos.length) console.log(`[investigacion] Listo: ${hechos.join(', ')}.`);
        } catch (error) {
          // Nunca se relanza: mataría el temporizador hasta el próximo reinicio.
          console.error('[investigacion] Falló la pasada:', error);
        }
      };
      setTimeout(investigar, PRIMERA_PASADA_MS * 4).unref?.();
      setInterval(investigar, 15 * 60 * 1000).unref?.();
      console.log('[investigacion] Activa: revisión cada 15 minutos.');
    } else {
      console.log('[investigacion] Apagada por INVESTIGACION_ACTIVA=false.');
    }

    // Revisión semanal de Ali (lib/revision_ali.ts): los lunes después de las
    // 10:30, un juez (Haiku) califica las conversaciones de Ali de la semana.
    // Se revisa en /agentes-ia/revision. Se apaga con REVISION_ALI_ACTIVA=false.
    const { revisionActiva, pasadaRevision } = await import('./lib/revision_ali');
    if (revisionActiva()) {
      const revisar = async () => {
        try {
          const r = await pasadaRevision();
          if (r) console.log(`[revision-ali] Semana ${r.semana}: ${r.revisadas} revisadas, ${r.conErrores} con errores, US$${r.costoUSD.toFixed(3)}${r.motivo ? ` (${r.motivo})` : ''}.`);
        } catch (error) {
          console.error('[revision-ali] Falló la pasada:', error);
        }
      };
      setTimeout(revisar, PRIMERA_PASADA_MS * 5).unref?.();
      setInterval(revisar, 15 * 60 * 1000).unref?.();
      console.log('[revision-ali] Activa: los lunes después de las 10:30.');
    } else {
      console.log('[revision-ali] Apagada por REVISION_ALI_ACTIVA=false.');
    }

    // Ali aprende de las respuestas manuales del equipo en las redes
    // (lib/aprendizaje_ali.ts). Se apaga con APRENDIZAJE_ALI_ACTIVO=false.
    const { aprendizajeActivo, pasadaAprendizaje } = await import('./lib/aprendizaje_ali');
    if (aprendizajeActivo()) {
      const aprender = async () => {
        try {
          const r = await pasadaAprendizaje();
          if (r.leidas || r.errores) {
            console.log(`[aprendizaje] ${r.leidas} respuestas manuales leídas: ${r.solas} aprendidas, ${r.porAprobar} por aprobar, ${r.errores} errores.`);
          }
        } catch (error) {
          // Nunca se relanza: mataría el temporizador hasta el próximo reinicio.
          console.error('[aprendizaje] Falló la pasada:', error);
        }
      };
      setTimeout(aprender, PRIMERA_PASADA_MS).unref?.();
      setInterval(aprender, 60 * 1000).unref?.();
      console.log('[aprendizaje] Activo: una revisión por minuto.');
    } else {
      console.log('[aprendizaje] Apagado (APRENDIZAJE_ALI_ACTIVO=false, o falta IA_SECRET o la key).');
    }

    // Director de la Oficina IA (lib/oficina_director.ts): cada 15 minutos de
    // día, Haiku decide qué piensan y de qué conversan los agentes en la
    // oficina. Se apaga con OFICINA_DIRECTOR_ACTIVO=false.
    const { directorActivo, pasadaDirectorSiToca } = await import('./lib/oficina_director');
    if (directorActivo()) {
      const dirigir = async () => {
        try {
          const r = await pasadaDirectorSiToca();
          if (r) console.log(`[oficina] Director: ${r.charlas} charlas, ${r.notas} notas, US$${r.costoUSD.toFixed(5)}.`);
        } catch (error) {
          // Nunca se relanza: mataría el temporizador hasta el próximo reinicio.
          console.error('[oficina] Falló el director:', error);
        }
      };
      setTimeout(dirigir, PRIMERA_PASADA_MS * 2).unref?.();
      setInterval(dirigir, 60 * 1000).unref?.();
      console.log('[oficina] Director activo: cada 15 minutos entre 08:00 y 23:00.');
    } else {
      console.log('[oficina] Director apagado (OFICINA_DIRECTOR_ACTIVO=false, o falta OFICINA_IA_URL, IA_SECRET o la key).');
    }

    if (process.env.LEAD_SCORE_DESACTIVADO === 'true') {
      console.log('[lead-score] Desactivado por LEAD_SCORE_DESACTIVADO.');
      return;
    }

    const { recalcularSinSolapar } = await import('./lib/lead_score');

    const pasada = async () => {
      try {
        const r = await recalcularSinSolapar();
        console.log(
          `[lead-score] ${r.leads} leads: ${r.bandas.CALIENTE} calientes, ${r.bandas.TIBIO} tibios, ${r.bandas.TEMPLADO} templados, ${r.bandas.FRIO} fríos (${r.ms} ms).`
        );
      } catch (error) {
        // Nunca se relanza: mataría el temporizador hasta el próximo reinicio.
        console.error('[lead-score] Falló el recálculo:', error);
      }
    };

    setTimeout(pasada, PRIMERA_PASADA_MS).unref?.();
    setInterval(pasada, CADA_MS).unref?.();
    console.log('[lead-score] Recálculo activo: una pasada cada 15 minutos.');
  }
}

const SECUENCIAS_CADA_MS = 5 * 60 * 1000;

/**
 * Secuencias de nutrición. Mismo criterio que el lead score: dentro del
 * proceso. Cada secuencia nace apagada; sin ninguna encendida la pasada no
 * hace nada. Recibe la pasada ya importada para que el import quede dentro
 * del if de nodejs.
 */
function iniciarSecuencias(pasadaSinSolapar: () => Promise<ResultadoPasada>) {
  const pasada = async () => {
    try {
      const r = await pasadaSinSolapar();
      if (r.activas > 0) {
        console.log(
          `[secuencias] ${r.activas} activas: ${r.inscritos} inscritos, ${r.salidas} salidas, ${r.enviados} enviados, ${r.corridos} corridos (${r.ms} ms).`
        );
      }
    } catch (error) {
      // Nunca se relanza: mataría el temporizador hasta el próximo reinicio.
      console.error('[secuencias] Falló la pasada:', error);
    }
  };

  setTimeout(pasada, PRIMERA_PASADA_MS * 2).unref?.();
  setInterval(pasada, SECUENCIAS_CADA_MS).unref?.();
  console.log('[secuencias] Temporizador activo: una pasada cada 5 minutos.');
}
