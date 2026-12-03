// Trabajo en la estación: piezas (fotos y cartulinas), bisturí (corte libre) y pegastic.
//
// Cada pieza guarda su imagen de origen y una lista de cortes ("ops"). Un corte es un polígono
// en coordenadas de la imagen (0 a 1) y dice si la pieza se queda con lo de DENTRO o lo de FUERA.
// Al cortar, la pieza se divide en dos: lo recortado (dentro) y el sobrante (fuera), que no desaparece.
//
// Cómo se usa (todo se hace tocando los objetos, sin botones):
//  - Tocar una foto o cartulina: sube hasta la pantalla y se ve grande. Debajo flotan el bisturí
//    y el pegastic. Tocar el bisturí: va a la mano y se dibuja el corte sobre la pieza grande.
//    Tocar el pegastic: la pieza baja a la hoja y queda pegada. Arrastrar la pieza: baja a la mesa
//    bajo el dedo. Tocar fuera: la pieza vuelve a su lugar.
//  - En la mesa: arrastrar una pieza la mueve. Tocar el pegastic de la mesa lo toma; luego, tocar
//    una pieza que esté sobre la hoja la pega.
import * as THREE from "three";
import { bordePapel, espejar, planoTinta } from "/mesa.js";
import { sonido } from "/sonidos.js";

const ALTO_BASE = 0.004;          // las piezas flotan apenas sobre la mesa
const PASO_ALTURA = 0.0006;       // cada pieza nueva queda un poco más arriba que la anterior
const MIN_PUNTOS = 6;
const UMBRAL_ARRASTRE = 10;       // píxeles que hay que mover el dedo para que cuente como arrastre

export function crearEstacion(mesa, { fotos, avisar, pista, usarCartulina, pegar, dibujar = () => {} }) {
  const tapete = mesa.tapete;
  const lienzo = mesa.lienzo;
  const piezas = [];
  let orden = 0;
  let activa = true;
  const cartulinasUsadas = new Set();

  // =====================================================================
  // Piezas
  // =====================================================================
  function crearPieza({ fuente, lienzo: origen, ancho, alto, ops = [], x, z, giro, cartulina = null, espejo = false }) {
    const lienzoPieza = document.createElement("canvas");
    lienzoPieza.width = origen.width;
    lienzoPieza.height = origen.height;
    const textura = new THREE.CanvasTexture(lienzoPieza);
    textura.colorSpace = THREE.SRGBColorSpace;
    textura.flipY = false;
    textura.anisotropy = 4;
    const geo = new THREE.PlaneGeometry(ancho, alto);
    geo.rotateX(-Math.PI / 2);                                   // acostada sobre la mesa
    // u de izquierda a derecha, v de arriba (lejos del jugador) a abajo, como la imagen
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / ancho + 0.5, pos.getZ(i) / alto + 0.5);
    const mat = new THREE.MeshStandardMaterial({ map: textura, transparent: true, alphaTest: 0.5, roughness: 0.75, side: THREE.DoubleSide });
    const malla = new THREE.Mesh(geo, mat);
    malla.position.set(x, 0, z);
    malla.rotation.y = giro;
    tapete.add(malla);
    const pieza = { fuente, lienzo: origen, ancho, alto, ops, malla, lienzoPieza, textura, pegada: false, cartulina, espejo };
    malla.userData.pieza = pieza;
    dibujarPieza(pieza);
    alFrente(pieza);
    piezas.push(pieza);
    return pieza;
  }

  // La imagen de la pieza = imagen de origen recortada con sus cortes
  function aplicarCortes(g, origen, ops, W, H) {
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, W, H);
    g.drawImage(origen, 0, 0, W, H);
    for (const op of ops) {
      g.globalCompositeOperation = op.dentro ? "destination-in" : "destination-out";
      g.beginPath();
      op.poli.forEach(([u, v], i) => (i ? g.lineTo(u * W, v * H) : g.moveTo(u * W, v * H)));
      g.closePath();
      g.fillStyle = "#000";
      g.fill();
    }
    bordePapel(g, ops, W, H);
    g.globalCompositeOperation = "source-over";
  }
  function dibujarPieza(p) {
    const g = p.lienzoPieza.getContext("2d", { willReadFrequently: true });
    aplicarCortes(g, p.lienzo, p.ops, p.lienzoPieza.width, p.lienzoPieza.height);
    p.textura.needsUpdate = true;
    p.bordes = null;                       // el mapa de bordes del imán se vuelve a calcular
  }

  // ---------- Imán del bisturí ----------
  // Mapa de bordes de la pieza: dónde cambia fuerte el color (o donde termina el papel), y hacia
  // dónde va cada borde. El imán solo atrae el trazo hacia un borde cercano cuando el dedo va
  // A LO LARGO de ese borde (en su misma dirección). Si el dedo lo cruza, no lo desvía: así se
  // pueden dibujar formas libres, como un círculo, aunque pasen sobre letras o el borde de la foto.
  const LADO_MAPA = 240, RADIO_IMAN = 8, UMBRAL_IMAN = 0.25, ALINEACION_MIN = 0.8;
  // El imán solo actúa cuando el dedo va despacio (siguiendo un contorno con cuidado).
  // Rápido = corte libre, exactamente como se dibuja.
  const VELOCIDAD_IMAN = 0.22;           // píxeles por milisegundo
  function mapaBordes(p) {
    if (p.bordes) return p.bordes;
    const r = LADO_MAPA / Math.max(p.lienzoPieza.width, p.lienzoPieza.height);
    const W = Math.max(8, Math.round(p.lienzoPieza.width * r)), H = Math.max(8, Math.round(p.lienzoPieza.height * r));
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(p.lienzoPieza, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data;
    const lum = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const a = d[i * 4 + 3] / 255;
      lum[i] = ((0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]) / 255) * a;   // fuera del papel = negro
    }
    const borde = new Float32Array(W * H);
    const tx = new Float32Array(W * H), ty = new Float32Array(W * H);   // dirección del borde (tangente)
    let max = 1e-6;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const L = (dx, dy) => lum[(y + dy) * W + (x + dx)];
        const gx = -L(-1, -1) - 2 * L(-1, 0) - L(-1, 1) + L(1, -1) + 2 * L(1, 0) + L(1, 1);
        const gy = -L(-1, -1) - 2 * L(0, -1) - L(1, -1) + L(-1, 1) + 2 * L(0, 1) + L(1, 1);
        const v = Math.hypot(gx, gy);
        const i = y * W + x;
        borde[i] = v;
        if (v > 1e-6) { tx[i] = -gy / v; ty[i] = gx / v; }
        if (v > max) max = v;
      }
    }
    for (let i = 0; i < borde.length; i++) borde[i] /= max;
    p.bordes = { W, H, borde, tx, ty };
    return p.bordes;
  }
  // Pega (u, v) a un borde cercano solo si el trazo va en la dirección de ese borde.
  // "dir" es la dirección del trazo (en coordenadas de la imagen) y "previo" el último punto pegado.
  function iman(p, u, v, dir, previo) {
    const { W, H, borde, tx, ty } = mapaBordes(p);
    const largo = dir ? Math.hypot(dir[0] * W, dir[1] * H) : 0;
    if (largo < 0.6) return [u, v];                              // sin dirección clara todavía: no atrae
    const dx0 = (dir[0] * W) / largo, dy0 = (dir[1] * H) / largo;
    const cx = Math.round(u * W), cy = Math.round(v * H);
    let mejor = null, puntaje = UMBRAL_IMAN;
    for (let dy = -RADIO_IMAN; dy <= RADIO_IMAN; dy++) {
      for (let dx = -RADIO_IMAN; dx <= RADIO_IMAN; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        const dist = Math.hypot(dx, dy);
        if (dist > RADIO_IMAN) continue;
        const i = y * W + x;
        const alineado = Math.abs(tx[i] * dx0 + ty[i] * dy0);   // 1 = el trazo va a lo largo del borde
        if (alineado < ALINEACION_MIN) continue;
        // sin saltos: el punto pegado no puede alejarse mucho del anterior
        if (previo && Math.hypot(x / W - previo[0], (y / H - previo[1]) * (H / W)) * W > RADIO_IMAN + largo * 1.5) continue;
        const valor = borde[i] * alineado - dist * 0.02;
        if (valor > puntaje) { puntaje = valor; mejor = [x / W, y / H]; }
      }
    }
    return mejor || [u, v];
  }
  // ¿Le queda papel a una pieza con estos cortes? (se revisa en una versión pequeña)
  function tienePapel(origen, ops) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d", { willReadFrequently: true });
    aplicarCortes(g, origen, ops, 64, 64);
    const d = g.getImageData(0, 0, 64, 64).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 127) n++;
    return n > 6;
  }
  // ¿Hay papel (no transparente) en este punto de la pieza?
  function opaco(p, u, v) {
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    const g = p.lienzoPieza.getContext("2d", { willReadFrequently: true });
    const x = Math.min(p.lienzoPieza.width - 1, Math.floor(u * p.lienzoPieza.width));
    const y = Math.min(p.lienzoPieza.height - 1, Math.floor(v * p.lienzoPieza.height));
    return g.getImageData(x, y, 1, 1).data[3] > 127;
  }
  function alFrente(p) {
    orden += 1;
    p.malla.position.y = ALTO_BASE + orden * PASO_ALTURA;
    p.malla.renderOrder = orden;
  }
  function quitar(p) {
    p.malla.parent?.remove(p.malla);
    piezas.splice(piezas.indexOf(p), 1);
  }

  // Fotos: reemplazan a las casillas de la mesa
  for (const f of fotos) {
    if (!f.casilla) continue;
    crearPieza({
      fuente: { tipo: "foto", num: f.num }, lienzo: f.lienzo, ancho: f.ancho, alto: f.alto,
      x: f.casilla.position.x, z: f.casilla.position.z, giro: anguloY(f.casilla),
    });
    f.casilla.visible = false;
  }
  // Cartulinas, en el mismo orden del abanico: azul abajo, amarilla arriba
  for (const color of ["Azul", "Rojo", "Amarillo"]) {
    const original = tapete.children.find((o) => o.name.startsWith(`Cartulina_${color}_`));
    if (!original) continue;
    original.geometry.computeBoundingBox();
    const caja = original.geometry.boundingBox;
    const ancho = caja.max.x - caja.min.x, alto = caja.max.z - caja.min.z;
    const centro = caja.getCenter(new THREE.Vector3()).applyMatrix4(original.matrix);
    crearPieza({
      fuente: { tipo: "cartulina", color: color.toLowerCase() }, cartulina: color.toLowerCase(),
      lienzo: lienzoCartulina(original.material, ancho / alto), ancho, alto,
      x: centro.x, z: centro.z, giro: anguloY(original),
    });
    original.visible = false;
  }

  // =====================================================================
  // Herramientas sobre la mesa (el pegastic se puede tomar en la mesa para pegar)
  // =====================================================================
  const bisturi = tapete.children.find((o) => o.name.startsWith("Bisturi_"));
  const pegastic = tapete.children.find((o) => o.name.startsWith("Pegastic_"));
  const reposo = new Map();
  for (const h of [bisturi, pegastic]) if (h) reposo.set(h, { pos: h.position.clone(), quat: h.quaternion.clone() });
  const puntaBisturi = new THREE.Vector3(-0.042, 0, 0);     // punta de la cuchilla, en coordenadas del bisturí
  bisturi?.traverse((o) => {
    if (o.isMesh && o.material?.name === "Bisturi_Cuchilla") {
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox;
      puntaBisturi.set(b.min.x, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2).applyMatrix4(o.matrix);
    }
  });
  const QUAT_PEGASTIC = (() => {
    const d = new THREE.Vector3(0.28, 0.9, 0.35).normalize();
    const lado = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(lado, d, new THREE.Vector3().crossVectors(lado, d)));
  })();

  // Marcador negro grueso (permanente): se toma tocándolo y se dibuja sobre la hoja
  const marcador = crearMarcador();
  marcador.name = "Marcador_Estacion";
  tapete.add(marcador);
  {
    const base = pegastic ? pegastic.position : new THREE.Vector3();
    marcador.position.set(base.x + 0.05, 0.0095, base.z - 0.06);
    reposo.set(marcador, { pos: marcador.position.clone(), quat: QUAT_MARCADOR_MESA.clone() });
    marcador.quaternion.copy(QUAT_MARCADOR_MESA);
  }

  let pegasticEnMano = false;
  let marcadorEnMano = false;
  const puntoMano = new THREE.Vector3();
  let alturaMano = 0;
  function destinoMesa(obj) {
    if (obj === pegastic && pegasticEnMano) {
      return { pos: puntoMano.clone().add(new THREE.Vector3(0, 0.006 + alturaMano, 0)), quat: QUAT_PEGASTIC };
    }
    if (obj === marcador && marcadorEnMano) {
      // la punta toca el papel donde está el dedo; el cuerpo inclinado hacia el jugador
      return { pos: puntoMano.clone().add(new THREE.Vector3(0, toque?.tipo === "marcador" ? 0.0015 : 0.004, 0)), quat: QUAT_MARCADOR_MANO };
    }
    return reposo.get(obj);
  }

  // Tinta del marcador sobre la hoja (se crea con el primer trazo)
  let tinta = null;
  const trazos = [];
  function capaTinta() {
    if (tinta) return tinta;
    const hoja = mesa.hoja;
    hoja.geometry.computeBoundingBox();
    const cb = hoja.geometry.boundingBox;
    const w = (cb.max.x - cb.min.x) * hoja.scale.x, h = (cb.max.z - cb.min.z) * hoja.scale.z;
    tinta = planoTinta(w, h);
    tinta.malla.position.set(hoja.position.x, 0, hoja.position.z);
    tinta.malla.rotation.y = anguloY(hoja);
    tapete.add(tinta.malla);
    return tinta;
  }
  function puntoEnHoja(p) {
    const enHoja = enLaHoja(p);
    if (!enHoja) return null;
    const hoja = mesa.hoja;
    return [Math.round(enHoja.x * hoja.scale.x * 1e4) / 1e4, Math.round(enHoja.z * hoja.scale.z * 1e4) / 1e4];
  }

  // =====================================================================
  // Capa "de cerca": la pieza elegida sube a la pantalla; el bisturí y el pegastic flotan debajo.
  // Se dibuja encima de todo, con una cámara en píxeles de pantalla (x a la derecha, y hacia arriba).
  // =====================================================================
  const escenaCerca = new THREE.Scene();
  escenaCerca.environment = mesa.escena.environment;
  escenaCerca.add(new THREE.HemisphereLight(0xffffff, 0x666666, 1.6));
  const luzCerca = new THREE.DirectionalLight(0xffffff, 1.4);
  luzCerca.position.set(-300, 500, 900);
  escenaCerca.add(luzCerca);
  const camCerca = new THREE.OrthographicCamera(0, 1, 0, -1, -5000, 5000);
  const velo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x0e0e10, transparent: true, opacity: 0, depthWrite: false }));
  velo.position.z = -3000;
  escenaCerca.add(velo);
  const bisturiCerca = bisturi?.clone(true);
  const pegasticCerca = pegastic?.clone(true);
  for (const o of [bisturiCerca, pegasticCerca]) if (o) { o.visible = false; escenaCerca.add(o); }
  const largo = (obj) => {
    const copia = obj.clone(true);
    copia.position.set(0, 0, 0); copia.quaternion.identity();
    copia.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(copia);
    return Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
  };
  const largoBisturi = bisturi ? largo(bisturi) : 1;
  const largoPegastic = pegastic ? largo(pegastic) : 1;
  const escalaBase = { b: bisturiCerca?.scale.clone(), p: pegasticCerca?.scale.clone() };

  let cerca = null;     // { pieza, origen: {pos, giro}, cx, cy, escala, giro, herramienta: null | "bisturi", animando }
  let W = 1, H = 1;
  const dedo = { x: 0, y: 0 };

  mesa.encima((renderer, ancho, alto) => {
    W = ancho; H = alto;
    if (!cerca && velo.material.opacity <= 0.001) return;
    Object.assign(camCerca, { left: 0, right: W, top: 0, bottom: -H });
    camCerca.updateProjectionMatrix();
    velo.scale.set(W, H, 1);
    velo.position.set(W / 2, -H / 2, -3000);
    renderer.render(escenaCerca, camCerca);
  });

  // Dónde va cada cosa en la pantalla (en píxeles)
  function disposicion() {
    // La pieza va debajo del cronómetro (que sigue a la vista) y deja espacio abajo para las herramientas
    const esquina = document.querySelector(".esquina-bomba")?.getBoundingClientRect();
    const r = lienzo.getBoundingClientRect();
    const techo = esquina && esquina.width && esquina.left < r.left + W * 0.6 ? esquina.bottom - r.top + 16 : 16;
    const espacioHerr = Math.min(150, H * 0.18);
    let lado = Math.min(W * 0.74, H * 0.48, 560, H - techo - espacioHerr - 120);
    lado = Math.max(lado, 120);
    const cy = Math.max(H * 0.42, techo + lado / 2);
    const filaHerr = Math.min(cy + lado / 2 + espacioHerr * 0.6, H - 125);   // sin tapar la ayuda de abajo
    const sep = Math.min(W * 0.24, 190);
    const largoH = Math.min(W * 0.36, 230);
    return { lado, cx: W / 2, cy, bisturi: [W / 2 + sep, filaHerr], pegastic: [W / 2 - sep, filaHerr], largoH };
  }

  // Coloca una pieza en la capa de cerca: centro (px), escala (px por metro) y giro en pantalla
  function ponerCerca(p, cx, cy, escala, giro) {
    p.malla.position.set(cx, -cy, 0);
    p.malla.rotation.set(Math.PI / 2, 0, giro, "ZYX");          // de acostada a mirar a la pantalla
    p.malla.scale.setScalar(escala);
  }
  // Posición en pantalla y tamaño aparente (px por metro) de una pieza que está en la mesa
  function enPantalla(p) {
    const cam = mesa.camara();
    const r = lienzo.getBoundingClientRect();
    p.malla.updateMatrixWorld(true);
    const a = p.malla.getWorldPosition(new THREE.Vector3());
    const b = p.malla.localToWorld(new THREE.Vector3(p.ancho, 0, 0));
    const pa = a.clone().project(cam), pb = b.clone().project(cam);
    const x = (pa.x + 1) / 2 * r.width, y = (1 - pa.y) / 2 * r.height;
    const xb = (pb.x + 1) / 2 * r.width, yb = (1 - pb.y) / 2 * r.height;
    return { x, y, escala: Math.hypot(xb - x, yb - y) / p.ancho };
  }

  // Herramientas flotando debajo de la pieza (con un leve vaivén)
  function ubicarHerramientasCerca(t) {
    const d = disposicion();
    if (bisturiCerca) {
      if (cerca?.herramienta === "bisturi") {
        // En la mano: la punta de la cuchilla sigue al dedo
        bisturiCerca.rotation.set(Math.PI / 2, 0, -0.75, "ZYX");
        bisturiCerca.scale.copy(escalaBase.b).multiplyScalar((d.largoH * 1.15) / largoBisturi);
        bisturiCerca.position.set(0, 0, 400);
        bisturiCerca.updateMatrixWorld(true);
        const punta = bisturiCerca.localToWorld(puntaBisturi.clone());
        bisturiCerca.position.x += dedo.x - punta.x;
        bisturiCerca.position.y += -dedo.y - punta.y;
      } else {
        bisturiCerca.rotation.set(Math.PI / 2, 0, -0.5 + Math.sin(t * 1.7) * 0.05, "ZYX");
        bisturiCerca.scale.copy(escalaBase.b).multiplyScalar(d.largoH / largoBisturi);
        bisturiCerca.position.set(d.bisturi[0], -d.bisturi[1] + Math.sin(t * 2.1) * 4, 300);
      }
    }
    if (pegasticCerca) {
      pegasticCerca.rotation.set(0.35, 0, Math.PI / 2 + 0.45 + Math.sin(t * 1.9) * 0.05, "ZYX");
      pegasticCerca.scale.copy(escalaBase.p).multiplyScalar((d.largoH * 0.8) / largoPegastic);
      pegasticCerca.position.set(d.pegastic[0], -d.pegastic[1] + Math.sin(t * 2.3 + 1) * 4, 300);
    }
  }

  // ¿Qué hay bajo el dedo en la capa de cerca?
  function cajaPantalla(obj) {
    obj.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(obj);
    return { x0: b.min.x - 14, x1: b.max.x + 14, y0: -b.max.y - 14, y1: -b.min.y + 14 };
  }
  const dentroDe = (c, x, y) => x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1;
  // Punto de pantalla -> coordenadas de la imagen de la pieza de cerca
  function uvCerca(x, y) {
    const { cx, cy, escala, giro } = cerca;
    const dx = x - cx, dy = y - cy;
    const c = Math.cos(giro), s = Math.sin(giro);
    const lx = dx * c - dy * s, ly = dx * s + dy * c;          // deshacer el giro en pantalla
    return [lx / (cerca.pieza.ancho * escala) + 0.5, ly / (cerca.pieza.alto * escala) + 0.5];
  }

  // Coordenadas de la imagen de la pieza de cerca -> punto de pantalla
  function pantallaDesdeUV(u, v) {
    const { cx, cy, escala, giro } = cerca;
    const lx = (u - 0.5) * cerca.pieza.ancho * escala, ly = (v - 0.5) * cerca.pieza.alto * escala;
    const c = Math.cos(giro), s = Math.sin(giro);
    return [cx + lx * c + ly * s, cy - lx * s + ly * c];
  }
  // Punto del dedo -> punto pegado al borde (en pantalla). "estado" guarda el trazo en curso.
  function puntoConIman(x, y, estado, tiempo = performance.now()) {
    const [u, v] = uvCerca(x, y);
    // Velocidad del dedo (suavizada): si va rápido, el corte es libre
    if (estado?.pantalla) {
      const dt = Math.max(1, tiempo - estado.tiempo);
      const vel = Math.hypot(x - estado.pantalla[0], y - estado.pantalla[1]) / dt;
      estado.vel = estado.vel === undefined ? vel : estado.vel * 0.7 + vel * 0.3;
    }
    if (estado) { estado.pantalla = [x, y]; estado.tiempo = tiempo; }
    if (!estado || estado.vel === undefined || estado.vel > VELOCIDAD_IMAN) {
      if (estado) { estado.crudo = [u, v]; estado.pegado = [u, v]; estado.dir = null; }
      return [x, y];
    }
    let dir = null;
    if (estado?.crudo) {
      dir = [u - estado.crudo[0], v - estado.crudo[1]];
      // suavizar la dirección con la anterior, para que no tiemble
      if (estado.dir) dir = [dir[0] * 0.6 + estado.dir[0] * 0.4, dir[1] * 0.6 + estado.dir[1] * 0.4];
    }
    const [ui, vi] = iman(cerca.pieza, u, v, dir, estado?.pegado);
    if (estado) { estado.crudo = [u, v]; estado.dir = dir; estado.pegado = [ui, vi]; }
    return pantallaDesdeUV(ui, vi);
  }

  async function acercarPieza(p) {
    if (cerca || p.pegada) return;
    sonido.papel();
    const desde = enPantalla(p);
    const origen = { pos: p.malla.position.clone(), giro: p.malla.rotation.y };
    tapete.remove(p.malla);
    escenaCerca.add(p.malla);
    p.malla.renderOrder = 10;
    const d = disposicion();
    const escalaFinal = d.lado / Math.max(p.ancho, p.alto);
    cerca = { pieza: p, origen, cx: d.cx, cy: d.cy, escala: escalaFinal, giro: 0, herramienta: null, animando: true };
    for (const h of [bisturi, pegastic, marcador]) if (h) h.visible = false;                // las herramientas "vuelan" a la pantalla
    for (const h of [bisturiCerca, pegasticCerca]) if (h) h.visible = true;
    pista("Toca el bisturí para cortarla o el pegastic para pegarla en tu hoja. Arrástrala para dejarla en la mesa; toca fuera para soltarla.");
    await mesa.animar(0.45, (t) => {
      const k = 1 - Math.pow(1 - t, 3);
      ponerCerca(p, lerp(desde.x, d.cx, k), lerp(desde.y, d.cy, k), lerp(desde.escala, escalaFinal, k), lerp(origen.giro, 0, k));
      velo.material.opacity = 0.6 * k;
    });
    if (cerca) cerca.animando = false;
  }

  // La pieza de cerca vuelve a la mesa (a "destino", en coordenadas del tapete)
  async function soltarCerca(destino = null, { animada = true } = {}) {
    if (!cerca) return null;
    sonido.papel();
    const { pieza: p, origen } = cerca;
    cerca.animando = true;
    cerca.herramienta = null;
    const pos = destino ? destino.clone() : origen.pos.clone();
    // dónde se verá en la mesa
    escenaCerca.remove(p.malla);
    tapete.add(p.malla);
    p.malla.position.set(pos.x, p.malla.position.y, pos.z);
    p.malla.position.copy(pos); p.malla.rotation.set(0, origen.giro, 0); p.malla.scale.setScalar(1);
    const hasta = enPantalla(p);
    tapete.remove(p.malla);
    escenaCerca.add(p.malla);
    const desde = { x: cerca.cx, y: cerca.cy, escala: cerca.escala, giro: cerca.giro };
    if (animada) {
      await mesa.animar(0.35, (t) => {
        const k = t * t;
        ponerCerca(p, lerp(desde.x, hasta.x, k), lerp(desde.y, hasta.y, k), lerp(desde.escala, hasta.escala, k), lerp(desde.giro, origen.giro, k));
        velo.material.opacity = 0.6 * (1 - k);
      });
    }
    velo.material.opacity = 0;
    escenaCerca.remove(p.malla);
    tapete.add(p.malla);
    p.malla.position.copy(pos);
    p.malla.rotation.set(0, origen.giro, 0);
    p.malla.scale.setScalar(1);
    alFrente(p);
    for (const h of [bisturi, pegastic, marcador]) if (h) h.visible = true;
    for (const h of [bisturiCerca, pegasticCerca]) if (h) h.visible = false;
    cerca = null;
    pistaMesa();
    return p;
  }

  // Volumen del sonido de arrastre según la velocidad del dedo
  function sonarArrastre(t, x, y, tiempo) {
    if (!t.sonido) return;
    const [x0, y0, t0] = t.ultimo;
    const vel = Math.hypot(x - x0, y - y0) / Math.max(8, tiempo - t0);
    t.sonido.mover(vel);
    t.ultimo = [x, y, tiempo];
    clearTimeout(t.quieto);
    t.quieto = setTimeout(() => t.sonido?.mover(0), 90);      // si el dedo se detiene, se calla
  }

  // ---- Voltear (espejo) y rasgar: dos botones debajo de la pieza de cerca ----
  const acciones = document.createElement("div");
  acciones.className = "acciones-pieza";
  acciones.hidden = true;
  acciones.innerHTML = `<button type="button" data-accion="voltear"><span aria-hidden="true">⇋</span> Voltear</button>
    <button type="button" data-accion="rasgar" aria-pressed="false"><span aria-hidden="true">≈</span> Rasgar</button>`;
  lienzo.parentElement.append(acciones);
  acciones.addEventListener("pointerdown", (e) => e.stopPropagation());
  acciones.addEventListener("click", (e) => {
    const b = e.target.closest("[data-accion]");
    if (!b || !cerca || cerca.animando) return;
    if (b.dataset.accion === "voltear") voltearCerca();
    else {
      cerca.herramienta = cerca.herramienta === "rasgar" ? null : "rasgar";
      pista(cerca.herramienta === "rasgar" ? "Dibuja por dónde quieres rasgar la pieza: el borde quedará rasgado." : "Toca el bisturí para cortarla o el pegastic para pegarla en tu hoja.");
    }
  });
  function ubicarAcciones() {
    const ver = !!cerca && !cerca.animando && activa;
    acciones.hidden = !ver;
    if (!ver) return;
    const d = disposicion();
    const lado = Math.max(cerca.pieza.ancho, cerca.pieza.alto) * cerca.escala;
    acciones.style.left = `${d.cx}px`;
    acciones.style.top = `${Math.min(cerca.cy + lado / 2 + 14, H - 170)}px`;
    acciones.querySelector('[data-accion="rasgar"]').setAttribute("aria-pressed", String(cerca.herramienta === "rasgar"));
  }
  // Voltear: la pieza gira como una hoja en el aire y queda en espejo
  async function voltearCerca() {
    const p = cerca.pieza;
    sonido.voltear();
    cerca.animando = true;
    let cambiada = false;
    await mesa.animar(0.42, (t) => {
      ponerCerca(p, cerca.cx, cerca.cy, cerca.escala, cerca.giro);
      p.malla.scale.x = cerca.escala * Math.max(0.02, Math.abs(Math.cos(Math.PI * t)));
      if (!cambiada && t >= 0.5) {
        cambiada = true;
        p.espejo = !p.espejo;
        p.lienzo = espejar(p.lienzo);
        p.ops = p.ops.map((op) => ({ ...op, poli: op.poli.map(([u, v]) => [1 - u, v]) }));
        dibujarPieza(p);
      }
    });
    ponerCerca(p, cerca.cx, cerca.cy, cerca.escala, cerca.giro);
    cerca.animando = false;
  }

  // Corte con el bisturí sobre la pieza de cerca
  function cortarCerca(puntos, rasgar = false) {
    if (puntos.length < MIN_PUNTOS) { avisar(rasgar ? "Mantén presionado y dibuja por dónde quieres rasgar." : "Mantén presionado y dibuja la forma que quieres recortar."); return; }
    const p = cerca.pieza;
    let linea = suavizarTrazo(puntos);
    if (rasgar) linea = rasgarTrazo(linea);
    const poli = linea.map(([x, y]) => uvCerca(x, y));
    const opsDentro = [...p.ops, { poli, dentro: true, ...(rasgar && { rasgado: true }) }];
    if (!tienePapel(p.lienzo, opsDentro)) { avisar("Ese trazo no toca la pieza. Dibuja el corte encima de ella."); return; }
    if (p.cartulina && !cartulinasUsadas.has(p.cartulina)) { cartulinasUsadas.add(p.cartulina); usarCartulina(p.cartulina); }

    // Lo recortado es una pieza nueva que queda en la pantalla; el sobrante vuelve a la mesa
    const opsFuera = [...p.ops, { poli, dentro: false, ...(rasgar && { rasgado: true }) }];
    const nueva = crearPieza({
      fuente: p.fuente, cartulina: p.cartulina, lienzo: p.lienzo, ancho: p.ancho, alto: p.alto,
      ops: opsDentro, x: cerca.origen.pos.x, z: cerca.origen.pos.z, giro: cerca.origen.giro, espejo: p.espejo,
    });
    tapete.remove(nueva.malla);
    escenaCerca.add(nueva.malla);
    nueva.malla.renderOrder = 11;
    ponerCerca(nueva, cerca.cx, cerca.cy, cerca.escala, cerca.giro);

    p.ops = opsFuera;
    dibujarPieza(p);
    const sobrante = p;
    const origen = cerca.origen;
    cerca.pieza = nueva;
    cerca.herramienta = null;
    if (rasgar) sonido.rasgar(); else sonido.corteListo();
    pista(rasgar ? "Rasgado. Puedes seguir cortando, rasgar otra vez, voltearlo o pegarlo." : "Recortado. Toca el bisturí para seguir cortando o el pegastic para pegarlo en tu hoja.");
    // El sobrante baja a su lugar en la mesa (o desaparece si el corte se llevó todo)
    if (!tienePapel(sobrante.lienzo, opsFuera)) { quitar(sobrante); return; }
    const desde = { x: cerca.cx, y: cerca.cy, escala: cerca.escala };
    escenaCerca.remove(sobrante.malla);
    tapete.add(sobrante.malla);
    sobrante.malla.position.copy(origen.pos); sobrante.malla.rotation.set(0, origen.giro, 0); sobrante.malla.scale.setScalar(1);
    const hasta = enPantalla(sobrante);
    tapete.remove(sobrante.malla);
    escenaCerca.add(sobrante.malla);
    sobrante.malla.renderOrder = 9;
    mesa.animar(0.45, (t) => {
      const k = t * t;
      ponerCerca(sobrante, lerp(desde.x, hasta.x, k), lerp(desde.y, hasta.y, k) + 60 * Math.sin(t * Math.PI), lerp(desde.escala, hasta.escala, k), lerp(0, origen.giro, k));
    }).then(() => {
      escenaCerca.remove(sobrante.malla);
      tapete.add(sobrante.malla);
      sobrante.malla.position.copy(origen.pos);
      sobrante.malla.rotation.set(0, origen.giro, 0);
      sobrante.malla.scale.setScalar(1);
      alFrente(sobrante);
    });
  }

  // =====================================================================
  // Pegastic: la pieza debe estar sobre la hoja; el pegastic va, la frota y queda pegada
  // =====================================================================
  function enLaHoja(puntoTapete) {
    const hoja = mesa.hoja;
    if (!hoja.visible) return null;
    const enHoja = hoja.worldToLocal(tapete.localToWorld(puntoTapete.clone()));
    hoja.geometry.computeBoundingBox();
    const c = hoja.geometry.boundingBox;
    return enHoja.x >= c.min.x && enHoja.x <= c.max.x && enHoja.z >= c.min.z && enHoja.z <= c.max.z ? enHoja : null;
  }

  async function pegarPieza(pieza) {
    if (pieza.pegada) { avisar("Esa pieza ya está pegada."); return; }
    if (!mesa.formato()) { avisar("Primero elige el formato de tu hoja."); return; }
    const enHoja = enLaHoja(pieza.malla.position);
    if (!enHoja) { avisar("Pon la pieza sobre tu hoja antes de pegarla."); return; }
    pieza.pegada = true;
    // El pegastic va a la pieza y la frota en zigzag
    const antes = pegasticEnMano;
    pegasticEnMano = true;
    const c = pieza.malla.position.clone();
    const r = Math.min(pieza.ancho, pieza.alto) * 0.3;
    sonido.pegar(0.75);
    await mesa.animar(0.75, (t) => {
      puntoMano.set(c.x + Math.sin(t * Math.PI * 6) * r, 0, c.z + (t - 0.5) * r * 1.4);
      alturaMano = -0.002 * Math.sin(t * Math.PI);
    });
    alturaMano = 0;
    pegasticEnMano = antes;
    pieza.malla.material.roughness = 0.45;            // el pegamento le da un poco de brillo
    pieza.malla.material.color.setScalar(0.96);
    const hoja = mesa.hoja;
    pegar({
      fuente: pieza.fuente, ops: pieza.ops, ancho: pieza.ancho, alto: pieza.alto,
      x: enHoja.x * hoja.scale.x, z: enHoja.z * hoja.scale.z,
      giro: pieza.malla.rotation.y - anguloY(hoja), orden: pieza.malla.renderOrder, espejo: !!pieza.espejo,
    });
  }

  // Desde la pantalla: la pieza baja a la hoja (donde estaba, si ya estaba sobre ella; si no, al centro)
  async function pegarDesdeCerca() {
    if (!mesa.formato()) { avisar("Primero elige el formato de tu hoja."); return; }
    const p = cerca.pieza;
    const hoja = mesa.hoja;
    const destino = new THREE.Vector3(cerca.origen.pos.x, 0, cerca.origen.pos.z);
    if (!enLaHoja(destino)) destino.set(hoja.position.x, 0, hoja.position.z);
    await soltarCerca(destino);
    await pegarPieza(p);
  }

  // =====================================================================
  // Toques
  // =====================================================================
  lienzo.style.touchAction = "none";       // en el celular, arrastrar no mueve la página
  const planoMesa = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const trazo = crearTrazo(lienzo);
  const capturar = (e) => { try { lienzo.setPointerCapture(e.pointerId); } catch { /* sin captura */ } };

  function puntoEnMesa(evento) {
    const rayo = mesa.rayo(evento);
    planoMesa.constant = -tapete.getWorldPosition(new THREE.Vector3()).y;
    const p = new THREE.Vector3();
    if (!rayo.ray.intersectPlane(planoMesa, p)) return null;
    return tapete.worldToLocal(p);
  }
  function piezaBajo(evento) {
    const golpes = mesa.rayo(evento).intersectObjects(piezas.filter((p) => p.malla.parent === tapete).map((p) => p.malla), false);
    let mejor = null;
    for (const g of golpes) {
      const p = g.object.userData.pieza;
      if (!opaco(p, g.uv.x, g.uv.y)) continue;
      if (!mejor || p.malla.renderOrder > mejor.malla.renderOrder) mejor = p;
    }
    return mejor;
  }
  function herramientaBajo(evento) {
    const objs = [bisturi, pegastic, marcador].filter((o) => o && o.visible && !(o === pegastic && pegasticEnMano) && !(o === marcador && marcadorEnMano));
    const g = mesa.rayo(evento).intersectObjects(objs, true)[0];
    if (!g) return null;
    let o = g.object;
    while (o && o !== bisturi && o !== pegastic && o !== marcador) o = o.parent;
    return o === bisturi ? "bisturi" : o === pegastic ? "pegastic" : o === marcador ? "marcador" : null;
  }
  const posPantalla = (e) => {
    const r = lienzo.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  let toque = null;         // lo que empezó con el dedo
  const dedos = new Map();
  let pellizco = null;

  lienzo.addEventListener("pointerdown", (e) => {
    if (!activa || mesa.eligiendoFormato()) return;
    dedos.set(e.pointerId, [e.clientX, e.clientY]);
    const [x, y] = posPantalla(e);
    dedo.x = x; dedo.y = y;

    // ----- Con una pieza de cerca -----
    if (cerca) {
      if (cerca.animando) return;
      const sobreHerramienta = (bisturiCerca && dentroDe(cajaPantalla(bisturiCerca), x, y)) || (pegasticCerca && dentroDe(cajaPantalla(pegasticCerca), x, y));
      if (cerca.herramienta === "bisturi" || (cerca.herramienta === "rasgar" && !sobreHerramienta)) {
        const rasgar = cerca.herramienta === "rasgar";
        const imanEstado = {};
        const [xi, yi] = rasgar ? [x, y] : puntoConIman(x, y, imanEstado, e.timeStamp);
        toque = { tipo: "corte", puntos: [[xi, yi]], imanEstado, id: e.pointerId, rasgar, sonido: sonido.arrastre(rasgar ? "rasgar" : "bisturi"), ultimo: [x, y, e.timeStamp] };
        dedo.x = xi; dedo.y = yi;
        capturar(e);
        const r = lienzo.getBoundingClientRect();
        trazo.empezar(xi + r.left, yi + r.top);
        return;
      }
      if (bisturiCerca && dentroDe(cajaPantalla(bisturiCerca), x, y)) {
        cerca.herramienta = "bisturi";
        pista("Dibuja sobre la pieza la forma que quieres recortar.");
        return;
      }
      if (pegasticCerca && dentroDe(cajaPantalla(pegasticCerca), x, y)) { pegarDesdeCerca(); return; }
      const [u, v] = uvCerca(x, y);
      if (opaco(cerca.pieza, u, v)) { toque = { tipo: "piezaCerca", x0: x, y0: y }; capturar(e); return; }
      soltarCerca();                                                 // tocar fuera: vuelve a su lugar
      return;
    }

    // ----- En la mesa -----
    if (dedos.size === 2) {                                           // pellizco: acercar o alejar la vista
      toque = null;
      const [a, b] = [...dedos.values()];
      pellizco = { dist: Math.hypot(a[0] - b[0], a[1] - b[1]), medio: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      return;
    }
    const p = puntoEnMesa(e);
    if (p && (pegasticEnMano || marcadorEnMano)) puntoMano.set(p.x, 0, p.z);
    // El bisturí y el pegastic: arrastrarlos los cambia de lugar; tocarlos (sin arrastrar) los usa
    const h = herramientaBajo(e);
    if (h && p) {
      const obj = h === "bisturi" ? bisturi : h === "pegastic" ? pegastic : marcador;
      toque = { tipo: "herramienta", h, obj, desde: p, inicio: reposo.get(obj).pos.clone(), x0: x, y0: y, movida: false };
      capturar(e);
      return;
    }
    if (marcadorEnMano && !h) {
      const enHoja = p && puntoEnHoja(p);
      if (enHoja) {
        // empieza un trazo: la tinta va encima de las piezas que ya están en la hoja
        const capa = capaTinta();
        capa.malla.position.y = ALTO_BASE + (orden + 1) * PASO_ALTURA;
        toque = { tipo: "marcador", trazo: { puntos: [enHoja], grosor: GROSOR_MARCADOR }, id: e.pointerId, sonido: sonido.arrastre("marcador"), ultimo: [x, y, e.timeStamp] };
        capa.dibujar([...trazos, toque.trazo]);
        capturar(e);
      } else { marcadorEnMano = false; pistaMesa(); }               // tocar fuera de la hoja: lo suelta
      return;
    }
    const pieza = piezaBajo(e);
    if (pegasticEnMano) {
      if (pieza) pegarPieza(pieza);
      else { pegasticEnMano = false; pistaMesa(); }                   // tocar la mesa: suelta el pegastic
      return;
    }
    if (pieza && !pieza.pegada && p) {
      toque = { tipo: "piezaMesa", pieza, desde: p, inicio: pieza.malla.position.clone(), x0: x, y0: y, movida: false };
      capturar(e);
      return;
    }
    if (pieza?.pegada) { avisar("Esa pieza ya está pegada: no se puede mover."); return; }
    if (mesa.acercado()) { toque = { tipo: "paneo", ultimo: [e.clientX, e.clientY] }; capturar(e); }
  });

  lienzo.addEventListener("pointermove", (e) => {
    if (dedos.has(e.pointerId)) dedos.set(e.pointerId, [e.clientX, e.clientY]);
    const [x, y] = posPantalla(e);
    dedo.x = x; dedo.y = y;
    if (pellizco && dedos.size === 2) {
      const [a, b] = [...dedos.values()];
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const medio = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      mesa.desplazarVista(medio[0] - pellizco.medio[0], medio[1] - pellizco.medio[1]);
      if (pellizco.dist > 0) mesa.escalarEn(dist / pellizco.dist, medio[0], medio[1]);
      pellizco = { dist, medio };
      return;
    }
    if (!cerca) {
      const p = puntoEnMesa(e);
      if (p && (pegasticEnMano || marcadorEnMano)) puntoMano.set(p.x, 0, p.z);
      if (toque?.tipo === "marcador" && e.pointerId === toque.id && p) {
        const q = puntoEnHoja(p);
        sonarArrastre(toque, x, y, e.timeStamp);
        const ult = toque.trazo.puntos.at(-1);
        if (q && Math.hypot(q[0] - ult[0], q[1] - ult[1]) > 0.0008 && toque.trazo.puntos.length < 1500) {
          toque.trazo.puntos.push(q);
          capaTinta().dibujar([...trazos, toque.trazo]);
        }
        return;
      }
    }
    if (!toque) {
      if (!cerca && !pegasticEnMano && !marcadorEnMano && activa && !mesa.eligiendoFormato()) {
        const sobre = herramientaBajo(e) || piezaBajo(e);
        lienzo.style.cursor = sobre ? (sobre.pegada ? "not-allowed" : "pointer") : "";
      }
      return;
    }
    if (toque.tipo === "corte") {
      if (e.pointerId !== toque.id) return;            // solo cuenta el dedo (o mouse) que empezó el corte
      const [xi, yi] = toque.rasgar ? [x, y] : puntoConIman(x, y, toque.imanEstado, e.timeStamp);
      sonarArrastre(toque, x, y, e.timeStamp);
      toque.puntos.push([xi, yi]);
      dedo.x = xi; dedo.y = yi;                    // la punta de la cuchilla sigue al borde
      const r = lienzo.getBoundingClientRect();
      trazo.seguir(xi + r.left, yi + r.top);
      return;
    }
    if (toque.tipo === "paneo") {
      mesa.desplazarVista(e.clientX - toque.ultimo[0], e.clientY - toque.ultimo[1]);
      toque.ultimo = [e.clientX, e.clientY];
      return;
    }
    if (toque.tipo === "piezaCerca" && Math.hypot(x - toque.x0, y - toque.y0) > UMBRAL_ARRASTRE) {
      // Arrastrar la pieza grande: baja a la mesa bajo el dedo y se sigue arrastrando ahí
      const p = puntoEnMesa(e);
      const pieza = cerca.pieza;
      soltarCerca(p ? new THREE.Vector3(p.x, 0, p.z) : null, { animada: false });
      toque = p ? { tipo: "piezaMesa", pieza, desde: p, inicio: pieza.malla.position.clone(), x0: x, y0: y, movida: true } : null;
      return;
    }
    if (toque.tipo === "herramienta") {
      if (!toque.movida && Math.hypot(x - toque.x0, y - toque.y0) > UMBRAL_ARRASTRE) toque.movida = true;
      if (!toque.movida) return;
      const p = puntoEnMesa(e);
      if (!p) return;
      const r = reposo.get(toque.obj).pos;
      r.x = toque.inicio.x + (p.x - toque.desde.x);
      r.z = toque.inicio.z + (p.z - toque.desde.z);
      lienzo.style.cursor = "grabbing";
      return;
    }
    if (toque.tipo === "piezaMesa") {
      if (!toque.movida && Math.hypot(x - toque.x0, y - toque.y0) > UMBRAL_ARRASTRE) { toque.movida = true; alFrente(toque.pieza); }
      if (!toque.movida) return;
      const p = puntoEnMesa(e);
      if (!p) return;
      toque.pieza.malla.position.x = toque.inicio.x + (p.x - toque.desde.x);
      toque.pieza.malla.position.z = toque.inicio.z + (p.z - toque.desde.z);
    }
  });

  const terminar = (e) => {
    dedos.delete(e.pointerId);
    if (dedos.size < 2) pellizco = null;
    const t = toque;
    if (t?.tipo === "corte" && e.pointerId !== t.id) return;   // otro dedo no termina el corte
    toque = null;
    if (!t) return;
    if (t.tipo === "corte") { t.sonido?.parar(); trazo.borrar(); cortarCerca(t.puntos, t.rasgar); return; }
    if (t.tipo === "marcador") {
      t.sonido?.parar();
      if (t.trazo.puntos.length) { trazos.push(t.trazo); dibujar(t.trazo); }
      return;
    }
    if (t.tipo === "piezaMesa" && !t.movida) acercarPieza(t.pieza);     // tocar (sin arrastrar): sube a la pantalla
    if (t.tipo === "herramienta" && !t.movida) {
      if (t.h === "pegastic") { pegasticEnMano = true; marcadorEnMano = false; sonido.clic(); pistaMesa(); }
      else if (t.h === "marcador") { marcadorEnMano = true; pegasticEnMano = false; sonido.clic(); pistaMesa(); }
      else avisar("Toca una foto o una cartulina para acercarla y cortarla.");
    }
    if (t.tipo === "herramienta" && t.movida) lienzo.style.cursor = "";
  };
  lienzo.addEventListener("pointerup", terminar);
  lienzo.addEventListener("pointercancel", terminar);

  lienzo.addEventListener("wheel", (e) => {
    if (!activa || cerca) return;
    e.preventDefault();
    mesa.escalarEn(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  }, { passive: false });

  // =====================================================================
  // Cada cuadro: herramientas de la mesa hacia su lugar; herramientas flotando
  // =====================================================================
  let vivo = true;
  (function cuadro(ms) {
    if (!vivo) return;
    for (const obj of [bisturi, pegastic, marcador]) {
      if (!obj) continue;
      const d = destinoMesa(obj);
      // en la mano, el marcador sigue al dedo sin retraso (la punta queda justo donde se dibuja)
      if (obj === marcador && marcadorEnMano && obj.position.distanceTo(d.pos) < 0.05) {
        obj.position.copy(d.pos);
        obj.quaternion.slerp(d.quat, 0.5);
        continue;
      }
      obj.position.lerp(d.pos, 0.28);
      obj.quaternion.slerp(d.quat, 0.22);
    }
    if (cerca) ubicarHerramientasCerca((ms || 0) / 1000);
    if (cerca?.herramienta === "bisturi" || pegasticEnMano || marcadorEnMano) lienzo.style.cursor = "none";
    else if (cerca?.herramienta === "rasgar") lienzo.style.cursor = "crosshair";
    ubicarAcciones();
    lienzo.parentElement.classList.toggle("acercado", mesa.acercado() && !cerca);
    requestAnimationFrame(cuadro);
  })();

  // =====================================================================
  // Vista de trabajo: la hoja en el centro de la pantalla y todo lo demás acomodado a su alrededor,
  // para que quepa en la pantalla y se vea grande (celular: fotos arriba, cartulinas y herramientas abajo;
  // computador: fotos a los lados).
  // =====================================================================
  function cuadricula(items, x0, x1, z0, z1) {
    const n = items.length;
    if (!n) return [];
    const ancho = Math.max(0.01, x1 - x0), alto = Math.max(0.01, z1 - z0);
    const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * ancho / alto))));
    const filas = Math.ceil(n / cols);
    return items.map((p, i) => {
      const c = i % cols, f = Math.floor(i / cols);
      const azar = Math.sin(i * 12.9898) * 43758.5453 % 1;        // desorden pequeño pero siempre igual
      return {
        pieza: p,
        x: x0 + ancho * (c + 0.5) / cols + azar * 0.008,
        z: z0 + alto * (f + 0.5) / filas - azar * 0.006,
        giro: azar * 0.18,
      };
    });
  }

  function acomodar() {
    const { hw, hh } = mesa.marcoTrabajo();
    const hoja = mesa.hoja;
    hoja.geometry.computeBoundingBox();
    const cb = hoja.geometry.boundingBox;
    const sw = ((cb.max.x - cb.min.x) / 2) * hoja.scale.x, sh = ((cb.max.z - cb.min.z) / 2) * hoja.scale.z;
    const c = hoja.position;
    const m = 0.025;
    const sueltas = piezas.filter((p) => !p.pegada && p.malla.parent === tapete);
    const fotosS = sueltas.filter((p) => p.fuente.tipo === "foto");
    const cartulinasS = sueltas.filter((p) => p.fuente.tipo === "cartulina");
    let destinos = [];
    let puestoBisturi, puestoPegastic;

    if (hh > hw) {
      // Celular: fotos arriba de la hoja; abajo, herramientas a la izquierda y cartulinas a la derecha
      destinos = cuadricula(fotosS, c.x - hw + 0.09, c.x + hw - 0.09, c.z - hh + 0.16, c.z - sh - 0.08);
      // fila de abajo justo debajo de la hoja (sin bajar hasta la ayuda del fondo)
      const zFila = c.z + sh + 0.15;
      cartulinasS.forEach((p, i) => destinos.push({ pieza: p, x: c.x + hw - 0.15 + i * 0.01, z: zFila - 0.01 + i * 0.01, giro: -0.25 + i * 0.22 }));
      puestoBisturi = new THREE.Vector3(c.x - hw + 0.2, 0, zFila - 0.02);
      puestoPegastic = new THREE.Vector3(c.x - hw + 0.09, 0, zFila + 0.03);
    } else {
      // Computador: fotos a los lados de la hoja; abajo, herramientas a la izquierda y cartulinas a la derecha
      const mitad = Math.ceil(fotosS.length / 2);
      destinos = [
        ...cuadricula(fotosS.slice(0, mitad), c.x - hw + 0.09, c.x - sw - 0.07, c.z - hh + 0.09, c.z + hh * 0.08),
        // a la derecha empiezan más abajo: arriba está el cronómetro
        ...cuadricula(fotosS.slice(mitad), c.x + sw + 0.07, c.x + hw - 0.09, c.z - hh + 0.2, c.z + hh * 0.15),
      ];
      cartulinasS.forEach((p, i) => destinos.push({ pieza: p, x: c.x + hw - 0.16 + i * 0.01, z: c.z + hh - 0.16 + i * 0.01, giro: -0.25 + i * 0.22 }));
      // herramientas a la izquierda, debajo de las fotos (sin tapar la ayuda de abajo)
      // fila de herramientas debajo del tapete, a la izquierda (sin tocar el borde de la pantalla
      // ni encimarse): pegastic, bisturí y marcador
      const xBase = Math.max(c.x - hw + 0.1, c.x - sw - 0.12);
      puestoPegastic = new THREE.Vector3(xBase, 0, c.z + hh * 0.62);
      puestoBisturi = new THREE.Vector3(xBase + 0.1, 0, c.z + hh * 0.7);
    }

    // Las piezas vuelan a su nuevo lugar
    const desde = destinos.map((d) => ({ x: d.pieza.malla.position.x, z: d.pieza.malla.position.z, giro: d.pieza.malla.rotation.y }));
    mesa.animar(0.9, (t) => {
      const k = 0.5 - Math.cos(Math.PI * t) / 2;
      destinos.forEach((d, i) => {
        d.pieza.malla.position.x = lerp(desde[i].x, d.x, k);
        d.pieza.malla.position.z = lerp(desde[i].z, d.z, k);
        d.pieza.malla.rotation.y = lerp(desde[i].giro, d.giro, k);
      });
    });
    // Las herramientas también: cambia su lugar de reposo y el cuadro las lleva allí
    if (bisturi) reposo.get(bisturi).pos.set(puestoBisturi.x, reposo.get(bisturi).pos.y, puestoBisturi.z);
    if (pegastic) reposo.get(pegastic).pos.set(puestoPegastic.x, reposo.get(pegastic).pos.y, puestoPegastic.z);
    // el marcador, al lado del pegastic
    reposo.get(marcador).pos.set(puestoPegastic.x + (hh > hw ? 0.21 : 0.2), 0.0095, puestoPegastic.z + (hh > hw ? 0.0 : 0.04));
  }

  function pistaMesa() {
    pista(marcadorEnMano
      ? "Dibuja sobre tu hoja con el marcador. Toca fuera de la hoja para soltarlo."
      : pegasticEnMano
      ? "Toca una pieza que esté sobre tu hoja para pegarla. Toca la mesa para soltar el pegastic."
      : "Toca una foto o cartulina para acercarla. Toca el pegastic para pegar o el marcador para dibujar.");
  }
  pistaMesa();
  // Al empezar a trabajar: la cámara se centra en la hoja y todo se acomoda alrededor
  mesa.entrarTrabajo();
  acomodar();

  return {
    detener() {
      activa = false;
      toque = null;
      trazo.borrar();
      pegasticEnMano = false;
      marcadorEnMano = false;
      if (cerca) soltarCerca(null, { animada: false });
      acciones.hidden = true;
      if (mesa.acercado()) mesa.alejar();
      lienzo.style.cursor = "";
    },
    alejar() { mesa.alejar(); },
    // Para la presentación: solo se ve lo pegado (lo suelto no forma parte del collage)
    soloPegadas() {
      for (const p of piezas) if (!p.pegada) p.malla.visible = false;
      // y sin herramientas: al calificar solo se ve el collage
      for (const h of [bisturi, pegastic, bisturiCerca, pegasticCerca, marcador]) if (h) h.visible = false;
    },
  };
}

const lerp = (a, b, t) => a + (b - a) * t;

// Ángulo de giro sobre la mesa (alrededor del eje vertical) de un objeto, respecto a su padre
function anguloY(obj) {
  const eje = new THREE.Vector3(1, 0, 0).applyQuaternion(obj.quaternion);
  return Math.atan2(-eje.z, eje.x);
}

// Imagen de una cartulina: su textura del modelo (color con grano), con la proporción de la cartulina
function lienzoCartulina(material, proporcion) {
  const L = 768;
  const c = document.createElement("canvas");
  c.width = L;
  c.height = Math.round(L / proporcion);
  const g = c.getContext("2d");
  const img = material.map?.image;
  if (img) g.drawImage(img, 0, 0, c.width, c.height);
  else { g.fillStyle = `#${material.color.getHexString()}`; g.fillRect(0, 0, c.width, c.height); }
  return c;
}

// Línea punteada que sigue al dedo o al mouse mientras se corta
function crearTrazo(lienzo3D) {
  const c = document.createElement("canvas");
  c.className = "trazo-bisturi";
  lienzo3D.after(c);
  const g = c.getContext("2d");
  let puntos = [];
  const ajustar = () => {
    const r = lienzo3D.getBoundingClientRect();
    c.width = r.width * devicePixelRatio;
    c.height = r.height * devicePixelRatio;
  };
  function dibujar() {
    const r = lienzo3D.getBoundingClientRect();
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, -r.left * devicePixelRatio, -r.top * devicePixelRatio);
    g.clearRect(r.left, r.top, r.width, r.height);
    if (puntos.length < 2) return;
    g.beginPath();
    // curva suave por los puntos medios (sin los dientes del pulso)
    g.moveTo(puntos[0][0], puntos[0][1]);
    for (let i = 1; i < puntos.length - 1; i++) {
      g.quadraticCurveTo(puntos[i][0], puntos[i][1], (puntos[i][0] + puntos[i + 1][0]) / 2, (puntos[i][1] + puntos[i + 1][1]) / 2);
    }
    g.lineTo(puntos.at(-1)[0], puntos.at(-1)[1]);
    g.lineCap = g.lineJoin = "round";
    g.lineWidth = 2;
    g.setLineDash([6, 5]);
    g.strokeStyle = "#1c1c1e";
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.lineDashOffset = 5.5;
    g.stroke();
    g.lineDashOffset = 0;
  }
  return {
    empezar(x, y) { ajustar(); puntos = [[x, y]]; dibujar(); },
    seguir(x, y) { puntos.push([x, y]); dibujar(); },
    borrar() { puntos = []; const r = lienzo3D.getBoundingClientRect(); g.clearRect(r.left, r.top, r.width, r.height); },
  };
}

// El trazo del bisturí (en píxeles de pantalla) se vuelve una línea limpia:
// 1) puntos cada 3 px, 2) promedio suave (quita el temblor de la mano), 3) se quitan puntos sobrantes.
function suavizarTrazo(puntos) {
  const PASO = 3;
  const parejos = [puntos[0]];
  let resto = 0;
  for (let i = 1; i < puntos.length; i++) {
    const [ax, ay] = puntos[i - 1], [bx, by] = puntos[i];
    const largo = Math.hypot(bx - ax, by - ay);
    let t = PASO - resto;
    while (t <= largo) { parejos.push([ax + (bx - ax) * (t / largo), ay + (by - ay) * (t / largo)]); t += PASO; }
    resto = largo - (t - PASO);
  }
  if (parejos.length < 8) return puntos;
  // ¿el trazo se cierra solo? entonces se suaviza como un anillo
  const cerrado = Math.hypot(parejos[0][0] - parejos.at(-1)[0], parejos[0][1] - parejos.at(-1)[1]) < 24;
  const n = parejos.length, R = 5;                  // ventana de ±5 puntos (≈ ±15 px)
  let suave = parejos.map((_, i) => {
    let sx = 0, sy = 0, peso = 0;
    for (let k = -R; k <= R; k++) {
      let j = i + k;
      if (cerrado) j = (j + n) % n;
      else if (j < 0 || j >= n) continue;
      const w = R + 1 - Math.abs(k);
      sx += parejos[j][0] * w; sy += parejos[j][1] * w; peso += w;
    }
    return [sx / peso, sy / peso];
  });
  return simplificar(suave, 0.5);
}

// Ramer-Douglas-Peucker: quita puntos que casi no cambian la forma
function simplificar(pts, tolerancia) {
  if (pts.length < 3) return pts;
  const guardar = new Uint8Array(pts.length);
  guardar[0] = guardar[pts.length - 1] = 1;
  const pila = [[0, pts.length - 1]];
  while (pila.length) {
    const [a, b] = pila.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const largo = Math.hypot(bx - ax, by - ay) || 1;
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / largo;
      if (d > max) { max = d; idx = i; }
    }
    if (max > tolerancia) { guardar[idx] = 1; pila.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => guardar[i]);
}

// ---------- Marcador negro grueso (modelo simple: cuerpo, tapa, etiqueta y punta de fieltro) ----------
const GROSOR_MARCADOR = 0.008;       // 8 mm de trazo (marcador grueso)
const QUAT_MARCADOR_MESA = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.55, -Math.PI / 2, "YXZ"));
// en la mano: inclinado como un lápiz que se sostiene con la mano derecha (el cuerpo hacia abajo a la derecha)
const QUAT_MARCADOR_MANO = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.62, 0.55, 0.56).normalize());
function crearMarcador() {
  // la punta está en el origen y el marcador crece hacia +Y (así "en la mano" la punta toca la hoja)
  const g = new THREE.Group();
  const negro = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.38, metalness: 0.05 });
  const fieltro = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.95 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xc4c8cf, roughness: 0.25, metalness: 1 });
  const tapaMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.3 });
  const etiqueta = document.createElement("canvas");
  etiqueta.width = 512; etiqueta.height = 160;
  const e = etiqueta.getContext("2d");
  e.fillStyle = "#f4f4f0"; e.fillRect(0, 0, 512, 160);
  e.fillStyle = "#111"; e.font = '800 64px "Inter", Arial, sans-serif'; e.textBaseline = "middle";
  e.fillText("MARCADOR", 26, 62);
  e.font = '600 30px "Inter", Arial, sans-serif'; e.fillText("PERMANENTE · NEGRO", 28, 118);
  const texEtiqueta = new THREE.CanvasTexture(etiqueta);
  texEtiqueta.colorSpace = THREE.SRGBColorSpace;
  texEtiqueta.anisotropy = 4;
  const pieza = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; g.add(m); return m; };
  pieza(new THREE.CylinderGeometry(0.0016, 0.0044, 0.009, 20), fieltro, 0.0045);            // punta de fieltro (cincel)
  pieza(new THREE.CylinderGeometry(0.0058, 0.0072, 0.01, 24), negro, 0.014);                // cuello
  pieza(new THREE.CylinderGeometry(0.0096, 0.0096, 0.004, 28), metal, 0.021);               // aro metálico
  pieza(new THREE.CylinderGeometry(0.0095, 0.0095, 0.096, 28), negro, 0.071);               // cuerpo
  pieza(new THREE.CylinderGeometry(0.00958, 0.00958, 0.06, 32, 1, true), new THREE.MeshStandardMaterial({ map: texEtiqueta, roughness: 0.55 }), 0.07);
  pieza(new THREE.CylinderGeometry(0.0103, 0.0103, 0.034, 28), tapaMat, 0.135);             // tapa puesta atrás
  pieza(new THREE.BoxGeometry(0.0032, 0.026, 0.006), metal, 0.132).position.x = 0.0108;     // clip
  return g;
}

// Rasgar: la línea se vuelve irregular, con dientes pequeños y ondas, como papel roto con la mano
function rasgarTrazo(pts) {
  if (pts.length < 4) return pts;
  // puntos cada 2,5 px
  const salida = [];
  let semilla = Math.floor(Math.random() * 1e6);
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
  let onda = 0, ondaObjetivo = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L, ny = dx / L;
    if (i % 3 === 0) ondaObjetivo = (azar() - 0.5) * 13;         // ondulación amplia
    onda += (ondaObjetivo - onda) * 0.45;
    const diente = (azar() - 0.5) * 5.5;                          // fibras sueltas
    salida.push([pts[i][0] + nx * (onda + diente), pts[i][1] + ny * (onda + diente)]);
  }
  return salida;
}
