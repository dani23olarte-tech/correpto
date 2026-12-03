// Sonidos del juego, generados en el navegador con Web Audio (no hay archivos de audio:
// todo se sintetiza con tonos y ruido filtrado). Se pueden silenciar con el botón del altavoz.
const CLAVE = "correpto-silencio";

let ctx = null;
let salida = null;          // volumen general (0 si está en silencio)
let ruidoBlanco = null;     // 2 s de ruido, reutilizado por todos los sonidos de papel, metal, etc.
let silencio = false;
try { silencio = localStorage.getItem(CLAVE) === "1"; } catch { /* sin almacenamiento */ }

// El navegador solo deja sonar después de un toque o clic: se despierta en el primero
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const compresor = ctx.createDynamicsCompressor();
    compresor.threshold.value = -16;
    compresor.ratio.value = 4;
    salida = ctx.createGain();
    salida.gain.value = silencio ? 0 : 0.85;
    salida.connect(compresor).connect(ctx.destination);
    const n = ctx.sampleRate * 2;
    ruidoBlanco = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = ruidoBlanco.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
for (const ev of ["pointerdown", "keydown"]) window.addEventListener(ev, () => audio(), { capture: true });

export function silenciado() { return silencio; }
export function silenciar(si) {
  silencio = si;
  try { localStorage.setItem(CLAVE, si ? "1" : "0"); } catch { /* sin almacenamiento */ }
  if (salida) salida.gain.setTargetAtTime(si ? 0 : 0.85, ctx.currentTime, 0.05);
}

// ---------- Piezas básicas ----------
// Envolvente: sube en "a" segundos al volumen "v" y baja en "d"
function envolvente(nodo, t, a, d, v) {
  nodo.gain.setValueAtTime(0.0001, t);
  nodo.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a);
  nodo.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
// Tono (oscilador) con caída de frecuencia opcional
function tono({ f = 440, f2 = null, tipo = "sine", t = 0, a = 0.005, d = 0.2, v = 0.3, destino = null }) {
  const c = audio(); if (!c) return;
  const t0 = c.currentTime + t;
  const o = c.createOscillator();
  o.type = tipo;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + a + d);
  const g = c.createGain();
  envolvente(g, t0, a, d, v);
  o.connect(g).connect(destino || salida);
  o.start(t0); o.stop(t0 + a + d + 0.05);
}
// Ruido filtrado (papel, metal, golpes, viento)
function ruido({ t = 0, a = 0.002, d = 0.15, v = 0.3, filtro = "bandpass", f = 2000, f2 = null, q = 1, destino = null }) {
  const c = audio(); if (!c) return null;
  const t0 = c.currentTime + t;
  const s = c.createBufferSource();
  s.buffer = ruidoBlanco;
  s.loop = true;
  const fl = c.createBiquadFilter();
  fl.type = filtro; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t0);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + a + d);
  const g = c.createGain();
  envolvente(g, t0, a, d, v);
  s.connect(fl).connect(g).connect(destino || salida);
  s.start(t0, Math.random() * 1.5); s.stop(t0 + a + d + 0.05);
  return { fuente: s, filtro: fl, ganancia: g };
}
// Sonido continuo de ruido (para cortar, dibujar, frotar): se controla con su volumen
function ruidoContinuo({ filtro = "bandpass", f = 3000, q = 1.5 }) {
  const c = audio(); if (!c) return null;
  const s = c.createBufferSource();
  s.buffer = ruidoBlanco; s.loop = true;
  const fl = c.createBiquadFilter();
  fl.type = filtro; fl.frequency.value = f; fl.Q.value = q;
  const g = c.createGain(); g.gain.value = 0;
  s.connect(fl).connect(g).connect(salida);
  s.start();
  return {
    volumen(v, suave = 0.03) { g.gain.setTargetAtTime(v, c.currentTime, suave); },
    frecuencia(hz) { fl.frequency.setTargetAtTime(hz, c.currentTime, 0.04); },
    parar() { g.gain.setTargetAtTime(0, c.currentTime, 0.04); s.stop(c.currentTime + 0.3); },
  };
}
const azar = (a, b) => a + Math.random() * (b - a);

// ---------- Sonidos del juego ----------
export const sonido = {
  // Interfaz: clic suave de botón
  clic() { tono({ f: 1400, f2: 900, tipo: "triangle", d: 0.05, v: 0.08 }); },

  // Máquina: el hongo rojo se hunde (golpe mecánico con resorte)
  botonMaquina() {
    ruido({ filtro: "lowpass", f: 900, d: 0.08, v: 0.5 });
    tono({ f: 140, f2: 55, d: 0.18, v: 0.5 });
    tono({ f: 2400, f2: 1800, tipo: "square", d: 0.02, v: 0.05, t: 0.005 });
    tono({ f: 90, f2: 60, d: 0.12, v: 0.25, t: 0.12 });            // el botón vuelve a subir
  },
  // Máquina: motor que empuja la tarjeta hacia afuera
  motorTarjeta(seg = 2.8) {
    const c = audio(); if (!c) return;
    const t0 = c.currentTime;
    const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = 62;
    const lfo = c.createOscillator(); lfo.frequency.value = 17;
    const lfoG = c.createGain(); lfoG.gain.value = 0.35;
    const g = c.createGain(); g.gain.value = 0;
    const fl = c.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = 420;
    lfo.connect(lfoG).connect(g.gain);
    o.connect(fl).connect(g).connect(salida);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.22, t0 + 0.15);
    g.gain.setValueAtTime(0.22, t0 + seg - 0.2);
    g.gain.linearRampToValueAtTime(0, t0 + seg);
    o.start(t0); lfo.start(t0); o.stop(t0 + seg + 0.1); lfo.stop(t0 + seg + 0.1);
    ruido({ filtro: "bandpass", f: 2600, q: 3, a: 0.2, d: seg, v: 0.05 });           // roce de la tarjeta
    ruido({ filtro: "lowpass", f: 700, t: seg - 0.05, d: 0.12, v: 0.35 });           // tope final
  },

  // Bomba: tic del reloj (más agudo y fuerte al final)
  tic(urgente = false) {
    ruido({ filtro: "highpass", f: urgente ? 4200 : 3200, d: 0.025, v: urgente ? 0.35 : 0.2 });
    tono({ f: urgente ? 2300 : 1700, tipo: "square", d: 0.025, v: urgente ? 0.06 : 0.035 });
  },
  // La bomba cae en la mesa
  golpeMesa() {
    tono({ f: 90, f2: 40, d: 0.5, v: 0.7 });
    ruido({ filtro: "lowpass", f: 1400, f2: 200, d: 0.35, v: 0.6 });
    ruido({ filtro: "bandpass", f: 3200, q: 2, d: 0.12, v: 0.12, t: 0.02 });       // vibración del metal
  },
  // Desactivar: relé + dos pitidos de confirmación
  desactivar() {
    ruido({ filtro: "bandpass", f: 1800, q: 4, d: 0.03, v: 0.3 });
    tono({ f: 880, tipo: "square", t: 0.08, d: 0.09, v: 0.08 });
    tono({ f: 1320, tipo: "square", t: 0.22, d: 0.22, v: 0.08 });
  },
  // Explosión: golpe grave + ruido que se apaga
  explosion() {
    tono({ f: 70, f2: 25, a: 0.01, d: 1.6, v: 0.9 });
    ruido({ filtro: "lowpass", f: 4000, f2: 90, a: 0.01, d: 2.2, v: 0.9 });
    ruido({ filtro: "bandpass", f: 900, q: 0.7, t: 0.05, d: 1.0, v: 0.35 });
  },

  // Mesa: tomar o soltar un papel (roce corto)
  papel() { ruido({ filtro: "highpass", f: azar(2200, 3200), a: 0.01, d: azar(0.08, 0.14), v: 0.12 }); },
  // Voltear: el papel gira en el aire
  voltear() {
    ruido({ filtro: "bandpass", f: 500, f2: 2600, q: 1.2, a: 0.05, d: 0.32, v: 0.22 });
    ruido({ filtro: "highpass", f: 3000, t: 0.36, d: 0.06, v: 0.1 });
  },
  // Bisturí: chasquido final del corte
  corteListo() {
    ruido({ filtro: "highpass", f: 5000, d: 0.04, v: 0.25 });
    tono({ f: 3200, f2: 2600, tipo: "triangle", d: 0.03, v: 0.05 });
  },
  // Rasgar: papel que se rompe (muchos crujidos seguidos)
  rasgar() {
    const n = 26;
    for (let i = 0; i < n; i++) {
      ruido({ filtro: "bandpass", f: azar(1200, 4200), q: azar(0.8, 2), t: i * 0.016 + azar(0, 0.01), a: 0.001, d: azar(0.02, 0.06), v: azar(0.15, 0.4) * (1 - i / n * 0.5) });
    }
    ruido({ filtro: "highpass", f: 2500, a: 0.02, d: 0.4, v: 0.12 });
  },
  // Pegastic: frotar la barra sobre el papel
  pegar(seg = 0.75) {
    const r = ruidoContinuo({ filtro: "lowpass", f: 1100, q: 0.7 });
    if (!r) return;
    const pasos = 6;
    for (let i = 0; i < pasos; i++) setTimeout(() => r.volumen(i % 2 ? 0.06 : 0.22, 0.04), (i * seg * 1000) / pasos);
    setTimeout(() => r.parar(), seg * 1000);
  },

  // Sonidos que duran mientras el dedo se mueve: bisturí cortando y marcador dibujando
  arrastre(tipo) {
    const r = tipo === "marcador"
      ? ruidoContinuo({ filtro: "bandpass", f: 4200, q: 2.5 })       // fieltro sobre papel (chillido suave)
      : tipo === "rasgar"
        ? ruidoContinuo({ filtro: "bandpass", f: 1800, q: 1.2 })
        : ruidoContinuo({ filtro: "bandpass", f: 6000, q: 3 });      // cuchilla rayando el papel
    if (!r) return { mover() {}, parar() {} };
    const maximo = tipo === "marcador" ? 0.16 : tipo === "rasgar" ? 0.05 : 0.12;
    return {
      // velocidad en píxeles por milisegundo: más rápido = más fuerte
      mover(vel) {
        r.volumen(Math.min(maximo, vel * maximo * 0.8));
        if (tipo === "marcador") r.frecuencia(3600 + Math.min(1, vel) * 1600);
      },
      parar() { r.parar(); },
    };
  },

  // Votación: pegatina que se pega
  voto() {
    ruido({ filtro: "bandpass", f: 2000, q: 1, d: 0.06, v: 0.25 });
    tono({ f: 520, f2: 760, tipo: "triangle", t: 0.02, d: 0.12, v: 0.12 });
  },

  // Persiana: baja traqueteando y golpea el piso
  persianaBaja(seg = 1.6) {
    const n = Math.round(seg * 22);
    for (let i = 0; i < n; i++) {
      const k = i / n;
      ruido({ filtro: "bandpass", f: azar(1800, 3200), q: 3, t: k * k * seg * 0.95, d: 0.04, v: 0.1 + k * 0.12 });
    }
    tono({ f: 80, f2: 40, t: seg * 0.95, d: 0.4, v: 0.6 });
    ruido({ filtro: "lowpass", f: 1800, f2: 300, t: seg * 0.95, d: 0.3, v: 0.5 });
    ruido({ filtro: "bandpass", f: 2600, q: 6, t: seg * 0.95, d: 0.5, v: 0.08 });    // vibración del metal
  },
  // Persiana: cada clic la sacude un poco
  persianaClic() {
    for (let i = 0; i < 3; i++) ruido({ filtro: "bandpass", f: azar(1500, 3000), q: 4, t: i * 0.03, d: 0.05, v: 0.12 });
  },
  // Persiana: se enrolla rápido hasta arriba
  persianaSube() {
    for (let i = 0; i < 24; i++) ruido({ filtro: "bandpass", f: azar(1600, 2800), q: 3, t: i * 0.03, d: 0.03, v: 0.09 * (1 - i / 30) });
    ruido({ filtro: "lowpass", f: 800, t: 0.75, d: 0.2, v: 0.3 });
  },
  // Apagón: interruptor grande que se baja
  apagon() {
    ruido({ filtro: "lowpass", f: 900, d: 0.12, v: 0.6 });
    tono({ f: 110, f2: 45, d: 0.35, v: 0.45 });
  },
  // Foco buscador: se enciende (clic + zumbido eléctrico que dura "seg")
  foco(seg = 3.5) {
    ruido({ filtro: "lowpass", f: 1200, d: 0.08, v: 0.5 });
    const c = audio(); if (!c) return;
    const t0 = c.currentTime;
    const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = 100;
    const fl = c.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = 500;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.06, t0 + 0.2);
    g.gain.setValueAtTime(0.06, t0 + seg);
    g.gain.linearRampToValueAtTime(0, t0 + seg + 0.4);
    o.connect(fl).connect(g).connect(salida);
    o.start(t0); o.stop(t0 + seg + 0.5);
  },
  // Suspenso mientras el foco busca: redoble grave que acelera
  redoble(seg = 3.2) {
    let t = 0, paso = 0.16;
    while (t < seg) {
      tono({ f: 75, f2: 55, t, d: 0.09, v: 0.22 + (t / seg) * 0.25 });
      ruido({ filtro: "lowpass", f: 600, t, d: 0.06, v: 0.12 + (t / seg) * 0.15 });
      t += paso;
      paso = Math.max(0.05, paso * 0.93);
    }
  },
  // ¡Clac! se prende toda la galería
  clac() {
    for (let i = 0; i < 3; i++) {
      ruido({ filtro: "lowpass", f: 1600, t: i * 0.07, d: 0.09, v: 0.7 });
      tono({ f: 130, f2: 60, t: i * 0.07, d: 0.15, v: 0.4 });
    }
    tono({ f: 60, f2: 35, t: 0.2, d: 0.9, v: 0.5 });        // golpe grave
  },
  // Llegada al ganador: fanfarria corta y estallido de confeti
  fanfarria() {
    const notas = [523.25, 659.25, 783.99, 1046.5];          // do, mi, sol, do
    notas.forEach((f, i) => {
      tono({ f, tipo: "triangle", t: i * 0.11, a: 0.01, d: 0.5, v: 0.18 });
      tono({ f: f * 2, tipo: "sine", t: i * 0.11, a: 0.01, d: 0.3, v: 0.05 });
    });
    notas.forEach((f) => tono({ f, tipo: "triangle", t: 0.48, a: 0.02, d: 1.4, v: 0.12 }));   // acorde final
    for (let i = 0; i < 14; i++) ruido({ filtro: "highpass", f: azar(3000, 6000), t: azar(0, 0.6), d: 0.04, v: azar(0.08, 0.2) });   // confeti
    ruido({ filtro: "lowpass", f: 2500, d: 0.15, v: 0.5 });                                  // "pum" del cañón
  },
};
