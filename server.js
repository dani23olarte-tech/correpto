// Servidor de la app: entrega la página (carpeta public/) y maneja las salas
// en tiempo real con Socket.IO. Todo se guarda en memoria.
const path = require("path");
const http = require("http");
const express = require("express");
const { Server } = require("socket.io");

const MAX_JUGADORES = 4;          // reglas del proyecto
const MIN_JUGADORES = 2;
const FOTOS_POR_JUGADOR = 3;
const MAX_BYTES_FOTO = 1.5 * 1024 * 1024;   // el navegador las reduce antes de enviarlas
const MAX_NOMBRE = 20;
const COLORES_CARTULINA = ["amarillo", "azul", "rojo"];
const MAX_TRAZOS = 400;              // trazos de marcador por jugador
const MAX_PIEZAS = 200;
const PUNTOS_VOTO = { uno: 1, dos: 2, tres: 3 };   // manos de papel: 1, 2 o 3 dedos = 1, 2 o 3 puntos
const PAUSA_ANTES_PRESENTAR = 4000;   // tiempo para leer el aviso de "bomba desactivada"
const PAUSA_ENTRE_COLLAGES = 1500;    // cuando todos votaron, antes de pasar al siguiente
const CLICS_POR_JUGADOR = 7;          // clics que aporta cada jugador para levantar la persiana
const ESPERA_ENTRE_CLICS = 70;        // ms: evita que un clic automático la suba de golpe
// 3 minutos (regla del proyecto). SEGUNDOS_BOMBA solo sirve para pruebas rápidas en el computador.
const DURACION_CREACION = (Number(process.env.SEGUNDOS_BOMBA) || 180) * 1000;
const PUNTOS_DESACTIVAR = 2;
// Tras presionar la máquina: ~3,2 s que tarda la tarjeta en salir + 5 s para leerla (decisión del autor)
const DEMORA_BOMBA = 3200 + 5000;
const ESPERA_TRAS_EXPLOSION = 8000;          // luego la sala se cierra y todos vuelven al inicio

// Temáticas: se leen de PROYECTO.md (la misma lista con la que se hicieron las tarjetas)
const fs = require("fs");
const TEMATICAS = (() => {
  const texto = fs.readFileSync(path.join(__dirname, "PROYECTO.md"), "utf8");
  const bloque = texto.split("La máquina elige una al azar de esta lista:")[1] || "";
  return [...bloque.matchAll(/^\s+\d+\.\s+(.+)$/gm)].map((m) => m[1].trim()).slice(0, 30);
})();
if (TEMATICAS.length !== 30) console.warn(`Se esperaban 30 temáticas y hay ${TEMATICAS.length}`);

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 6 * 1024 * 1024 });

// "no-cache": el navegador siempre pregunta si hay una versión nueva (evita usar código viejo)
app.use(express.static(path.join(__dirname, "public"), { setHeaders: (res) => res.setHeader("Cache-Control", "no-cache") }));
// Three.js se sirve desde node_modules (no depende de internet)
app.use("/vendor/three", express.static(path.join(__dirname, "node_modules", "three")));

// El link de la sala abre la misma página; el código la lee de la dirección
app.get("/sala/:codigo", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

// Ruta para comprobar que el servidor está vivo (la usa Render)
app.get("/api/health", (req, res) => res.json({ ok: true }));

// Fotos del archivo compartido de una sala
app.get("/fotos/:codigo/:id", (req, res) => {
  const sala = salas.get(req.params.codigo);
  const foto = sala?.fotos.get(req.params.id);
  if (!foto) return res.sendStatus(404);
  res.type(foto.tipo).send(foto.datos);
});

// ---- Salas ----
const salas = new Map();

// Código corto y fácil de leer (sin 0/O ni 1/I)
function nuevoCodigo(largo = 5) {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let codigo;
  do {
    codigo = Array.from({ length: largo }, () => letras[Math.floor(Math.random() * letras.length)]).join("");
  } while (salas.has(codigo));
  return codigo;
}

function nuevoJugador() {
  // fotos: ids dentro de sala.fotos; collage: piezas pegadas (privadas hasta que se detiene el tiempo)
  return { nombre: null, fotos: [], estacion: null, puntosExtra: 0, formato: null, cartulinas: new Set(), collage: [], trazos: [] };
}

function estadoSala(sala) {
  const jugadores = [...sala.jugadores].map(([id, j]) => ({
    id,
    nombre: j.nombre,
    listo: j.fotos.length === FOTOS_POR_JUGADOR,
    anfitrion: id === sala.anfitrion,
    estacion: j.estacion,        // 1 a 4, se asigna al empezar la partida
    puntosExtra: j.puntosExtra,
    formato: j.formato,          // vertical, horizontal o cuadrado (no se puede cambiar)
  }));
  const listos = jugadores.filter((j) => j.listo).length;
  return {
    codigo: sala.codigo,
    capacidad: sala.capacidad,
    fase: sala.fase,
    revancha: sala.revancha,     // número de partida en esta sala (sube con cada revancha)
    tematica: sala.tematica,     // null hasta que el anfitrión presiona el botón
    bomba: sala.bomba,           // { fin, restante, desactivador, exploto } o null
    // Archivo compartido: las fotos de todos, en orden de jugador (se ven en /fotos/CODIGO/ID)
    archivo: [...sala.jugadores.values()].flatMap((j) => j.fotos),
    ahora: Date.now(),           // para que cada navegador ajuste su reloj al del servidor
    jugadores,
    puedeJugar: jugadores.length >= MIN_JUGADORES && listos === jugadores.length,
    // Collages: privados durante la creación; se muestran a todos desde la presentación
    collages: ["presentacion", "resultados"].includes(sala.fase)
      ? [...sala.jugadores].map(([id, j]) => ({ id, estacion: j.estacion, formato: j.formato, piezas: j.collage, trazos: j.trazos }))
      : null,
    presentacion: sala.presentacion ? {
      indice: sala.presentacion.indice,
      total: sala.presentacion.orden.length,
      autor: sala.presentacion.orden[sala.presentacion.indice] ?? null,
      votaron: Object.keys(sala.presentacion.votos[sala.presentacion.orden[sala.presentacion.indice]] || {}),
    } : null,
    resultados: sala.resultados,
    persiana: sala.persiana ? { progreso: Math.min(1, sala.persiana.clics / sala.persiana.necesarios) } : null,
  };
}

// ---- Presentación y votación (sección 4.8) ----
// Los collages se presentan en orden de estación ("hacia la derecha"). Cada jugador vota
// por los collages de los demás (no por el suyo). Cuando todos votaron, se pasa al siguiente.
function empezarPresentacion(sala) {
  if (!salas.has(sala.codigo) || sala.fase !== "detenida") return;
  const orden = [...sala.jugadores].sort((a, b) => a[1].estacion - b[1].estacion).map(([id]) => id);
  // Quien no alcanzó a elegir formato igual tiene su hoja (en blanco) en la votación y en la pared
  for (const j of sala.jugadores.values()) if (!j.formato) j.formato = "vertical";
  sala.presentacion = { orden, indice: 0, votos: {} };
  sala.fase = "presentacion";
  avisarSala(sala);
}

// ¿Ya votaron todos los que deben votar el collage actual? (todos menos su autor)
function revisarVotos(sala) {
  const pr = sala.presentacion;
  if (!pr || sala.fase !== "presentacion") return;
  const autor = pr.orden[pr.indice];
  const votos = pr.votos[autor] || {};
  const faltan = [...sala.jugadores.keys()].filter((id) => id !== autor && !votos[id]);
  if (faltan.length > 0 || pr.esperando) return;
  pr.esperando = true;
  sala.temporizador = setTimeout(() => {
    pr.esperando = false;
    // saltar collages de jugadores que se fueron
    do { pr.indice += 1; } while (pr.indice < pr.orden.length && !sala.jugadores.has(pr.orden[pr.indice]));
    if (pr.indice >= pr.orden.length) terminarVotacion(sala);
    else avisarSala(sala);
  }, PAUSA_ENTRE_COLLAGES);
}

// Puntaje final: suma de los votos recibidos + 2 si desactivó la bomba.
// Empates: primero quien desactivó la bomba; si no, quien recibió más votos Caliente.
function terminarVotacion(sala) {
  const pr = sala.presentacion;
  const tabla = [...sala.jugadores].map(([id, j]) => {
    const recibidos = Object.values(pr.votos[id] || {});
    return {
      id,
      nombre: j.nombre,
      votos: recibidos.reduce((t, v) => t + PUNTOS_VOTO[v], 0),
      extra: j.puntosExtra,
      tres: recibidos.filter((v) => v === "tres").length,     // para desempatar
      desactivo: sala.bomba?.desactivador === id,
    };
  });
  tabla.forEach((f) => { f.total = f.votos + f.extra; });
  tabla.sort((a, b) => b.total - a.total || Number(b.desactivo) - Number(a.desactivo) || b.tres - a.tres);
  tabla.forEach((f, i) => { f.puesto = i + 1; });
  sala.resultados = tabla;
  // La persiana la levantan todos juntos: cada clic de cualquier jugador la sube un poco
  sala.persiana = { clics: 0, necesarios: CLICS_POR_JUGADOR * sala.jugadores.size };
  sala.fase = "resultados";
  console.log(`Sala ${sala.codigo}: resultados`, tabla.map((f) => `${f.puesto}. ${f.nombre} ${f.total}`).join(" | "));
  avisarSala(sala);
}

function avisarSala(sala) {
  io.to(sala.codigo).emit("sala:estado", estadoSala(sala));
}

// Convierte "data:image/jpeg;base64,..." en datos binarios, o null si no es una imagen válida
function leerImagen(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) return null;
  const datos = Buffer.from(m[2], "base64");
  if (datos.length === 0 || datos.length > MAX_BYTES_FOTO) return null;
  return { tipo: m[1], datos };
}

// Revisa una pieza pegada que manda el navegador y se queda solo con datos válidos
function limpiarPieza(d, sala, jugador) {
  const num = (v, min, max) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null);
  const fuente = d?.fuente;
  let f = null;
  if (fuente?.tipo === "foto") {
    const n = Number(fuente.num);
    const archivo = [...sala.jugadores.values()].flatMap((j) => j.fotos);
    if (Number.isInteger(n) && n >= 1 && n <= archivo.length) f = { tipo: "foto", num: n, id: archivo[n - 1] };
  } else if (fuente?.tipo === "cartulina" && jugador.cartulinas.has(fuente.color)) {
    f = { tipo: "cartulina", color: fuente.color };
  } else if (fuente?.tipo === "cartulina" && COLORES_CARTULINA.includes(fuente.color)) {
    f = { tipo: "cartulina", color: fuente.color };   // cartulina entera, sin cortar
  }
  if (!f || !Array.isArray(d.ops) || d.ops.length > 30) return null;
  const ops = [];
  for (const op of d.ops) {
    if (!Array.isArray(op?.poli) || op.poli.length < 3 || op.poli.length > 2000) return null;
    const poli = op.poli.map((p) => [num(p?.[0], -2, 3), num(p?.[1], -2, 3)]);
    if (poli.some(([u, v]) => u === null || v === null)) return null;
    ops.push({ dentro: !!op.dentro, ...(op.rasgado === true && { rasgado: true }), poli: poli.map(([u, v]) => [Math.round(u * 1e4) / 1e4, Math.round(v * 1e4) / 1e4]) });
  }
  const pieza = {
    fuente: f, ops,
    ancho: num(d.ancho, 0.005, 0.5), alto: num(d.alto, 0.005, 0.5),
    x: num(d.x, -1, 1), z: num(d.z, -1, 1), giro: num(d.giro, -20, 20), orden: num(d.orden, 0, 1e6),
    espejo: d.espejo === true,         // la pieza se volteó (espejo horizontal)
  };
  return Object.values(pieza).some((v) => v === null) ? null : pieza;
}

// ---- Bomba y temporizador (el reloj lo lleva el servidor) ----
function empezarBomba(sala) {
  if (!salas.has(sala.codigo) || sala.fase !== "maquina") return;
  sala.fase = "creacion";
  sala.bomba = { fin: Date.now() + DURACION_CREACION, restante: DURACION_CREACION, desactivador: null, exploto: false };
  sala.temporizador = setTimeout(() => explotar(sala), DURACION_CREACION);
  avisarSala(sala);
}

function explotar(sala) {
  if (!salas.has(sala.codigo) || sala.fase !== "creacion") return;
  sala.fase = "explosion";
  sala.bomba.exploto = true;
  sala.bomba.restante = 0;
  avisarSala(sala);
  // Sin presentación ni votación: la sala se cierra y todos vuelven al inicio
  sala.temporizador = setTimeout(() => cerrarSala(sala), ESPERA_TRAS_EXPLOSION);
}

function cerrarSala(sala) {
  clearTimeout(sala.temporizador);
  salas.delete(sala.codigo);
}

io.on("connection", (socket) => {
  const salaDe = () => salas.get(socket.data.sala);

  socket.on("sala:crear", (datos, responder) => {
    const capacidad = Number(datos?.capacidad);
    if (!Number.isInteger(capacidad) || capacidad < MIN_JUGADORES || capacidad > MAX_JUGADORES) {
      return responder?.({ ok: false, error: "capacidad" });
    }
    const sala = {
      codigo: nuevoCodigo(),
      capacidad,
      anfitrion: socket.id,
      fase: "lobby",
      tematica: null,
      bomba: null,
      presentacion: null,
      resultados: null,
      persiana: null,
      revancha: 0,
      temporizador: null,
      jugadores: new Map([[socket.id, nuevoJugador()]]),
      fotos: new Map(),
    };
    salas.set(sala.codigo, sala);
    socket.join(sala.codigo);
    socket.data.sala = sala.codigo;
    responder?.({ ok: true, sala: estadoSala(sala), yo: socket.id });
    avisarSala(sala);
  });

  socket.on("sala:unirse", (datos, responder) => {
    const sala = salas.get(String(datos?.codigo || "").toUpperCase());
    if (!sala) return responder?.({ ok: false, error: "no-existe" });
    if (sala.fase !== "lobby") return responder?.({ ok: false, error: "en-curso" });
    if (!sala.jugadores.has(socket.id) && sala.jugadores.size >= sala.capacidad) {
      return responder?.({ ok: false, error: "llena" });
    }
    if (!sala.jugadores.has(socket.id)) sala.jugadores.set(socket.id, nuevoJugador());
    socket.join(sala.codigo);
    socket.data.sala = sala.codigo;
    responder?.({ ok: true, sala: estadoSala(sala), yo: socket.id });
    avisarSala(sala);
  });

  // Nombre + exactamente 3 fotos
  socket.on("jugador:registrar", (datos, responder) => {
    const sala = salaDe();
    const jugador = sala?.jugadores.get(socket.id);
    if (!jugador || sala.fase !== "lobby") return responder?.({ ok: false, error: "sin-sala" });

    const nombre = String(datos?.nombre || "").trim().replace(/\s+/g, " ");
    if (!nombre || nombre.length > MAX_NOMBRE) return responder?.({ ok: false, error: "nombre" });

    const fotos = Array.isArray(datos?.fotos) ? datos.fotos.map(leerImagen) : [];
    if (fotos.length !== FOTOS_POR_JUGADOR || fotos.some((f) => !f)) {
      return responder?.({ ok: false, error: "fotos" });
    }

    jugador.fotos.forEach((id) => sala.fotos.delete(id));   // por si vuelve a registrarse
    jugador.nombre = nombre;
    jugador.fotos = fotos.map((f) => {
      const id = nuevoCodigo(8).toLowerCase();
      sala.fotos.set(id, { ...f, de: socket.id });
      return id;
    });
    responder?.({ ok: true });
    avisarSala(sala);
  });

  // Solo el anfitrión, y solo si todos subieron sus fotos
  socket.on("partida:jugar", (_, responder) => {
    const sala = salaDe();
    if (!sala || sala.anfitrion !== socket.id) return responder?.({ ok: false, error: "no-anfitrion" });
    if (!estadoSala(sala).puedeJugar) return responder?.({ ok: false, error: "faltan" });
    sala.fase = "maquina";
    // Cada jugador recibe una estación de la mesa, en orden de llegada
    [...sala.jugadores.values()].forEach((j, i) => { j.estacion = i + 1; });
    responder?.({ ok: true });
    avisarSala(sala);
  });

  // El anfitrión presiona el botón de la máquina: sale una temática al azar, la misma para todos
  socket.on("maquina:presionar", (_, responder) => {
    const sala = salaDe();
    if (!sala || sala.anfitrion !== socket.id) return responder?.({ ok: false, error: "no-anfitrion" });
    if (sala.fase !== "maquina" || sala.tematica) return responder?.({ ok: false, error: "fase" });
    console.log(`Sala ${sala.codigo}: el anfitrión presionó el botón de la máquina`);
    const i = Math.floor(Math.random() * TEMATICAS.length);
    sala.tematica = {
      numero: i + 1,
      texto: TEMATICAS[i],
      tarjeta: `/assets/tarjetas/tarjeta_${String(i + 1).padStart(2, "0")}.png`,
    };
    sala.temporizador = setTimeout(() => empezarBomba(sala), DEMORA_BOMBA);
    responder?.({ ok: true });
    avisarSala(sala);
  });

  // Elegir el formato de papel: solo durante los 3 minutos y una sola vez
  socket.on("estacion:formato", (datos, responder) => {
    const sala = salaDe();
    const jugador = sala?.jugadores.get(socket.id);
    const formato = String(datos?.formato || "");
    if (!jugador || sala.fase !== "creacion") return responder?.({ ok: false, error: "fase" });
    if (!["vertical", "horizontal", "cuadrado"].includes(formato)) return responder?.({ ok: false, error: "formato" });
    if (jugador.formato) return responder?.({ ok: false, error: "ya-elegido" });
    jugador.formato = formato;
    responder?.({ ok: true });
    avisarSala(sala);
  });

  // Cartulinas: cuenta como usada en su primer corte; máximo 2 por jugador por partida
  socket.on("cartulina:usar", (datos, responder) => {
    const sala = salaDe();
    const jugador = sala?.jugadores.get(socket.id);
    const color = String(datos?.color || "");
    if (!jugador || sala.fase !== "creacion") return responder?.({ ok: false, error: "fase" });
    if (!COLORES_CARTULINA.includes(color)) return responder?.({ ok: false, error: "color" });
    // (sin límite de cartulinas: decisión del autor)
    jugador.cartulinas.add(color);
    responder?.({ ok: true, usadas: jugador.cartulinas.size });
  });

  // Pegar una pieza en la hoja: queda fija y forma parte del collage final
  socket.on("pieza:pegar", (datos, responder) => {
    const sala = salaDe();
    const jugador = sala?.jugadores.get(socket.id);
    if (!jugador || sala.fase !== "creacion") return responder?.({ ok: false, error: "fase" });
    if (!jugador.formato) return responder?.({ ok: false, error: "sin-formato" });
    if (jugador.collage.length >= MAX_PIEZAS) return responder?.({ ok: false, error: "limite" });
    const pieza = limpiarPieza(datos, sala, jugador);
    if (!pieza) return responder?.({ ok: false, error: "pieza" });
    jugador.collage.push(pieza);
    responder?.({ ok: true });
  });

  // Un trazo del marcador negro sobre la hoja (puntos en metros desde el centro de la hoja)
  socket.on("trazo:dibujar", (datos, responder) => {
    const sala = salaDe();
    const jugador = sala?.jugadores.get(socket.id);
    if (!jugador || sala.fase !== "creacion") return responder?.({ ok: false, error: "fase" });
    if (!jugador.formato) return responder?.({ ok: false, error: "sin-formato" });
    if (jugador.trazos.length >= MAX_TRAZOS) return responder?.({ ok: false, error: "limite" });
    const puntos = Array.isArray(datos?.puntos) ? datos.puntos.slice(0, 1500) : [];
    const limpios = puntos.map((p) => [Number(p?.[0]), Number(p?.[1])])
      .filter(([x, z]) => Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= 1 && Math.abs(z) <= 1)
      .map(([x, z]) => [Math.round(x * 1e4) / 1e4, Math.round(z * 1e4) / 1e4]);
    const grosor = Number(datos?.grosor);
    if (!limpios.length || !(grosor >= 0.001 && grosor <= 0.02)) return responder?.({ ok: false, error: "trazo" });
    jugador.trazos.push({ puntos: limpios, grosor });
    responder?.({ ok: true });
  });

  // El primero que desactiva la bomba detiene el tiempo para todos y gana 2 puntos
  socket.on("bomba:desactivar", (_, responder) => {
    const sala = salaDe();
    const jugador = sala?.jugadores.get(socket.id);
    if (!jugador || sala.fase !== "creacion") return responder?.({ ok: false, error: "fase" });
    clearTimeout(sala.temporizador);
    sala.fase = "detenida";
    sala.bomba.restante = Math.max(0, sala.bomba.fin - Date.now());
    sala.bomba.desactivador = socket.id;
    jugador.puntosExtra = PUNTOS_DESACTIVAR;
    console.log(`Sala ${sala.codigo}: ${jugador.nombre} desactivó la bomba`);
    responder?.({ ok: true });
    avisarSala(sala);
    sala.temporizador = setTimeout(() => empezarPresentacion(sala), PAUSA_ANTES_PRESENTAR);
  });

  // Votar el collage que se está presentando (escala térmica). Nadie vota por el suyo.
  socket.on("voto", (datos, responder) => {
    const sala = salaDe();
    const pr = sala?.presentacion;
    const valor = String(datos?.valor || "");
    if (!sala || sala.fase !== "presentacion" || !pr) return responder?.({ ok: false, error: "fase" });
    if (!(valor in PUNTOS_VOTO)) return responder?.({ ok: false, error: "valor" });
    const autor = pr.orden[pr.indice];
    if (autor === socket.id) return responder?.({ ok: false, error: "propio" });
    pr.votos[autor] ??= {};
    if (pr.votos[autor][socket.id]) return responder?.({ ok: false, error: "ya-voto" });
    pr.votos[autor][socket.id] = valor;
    responder?.({ ok: true });
    avisarSala(sala);
    revisarVotos(sala);
  });

  // Un clic para levantar la persiana (suma el de todos los jugadores)
  socket.on("persiana:clic", () => {
    const sala = salaDe();
    if (!sala || sala.fase !== "resultados" || !sala.persiana) return;
    const ahora = Date.now();
    if (ahora - (socket.data.ultimoClic || 0) < ESPERA_ENTRE_CLICS) return;
    socket.data.ultimoClic = ahora;
    if (sala.persiana.clics >= sala.persiana.necesarios) return;
    sala.persiana.clics += 1;
    avisarSala(sala);
  });

  // Revancha: mismas personas, misma sala y mismas fotos; se pasa directo a la máquina.
  // La elige el anfitrión (como el botón de la máquina).
  socket.on("partida:revancha", (_, responder) => {
    const sala = salaDe();
    if (!sala || sala.anfitrion !== socket.id) return responder?.({ ok: false, error: "no-anfitrion" });
    if (sala.fase !== "resultados") return responder?.({ ok: false, error: "fase" });
    clearTimeout(sala.temporizador);
    for (const j of sala.jugadores.values()) {
      Object.assign(j, { puntosExtra: 0, formato: null, cartulinas: new Set(), collage: [], trazos: [] });
    }
    Object.assign(sala, { tematica: null, bomba: null, presentacion: null, resultados: null, persiana: null, fase: "maquina" });
    sala.revancha = (sala.revancha || 0) + 1;      // para que los navegadores sepan que es otra partida
    responder?.({ ok: true });
    avisarSala(sala);
  });

  socket.on("disconnect", () => {
    const sala = salaDe();
    if (!sala) return;
    const jugador = sala.jugadores.get(socket.id);
    // En el lobby, quien se va libera su puesto y sus fotos
    if (sala.fase === "lobby" && jugador) jugador.fotos.forEach((id) => sala.fotos.delete(id));
    sala.jugadores.delete(socket.id);
    if (sala.jugadores.size === 0) return cerrarSala(sala);
    // Si se fue el anfitrión, el rol pasa al jugador que lleva más tiempo en la sala
    if (sala.anfitrion === socket.id) sala.anfitrion = sala.jugadores.keys().next().value;
    avisarSala(sala);
    revisarVotos(sala);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Servidor listo en http://localhost:${PORT}`));
