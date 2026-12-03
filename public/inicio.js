// Inicio, registro (nombre + 3 fotos), sala de espera y máquina de temáticas.
import { sonido, silenciado, silenciar } from "/sonidos.js";

const socket = io();

const FOTOS = 3;
const LADO_MAX = 1600;          // las fotos se reducen antes de enviarlas
const $ = (id) => document.getElementById(id);

const pantallas = {
  crear: $("pantalla-crear"),
  registro: $("pantalla-registro"),
  sala: $("pantalla-sala"),
  maquina: $("pantalla-maquina"),
  mesa: $("pantalla-mesa"),
  persiana: $("pantalla-persiana"),
  error: $("pantalla-error"),
};
let actual = null;

function mostrar(nombre) {
  if (actual === nombre) return;
  actual = nombre;
  Object.entries(pantallas).forEach(([clave, el]) => { el.hidden = clave !== nombre; });
  $("boton-salir").hidden = !["maquina", "mesa"].includes(nombre);
  pantallas[nombre].querySelector("[tabindex='-1']")?.focus();
}

const ERRORES = {
  "no-existe": "Esta sala no existe o ya terminó. Revisa el código o pide uno nuevo a quien creó la partida.",
  "llena": "La sala ya está completa.",
  "en-curso": "Esta partida ya empezó.",
};
function mostrarError(clave) {
  $("texto-error").textContent = ERRORES[clave] || "Revisa tu conexión e inténtalo de nuevo.";
  mostrar("error");
}

// ---------- Estado de la sala ----------
let yo = null;
let registrado = false;

function pintarSala(sala) {
  $("codigo-sala").textContent = sala.codigo;
  $("link-sala").value = `${location.origin}/sala/${sala.codigo}`;

  const filas = sala.jugadores.map((j) => {
    const nombre = j.nombre ? escapar(j.nombre) : "Nuevo jugador";
    const extra = [j.anfitrion ? "anfitrión" : "", j.id === yo ? "tú" : ""].filter(Boolean).join(", ");
    const estado = j.listo ? "Listo" : j.nombre ? "Subiendo fotos" : "Entrando…";
    return `<li class="${j.listo ? "listo" : ""}"><span class="punto"></span>
      <span class="nombre">${nombre}${extra ? ` <small>(${extra})</small>` : ""}</span>
      <span class="estado">${estado}</span></li>`;
  });
  for (let i = sala.jugadores.length; i < sala.capacidad; i++) {
    filas.push(`<li class="vacio"><span class="punto"></span><span class="nombre">Esperando jugador</span></li>`);
  }
  $("lista-jugadores").innerHTML = filas.join("");
  const listos = sala.jugadores.filter((j) => j.listo).length;
  $("cuenta-jugadores").textContent = `${listos}/${sala.jugadores.length} listos`;

  // Botón Jugar: solo lo ve el anfitrión
  const soyAnfitrion = sala.jugadores.some((j) => j.id === yo && j.anfitrion);
  $("boton-jugar").hidden = !soyAnfitrion;
  $("boton-jugar").disabled = !sala.puedeJugar;
  const faltan = sala.jugadores.length - listos;
  $("estado-jugar").textContent = !soyAnfitrion
    ? "Esperando a que el anfitrión inicie la partida."
    : sala.jugadores.length < 2
      ? "Se necesitan al menos 2 jugadores."
      : faltan > 0
        ? `Falta${faltan > 1 ? "n" : ""} ${faltan} jugador${faltan > 1 ? "es" : ""} por subir sus fotos.`
        : "Todos están listos.";

  revisarRevancha(sala);
  if (sala.fase === "maquina") actualizarMaquina(sala);
  if (["creacion", "detenida", "explosion"].includes(sala.fase)) actualizarMesa(sala);
  if (["presentacion", "resultados"].includes(sala.fase)) actualizarPresentacion(sala);
}

socket.on("sala:estado", pintarSala);

// Si se cae la conexión (por ejemplo, el servidor se apagó), se avisa en vez de no responder
let esperaConexion = null;
socket.on("disconnect", () => {
  clearTimeout(esperaConexion);
  esperaConexion = setTimeout(() => { $("aviso-conexion").hidden = false; }, 1500);
});
socket.on("connect", () => { clearTimeout(esperaConexion); $("aviso-conexion").hidden = true; });

function entrarASala(respuesta) {
  yo = respuesta.yo;
  history.replaceState(null, "", `/sala/${respuesta.sala.codigo}`);
  pintarSala(respuesta.sala);
  mostrar(registrado ? "sala" : "registro");
  if (!registrado) $("nombre").focus();
}

// ---------- 1. Crear partida ----------
pantallas.crear.addEventListener("submit", (e) => {
  e.preventDefault();
  const boton = pantallas.crear.querySelector("button[type=submit]");
  const mensaje = pantallas.crear.querySelector(".mensaje");
  const capacidad = Number(new FormData(pantallas.crear).get("capacidad"));
  ocupado(boton, "Creando…");
  mensaje.hidden = true;
  socket.timeout(5000).emit("sala:crear", { capacidad }, (err, r) => {
    libre(boton, "Crear partida");
    if (err || !r?.ok) return avisar(mensaje, "No se pudo crear la partida. Revisa tu conexión e inténtalo de nuevo.");
    entrarASala(r);
  });
});

// ---------- 2. Registro: nombre + 3 fotos ----------
const fotos = [];     // { url (vista previa), dataUrl (para enviar) }

function pintarRanuras() {
  const items = [];
  for (let i = 0; i < FOTOS; i++) {
    const f = fotos[i];
    items.push(f
      ? `<li class="ranura"><img src="${f.url}" alt="Foto ${i + 1}">
           <button type="button" class="quitar" data-quitar="${i}" aria-label="Quitar foto ${i + 1}">×</button></li>`
      : `<li class="ranura"><button type="button" class="agregar" data-agregar><span>+</span>Agregar</button></li>`);
  }
  $("ranuras").innerHTML = items.join("");
  $("contador-fotos").textContent = `${fotos.length}/${FOTOS}`;
  validarRegistro();
}

function validarRegistro() {
  const listo = $("nombre").value.trim().length > 0 && fotos.length === FOTOS;
  pantallas.registro.querySelector("button[type=submit]").disabled = !listo;
}

$("ranuras").addEventListener("click", (e) => {
  if (e.target.closest("[data-agregar]")) $("entrada-fotos").click();
  const quitar = e.target.closest("[data-quitar]");
  if (quitar) {
    const [f] = fotos.splice(Number(quitar.dataset.quitar), 1);
    URL.revokeObjectURL(f.url);
    pintarRanuras();
  }
});

$("entrada-fotos").addEventListener("change", async (e) => {
  const mensaje = pantallas.registro.querySelector(".mensaje");
  mensaje.hidden = true;
  const archivos = [...e.target.files].slice(0, FOTOS - fotos.length);
  e.target.value = "";
  for (const archivo of archivos) {
    try {
      const dataUrl = await reducir(archivo);
      fotos.push({ url: URL.createObjectURL(archivo), dataUrl });
    } catch {
      avisar(mensaje, `No se pudo abrir "${archivo.name}". Prueba con otra foto (JPG o PNG).`);
    }
  }
  pintarRanuras();
});

$("nombre").addEventListener("input", validarRegistro);

pantallas.registro.addEventListener("submit", (e) => {
  e.preventDefault();
  const boton = pantallas.registro.querySelector("button[type=submit]");
  const mensaje = pantallas.registro.querySelector(".mensaje");
  ocupado(boton, "Subiendo fotos…");
  mensaje.hidden = true;
  const datos = { nombre: $("nombre").value, fotos: fotos.map((f) => f.dataUrl) };
  socket.timeout(30000).emit("jugador:registrar", datos, (err, r) => {
    libre(boton, "Entrar a la sala");
    if (err || !r?.ok) {
      return avisar(mensaje, r?.error === "nombre"
        ? "Escribe un nombre de máximo 20 letras."
        : "No se pudieron subir las fotos. Inténtalo de nuevo.");
    }
    registrado = true;
    mostrar("sala");
  });
});

// Reduce la foto a 1600 px en su lado más largo (conserva su proporción)
async function reducir(archivo) {
  const img = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAX / Math.max(img.width, img.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(img.width * escala);
  lienzo.height = Math.round(img.height * escala);
  lienzo.getContext("2d").drawImage(img, 0, 0, lienzo.width, lienzo.height);
  img.close?.();
  return lienzo.toDataURL("image/jpeg", 0.85);
}

// ---------- 3. Sala de espera ----------
$("boton-copiar").addEventListener("click", async () => {
  const campo = $("link-sala");
  try {
    await navigator.clipboard.writeText(campo.value);
  } catch {
    campo.select();
    document.execCommand("copy");
  }
  $("aviso-copiado").textContent = "¡Link copiado!";
  setTimeout(() => { $("aviso-copiado").textContent = ""; }, 2500);
});

$("boton-jugar").addEventListener("click", () => {
  const boton = $("boton-jugar");
  boton.disabled = true;
  socket.timeout(5000).emit("partida:jugar", null, (err, r) => {
    if (err || !r?.ok) boton.disabled = false;
  });
});

// ---------- 4. Máquina de temáticas ----------
let maquina = null;          // se crea una sola vez
let cargandoMaquina = null;
let tarjetaMostrada = false;

async function actualizarMaquina(sala) {
  document.querySelector(".inicio").hidden = true;
  mostrar("maquina");
  if (!maquina) {
    cargandoMaquina ??= import("/maquina.js").then(({ crearMaquina }) =>
      crearMaquina($("pantalla-maquina"), { alPresionar: presionarMaquina }));
    $("indicacion-maquina").textContent = "Cargando la máquina…";
    maquina = await cargandoMaquina;
  }
  const anfitrion = sala.jugadores.find((j) => j.anfitrion);
  const soyAnfitrion = anfitrion?.id === yo;

  if (!sala.tematica) {
    maquina.habilitar(soyAnfitrion);
    $("boton-maquina").hidden = !soyAnfitrion;
    // Una sola instrucción arriba (el "presiona el botón" ya está escrito en la tapa del botón)
    $("indicacion-maquina").textContent = soyAnfitrion
      ? "Descubre la situación"
      : `${anfitrion?.nombre ?? "El anfitrión"} va a descubrir la situación`;
    return;
  }

  // Salió la temática: la tarjeta sale de la ranura (una sola vez)
  maquina.habilitar(false);
  $("boton-maquina").hidden = true;
  if (tarjetaMostrada) return;
  tarjetaMostrada = true;
  $("indicacion-maquina").textContent = "";
  await maquina.sacarTarjeta(sala.tematica.tarjeta);
  $("texto-tematica").textContent = sala.tematica.texto;
  $("resultado-tematica").hidden = false;
}

// Avisa al servidor; si algo falla, lo dice y deja volver a intentar
function presionarMaquina() {
  $("indicacion-maquina").textContent = "Sacando la tarjeta…";
  $("boton-maquina").hidden = true;
  socket.timeout(5000).emit("maquina:presionar", null, (err, r) => {
    if (!err && r?.ok) return;
    $("indicacion-maquina").textContent = "No se pudo presionar. Inténtalo de nuevo.";
    maquina.habilitar(true);
    $("boton-maquina").hidden = false;
  });
}

// Alternativa al clic sobre el botón 3D (teclado y lectores de pantalla)
$("boton-maquina").addEventListener("click", () => maquina?.presionarConTeclado());

// ---------- 5. Mesa de trabajo y bomba ----------
let mesa = null;
let cargandoMesa = null;
let relojActivo = false;
let desfase = 0;                 // diferencia entre el reloj del servidor y el de este navegador
let ultimoAvisoLector = null;

const formatoTiempo = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

async function actualizarMesa(sala) {
  desfase = sala.ahora - Date.now();
  // La temática queda siempre a la vista, en una etiqueta pequeña
  // (aparece cuando ya se eligió el formato: antes taparía las hojas de arriba)
  if (sala.tematica) $("texto-tematica-mesa").textContent = sala.tematica.texto;
  if (!mesa) {
    const yoJugador = sala.jugadores.find((j) => j.id === yo);
    cargandoMesa ??= import("/mesa.js").then(({ crearMesa }) =>
      crearMesa($("pantalla-mesa"), { estacion: yoJugador?.estacion ?? 1, cronometro: $("cronometro") }));
    document.querySelector(".inicio").hidden = true;
    mostrar("mesa");
    mesa = await cargandoMesa;
    fotosMesa = mesa.ponerFotos(sala.archivo.map((id) => `/fotos/${sala.codigo}/${id}`));
    if (sala.fase === "creacion") {
      arrancarReloj(sala.bomba.fin);
      mesa.intro().then(() => {
        if (!relojActivo) return;
        $("boton-desactivar").hidden = false;
        if (!formatoElegido) pedirFormato();
      });
    } else {
      await mesa.intro({ animada: false });
    }
  }

  // Formato ya elegido (por ejemplo, si llega un estado nuevo): se pone en el tapete una sola vez
  const miFormato = sala.jugadores.find((j) => j.id === yo)?.formato;
  if (miFormato && !formatoElegido) {
    formatoElegido = miFormato;
    mesa.ponerHojaEnTapete(miFormato);
    $("tematica-mesa").hidden = !$("texto-tematica-mesa").textContent;
    ocultarIndicacion();
    iniciarEstacion();
  }

  if (sala.fase === "detenida") {
    if (relojActivo) sonido.desactivar();
    relojActivo = false;
    ocultarIndicacion();
    mesa.esperarFormato(null);
    terminarEstacion();
    mesa.ponerTiempo(sala.bomba.restante);
    $("boton-desactivar").hidden = true;
    const quien = sala.jugadores.find((j) => j.id === sala.bomba.desactivador);
    $("aviso-bomba").textContent = sala.bomba.desactivador === yo
      ? `¡Desactivaste la bomba! El tiempo se detuvo en ${formatoTiempo(sala.bomba.restante)}. Ganas 2 puntos.`
      : `¡${quien?.nombre ?? "Alguien"} desactivó la bomba! El tiempo se detuvo en ${formatoTiempo(sala.bomba.restante)}.`;
    $("aviso-bomba").hidden = false;
  }

  if (sala.fase === "explosion" && !$("pantalla-perdieron").dataset.mostrada) {
    $("pantalla-perdieron").dataset.mostrada = "si";
    relojActivo = false;
    ocultarIndicacion();
    mesa.esperarFormato(null);
    terminarEstacion();
    mesa.ponerTiempo(0);
    $("boton-desactivar").hidden = true;
    $("destello").hidden = false;
    await mesa.explotar();
    $("pantalla-perdieron").hidden = false;
    setTimeout(() => { location.href = "/"; }, 6000);
  }
}

// ---- Formato de papel: se elige tocando una de las tres hojas, con un segundo toque para confirmar ----
let formatoElegido = null;
const NOMBRE_FORMATO = { vertical: "vertical", horizontal: "horizontal", cuadrado: "cuadrado" };

function indicar(html) { $("indicacion-mesa").innerHTML = html; $("indicacion-mesa").hidden = false; }
function ocultarIndicacion() { $("indicacion-mesa").hidden = true; }

function pedirFormato() {
  let candidato = null;
  let espera = null;
  indicar("Elige el formato de tu hoja: toca una de las tres hojas de arriba.");
  mesa.esperarFormato((formato) => {
    if (formato !== candidato) {
      candidato = formato;
      mesa.resaltarFormato(formato);
      indicar(`¿Formato <strong>${NOMBRE_FORMATO[formato]}</strong>? Toca la hoja otra vez para confirmarlo. Después no se puede cambiar.`);
      clearTimeout(espera);
      espera = setTimeout(() => { candidato = null; mesa.resaltarFormato(null); pedirFormatoTexto(); }, 5000);
      return;
    }
    clearTimeout(espera);
    mesa.esperarFormato(null);
    socket.timeout(5000).emit("estacion:formato", { formato }, (err, r) => {
      if (err || !r?.ok) {
        candidato = null;
        mesa.resaltarFormato(null);
        if (r?.error !== "ya-elegido") pedirFormato();
        return;
      }
      formatoElegido = formato;
      mesa.ponerHojaEnTapete(formato);
      $("tematica-mesa").hidden = !$("texto-tematica-mesa").textContent;
      ocultarIndicacion();
      iniciarEstacion();
    });
  });
}
const pedirFormatoTexto = () => indicar("Elige el formato de tu hoja: toca una de las tres hojas de arriba.");

// ---- Trabajo en la estación: mover, recortar con el bisturí y pegar con el pegastic ----
let fotosMesa = null;
let estacion = null;
let iniciandoEstacion = false;
// Ayudas y avisos: una píldora abajo que aparece unos segundos y se desvanece (no tapa la mesa)
let esperaPista = null;
function mostrarPista(texto, ms = 4500) {
  const p = $("pista-herramienta");
  p.textContent = texto;
  p.classList.remove("visible");
  void p.offsetWidth;                         // reinicia la animación de entrada
  p.classList.add("visible");
  clearTimeout(esperaPista);
  esperaPista = setTimeout(() => p.classList.remove("visible"), ms);
}
function avisarMesa(texto, { pista = false } = {}) { mostrarPista(texto, pista ? 4500 : 3500); }

async function iniciarEstacion() {
  if (estacion || iniciandoEstacion || !relojActivo) return;
  iniciandoEstacion = true;
  const { crearEstacion } = await import("/estacion.js");
  estacion = crearEstacion(mesa, {
    fotos: await fotosMesa,
    avisar: avisarMesa,
    pista(texto) { mostrarPista(texto); },
    usarCartulina(color) {
      socket.emit("cartulina:usar", { color });
    },
    dibujar(trazo) {
      socket.timeout(5000).emit("trazo:dibujar", trazo, (err, r) => {
        if (err || !r?.ok) avisarMesa("No se pudo guardar el trazo del marcador. Revisa tu conexión.");
      });
    },
    pegar(pieza) {
      socket.timeout(5000).emit("pieza:pegar", pieza, (err, r) => {
        if (err || !r?.ok) avisarMesa("No se pudo guardar la pieza pegada. Revisa tu conexión.");
      });
    },
  });
  $("barra-herramientas").hidden = false;
  iniciandoEstacion = false;
}

function terminarEstacion() {
  estacion?.detener();
  $("barra-herramientas").hidden = true;
}

$("boton-alejar").addEventListener("click", () => estacion?.alejar());

// ---------- 6. Presentación y votación de los collages ----------
let presentacionLista = null;     // promesa: los collages ya están armados en la mesa
let indiceMostrado = -1;
let miVoto = null;

async function actualizarPresentacion(sala) {
  if (!mesa) return;
  const yoJugador = sala.jugadores.find((j) => j.id === yo);
  if (!presentacionLista) {
    terminarEstacion();
    estacion?.soloPegadas();
    $("aviso-bomba").hidden = true;
    $("tematica-mesa").hidden = true;          // arriba va el cartel de cada collage
    // si no alcancé a elegir formato, el servidor me dio uno: pongo esa hoja en mi tapete
    const miCollage = (sala.collages || []).find((c) => c.id === yo);
    if (!formatoElegido && miCollage?.formato) { mesa.esperarFormato(null); mesa.ponerHojaEnTapete(miCollage.formato); }
    ocultarIndicacion();
    presentacionLista = mesa.mostrarCollages(sala.collages || [], (id) => `/fotos/${sala.codigo}/${id}`, yoJugador?.estacion);
  }
  await presentacionLista;

  if (sala.fase === "resultados") { mostrarResultados(sala); return; }

  const pr = sala.presentacion;
  const autor = sala.jugadores.find((j) => j.id === pr.autor);
  const votantes = sala.jugadores.length - 1;
  const esMio = pr.autor === yo;

  if (pr.indice !== indiceMostrado) {
    indiceMostrado = pr.indice;
    miVoto = null;
    $("votacion").hidden = true;
    await mesa.irACollage(autor?.estacion ?? 1);
    if (indiceMostrado !== pr.indice) return;        // llegó otro collage mientras se movía la cámara
    $("numero-collage").textContent = `Collage ${pr.indice + 1} de ${pr.total}`;
    $("autor-collage").textContent = esMio ? "Tu collage" : `Collage de ${autor?.nombre ?? "un jugador"}`;
    document.querySelectorAll("[data-voto]").forEach((b) => { b.disabled = esMio; b.setAttribute("aria-pressed", "false"); });
    $("bloque-votos").hidden = esMio;
    $("votacion").hidden = false;
    $("autor-collage").focus();
  }
  const votaron = pr.votaron.length;
  $("estado-votos").textContent = esMio
    ? `Los demás están calificando tu collage (${votaron} de ${votantes}).`
    : miVoto
      ? `Calificaste. Esperando a los demás (${votaron} de ${votantes}).`
      : "Califica este collage: 1, 2 o 3.";
}

document.querySelectorAll("[data-voto]").forEach((boton) => {
  boton.addEventListener("click", () => {
    if (miVoto) return;
    miVoto = boton.dataset.voto;
    sonido.voto();
    document.querySelectorAll("[data-voto]").forEach((b) => {
      b.disabled = true;
      b.setAttribute("aria-pressed", String(b === boton));
    });
    $("estado-votos").textContent = "Calificaste. Esperando a los demás…";
    socket.timeout(5000).emit("voto", { valor: miVoto }, (err, r) => {
      if (err || !r?.ok) {
        miVoto = null;
        document.querySelectorAll("[data-voto]").forEach((b) => { b.disabled = false; b.setAttribute("aria-pressed", "false"); });
        $("estado-votos").textContent = "No se pudo enviar tu calificación. Inténtalo de nuevo.";
      }
    });
  });
});

// ---------- 7. Revelación del ganador: la persiana ----------
let persiana = null;
let cargandoPersiana = null;
let persianaAbierta = false;

async function mostrarResultados(sala) {
  $("votacion").hidden = true;
  $("tabla-resultados").innerHTML = (sala.resultados || []).map((f) =>
    `<li>${f.puesto}. ${escapar(f.nombre || "Jugador")}${f.id === yo ? " (tú)" : ""}: ${f.total} puntos</li>`).join("");
  if (!cargandoPersiana) {
    const partida = partidaActual;
    cargandoPersiana = (async () => {
      const { crearPersiana } = await import("/persiana.js");
      const p = await crearPersiana($("pantalla-persiana"), { alClic: () => socket.emit("persiana:clic") });
      // Cada collage se dibuja como imagen y se cuelga en la pared según su puesto
      for (const f of sala.resultados) {
        const c = (sala.collages || []).find((x) => x.id === f.id);
        if (!c) continue;
        const imagen = await mesa.imagenCollage(c, (id) => `/fotos/${sala.codigo}/${id}`);
        p.colgar(imagen, f.puesto, { nombre: f.nombre, puntos: f.total });
      }
      if (partida !== partidaActual) { p.destruir(); return null; }
      mostrar("persiana");
      await p.bajar();
      $("ayuda-persiana").hidden = false;
      return p;
    })();
  }
  persiana = await cargandoPersiana;
  if (!persiana) return;
  const progreso = sala.persiana?.progreso ?? 0;
  $("barra-persiana").style.width = `${Math.round(progreso * 100)}%`;
  persiana.progreso(progreso);
  if (progreso >= 1 && !persianaAbierta) {
    persianaAbierta = true;
    $("ayuda-persiana").hidden = true;
    $("pantalla-persiana").classList.add("abierta");
    const yaAbierta = persiana;
    // a oscuras, parpadeo, luz y acercamiento al ganador (el título espera hasta el final)
    await persiana.abrir();
    if (persiana !== yaAbierta) return;                       // llegó una revancha mientras tanto
    const ganador = sala.resultados[0];
    $("titulo-persiana").textContent = ganador.id === yo ? "¡Ganaste!" : `El ganador es ${ganador.nombre || "un jugador"}`;
    $("titulo-persiana").classList.add("revelado");
    // botones para ver los otros puestos (y toda la pared)
    const nombres = new Map(sala.resultados.map((f) => [f.puesto, f.nombre || "Jugador"]));
    $("ver-puestos").innerHTML = persiana.puestos().map((n) =>
      `<button type="button" data-puesto="${n}" aria-pressed="${n === 1}">${n}.º <span>${escapar(nombres.get(n) || "")}</span></button>`).join("")
      + `<button type="button" data-puesto="todos" aria-pressed="false">Ver todos</button>`;
    persiana.alEnfocar(marcarPuesto);
    const soyAnfitrion = sala.jugadores.some((j) => j.id === yo && j.anfitrion);
    $("boton-revancha").hidden = !soyAnfitrion;
    $("espera-revancha").hidden = soyAnfitrion;
    $("acciones-final").hidden = false;
  }
}

function marcarPuesto(puesto) {
  document.querySelectorAll("#ver-puestos [data-puesto]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.puesto === String(puesto ?? "todos")));
  });
}
$("ver-puestos").addEventListener("click", (e) => {
  const b = e.target.closest("[data-puesto]");
  if (!b || !persiana) return;
  const puesto = b.dataset.puesto === "todos" ? null : Number(b.dataset.puesto);
  marcarPuesto(puesto);
  persiana.ver(puesto);
});

$("boton-revancha").addEventListener("click", () => {
  const boton = $("boton-revancha");
  boton.disabled = true;
  socket.timeout(5000).emit("partida:revancha", null, (err, r) => {
    if (err || !r?.ok) boton.disabled = false;
  });
});

// Revancha: mismas personas y mismas fotos; se limpia todo y se vuelve a la máquina
let partidaActual = null;
function revisarRevancha(sala) {
  const numero = sala.revancha ?? 0;
  if (partidaActual === null) partidaActual = numero;
  if (numero === partidaActual) return;
  partidaActual = numero;
  persiana?.destruir();
  persiana = null; cargandoPersiana = null; persianaAbierta = false;
  terminarEstacion();
  mesa?.destruir();
  mesa = null; cargandoMesa = null; relojActivo = false;
  formatoElegido = null; fotosMesa = null; estacion = null;
  presentacionLista = null; indiceMostrado = -1; miVoto = null;
  tarjetaMostrada = false;
  maquina?.reiniciar();
  $("resultado-tematica").hidden = true;
  for (const id of ["votacion", "aviso-bomba", "indicacion-mesa", "barra-herramientas", "boton-desactivar",
    "destello", "pantalla-perdieron", "tematica-mesa", "acciones-final", "ayuda-persiana", "boton-revancha", "espera-revancha"]) $(id).hidden = true;
  const desactivar = $("boton-desactivar");
  desactivar.disabled = false;
  desactivar.classList.remove("confirmar");
  desactivar.querySelector(".texto-desactivar").textContent = "Desactivar bomba";
  delete $("pantalla-perdieron").dataset.mostrada;
  $("boton-revancha").disabled = false;
  $("pantalla-persiana").classList.remove("abierta");
  $("titulo-persiana").textContent = "El ganador es...";
  $("titulo-persiana").classList.remove("revelado");
  $("ver-puestos").innerHTML = "";
  $("barra-persiana").style.width = "0";
}

// El reloj se calcula con la hora de fin que dio el servidor: todos ven lo mismo
let ultimoTic = null;
function arrancarReloj(fin) {
  relojActivo = true;
  const tic = () => {
    if (!relojActivo) return;
    const restante = fin - (Date.now() + desfase);
    mesa.ponerTiempo(restante);
    // tic cada segundo (más agudo en los últimos 10)
    const segundo = Math.ceil(restante / 1000);
    if (segundo !== ultimoTic && segundo > 0 && segundo <= 600) { if (ultimoTic !== null) sonido.tic(segundo <= 10); ultimoTic = segundo; }
    // Para lectores de pantalla: avisar cada 30 segundos
    const bloque = Math.ceil(restante / 30000);
    if (bloque !== ultimoAvisoLector) {
      ultimoAvisoLector = bloque;
      $("tiempo-lector").textContent = `Quedan ${formatoTiempo(restante)}`;
    }
    requestAnimationFrame(tic);
  };
  tic();
}

// Desactivar en dos toques, para que nadie la desactive por accidente
let esperaConfirmar = null;
$("boton-desactivar").addEventListener("click", () => {
  const boton = $("boton-desactivar");
  const texto = boton.querySelector(".texto-desactivar");
  if (!boton.classList.contains("confirmar")) {
    boton.classList.add("confirmar");
    texto.textContent = "Toca otra vez";
    esperaConfirmar = setTimeout(() => { boton.classList.remove("confirmar"); texto.textContent = "Desactivar bomba"; }, 3000);
    return;
  }
  clearTimeout(esperaConfirmar);
  boton.disabled = true;
  socket.timeout(5000).emit("bomba:desactivar", null, (err, r) => {
    if (err || !r?.ok) {
      boton.disabled = false;
      boton.classList.remove("confirmar");
      texto.textContent = "Desactivar bomba";
    }
  });
});

// ---------- Utilidades ----------
function ocupado(boton, texto) { boton.disabled = true; boton.textContent = texto; }
function libre(boton, texto) { boton.disabled = false; boton.textContent = texto; validarRegistro(); }
function avisar(el, texto) { el.textContent = texto; el.hidden = false; }
function escapar(t) { return t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

// ---------- Unirse con el código de la sala ----------
function unirseConCodigo() {
  const campo = $("codigo-unirse");
  const codigo = campo.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const mensaje = $("mensaje-unirse");
  mensaje.hidden = true;
  if (codigo.length !== 5) { avisar(mensaje, "El código tiene 5 letras o números (está en la sala de espera de quien creó la partida)."); campo.focus(); return; }
  const boton = $("boton-unirse");
  boton.disabled = true;
  socket.timeout(5000).emit("sala:unirse", { codigo }, (err, r) => {
    boton.disabled = false;
    if (err || !r?.ok) return avisar(mensaje, ERRORES[r?.error] || "No se pudo entrar. Revisa el código e inténtalo de nuevo.");
    entrarASala(r);
  });
}
$("boton-unirse").addEventListener("click", unirseConCodigo);
$("codigo-unirse").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); unirseConCodigo(); } });
$("codigo-unirse").addEventListener("input", (e) => { e.target.value = e.target.value.toUpperCase(); });

// ---------- Salir de la partida (dos toques) ----------
let esperaSalir = null;
$("boton-salir").addEventListener("click", () => {
  const b = $("boton-salir");
  if (!b.classList.contains("confirmar")) {
    b.classList.add("confirmar");
    b.textContent = "¿Salir? Toca otra vez";
    esperaSalir = setTimeout(() => { b.classList.remove("confirmar"); b.textContent = "← Salir"; }, 3000);
    return;
  }
  clearTimeout(esperaSalir);
  location.href = "/";
});

// ---------- Sonido: activar o silenciar ----------
function pintarSonido() {
  const b = $("boton-sonido");
  const no = silenciado();
  b.setAttribute("aria-pressed", String(no));
  b.setAttribute("aria-label", no ? "Activar sonidos" : "Silenciar sonidos");
  b.title = b.getAttribute("aria-label");
}
$("boton-sonido").addEventListener("click", () => { silenciar(!silenciado()); pintarSonido(); if (!silenciado()) sonido.clic(); });
pintarSonido();

// ---------- Arranque: inicio o link de sala ----------
pintarRanuras();
const coincide = location.pathname.match(/^\/sala\/([A-Za-z0-9]+)\/?$/);
if (coincide) {
  pantallas.crear.hidden = true;
  socket.timeout(5000).emit("sala:unirse", { codigo: coincide[1].toUpperCase() }, (err, r) => {
    if (err || !r?.ok) return mostrarError(r?.error);
    entrarASala(r);
  });
} else {
  mostrar("crear");
}
