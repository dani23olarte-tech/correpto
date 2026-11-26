// Revelación del ganador (sección 4.9): la persiana baja y tapa la pared blanca de la exposición;
// todos hacen clic para subirla y aparecen los collages colgados como en una galería.
// La persiana ocupa toda la pantalla: la cámara encuadra justo el hueco de la persiana.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { corregirMetales } from "/materiales.js";

const ENROLLADA = 0.004;         // escala vertical de la persiana cuando está metida en la caja
const HUECO = { x: 1.62, arriba: 1.95, abajo: -0.06 };   // abajo: deja ver la barra y las manijas   // hueco de la persiana en el .glb (metros)
const MARGEN_ARRIBA = 0.15;      // fracción de la pantalla reservada para el título
const MARGEN_ABAJO = 0.15;       // ... y para los botones

export async function crearPersiana(contenedor, { alClic }) {
  const canvas = document.createElement("canvas");
  canvas.className = "lienzo-persiana";
  contenedor.prepend(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // ---------- Luz de galería: ambiente tenue + focos cálidos sobre cada obra ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2a2a2c);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.25;
  scene.add(new THREE.HemisphereLight(0xfffaf2, 0x6b6660, 0.3));
  // Luz cenital ancha: le da el brillo de metal a la persiana y una caída suave hacia abajo en la pared
  const cenital = new THREE.SpotLight(0xfff4e6, 1.6, 0, 0.9, 1, 0);
  cenital.position.set(0, 3.6, 2.2);
  cenital.target.position.set(0, 0.6, 0);
  scene.add(cenital, cenital.target);

  const gltf = await new GLTFLoader().loadAsync("/assets/persiana.glb");
  scene.add(gltf.scene);
  corregirMetales(gltf.scene);
  gltf.scene.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = true; } });
  const cortina = gltf.scene.getObjectByName("Persiana_Cortina");
  const pared = gltf.scene.getObjectByName("Pared_Exposicion");
  pared.castShadow = false;
  // la persiana no proyecta ni recibe sombras (sus láminas se sombrean a sí mismas con manchas raras)
  cortina.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  // Pared de yeso: blanco cálido con un grano muy fino (no plano de computador)
  const yeso = texturaRuido(512, 0.5, 0.08);
  yeso.wrapS = yeso.wrapT = THREE.RepeatWrapping;
  yeso.repeat.set(6, 8);
  pared.material = new THREE.MeshStandardMaterial({ color: 0xe8e5de, roughness: 0.95, bumpMap: yeso, bumpScale: 0.6 });
  const zPared = pared.getWorldPosition(new THREE.Vector3()).z + 0.002;

  // ---------- Cámara: el hueco de la persiana llena la pantalla ----------
  const camBlender = gltf.cameras[0];
  const camera = new THREE.PerspectiveCamera(camBlender.fov, 1, 0.05, 50);
  const centroY = (HUECO.arriba + HUECO.abajo) / 2;
  let vista = { ancho: 2 * HUECO.x, alto: HUECO.arriba - HUECO.abajo };   // lo que se ve, en metros
  let vistaCuarto = null;          // acercamiento al collage del 4.º puesto
  function ajustar() {
    const W = contenedor.clientWidth, H = contenedor.clientHeight;
    if (!W || !H) return;           // pantalla todavía oculta
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    // "cover": lo que se ve nunca sale del hueco (ni la caja ni las guías entran en pantalla)
    const altoHueco = HUECO.arriba - HUECO.abajo;
    const alto = Math.min(altoHueco, (2 * HUECO.x) / camera.aspect) * 0.995;
    vista = { ancho: alto * camera.aspect, alto };
    disponer();
  }
  function posicionCamara() {
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    return new THREE.Vector3(0, centroY, zPared + vista.alto / 2 / tan);
  }

  // ---------- Animaciones ----------
  const animaciones = new Set();
  const animar = (duracion, paso) => new Promise((fin) => animaciones.add({ inicio: null, duracion: duracion * 1000, paso, fin }));
  let subida = 1;                  // 0 = cerrada, 1 = abierta (enrollada en la caja)
  let subidaObjetivo = 1;
  let temblor = 0;
  const posCam = new THREE.Vector3();
  let camaraLista = false;

  renderer.setAnimationLoop((ahora) => {
    if (!contenedor.clientWidth) return;
    for (const a of animaciones) {
      a.inicio ??= ahora;
      const t = Math.min(1, (ahora - a.inicio) / a.duracion);
      a.paso(t);
      if (t === 1) { animaciones.delete(a); a.fin(); }
    }
    // la persiana sigue suave al progreso que manda el servidor
    subida += (subidaObjetivo - subida) * 0.12;
    temblor *= 0.85;
    cortina.scale.y = Math.max(ENROLLADA, 1 - subida) + Math.sin(ahora / 25) * temblor;
    cortina.visible = subida < 0.998;
    // cámara: normal o acercada al 4.º puesto
    const destino = vistaCuarto || { pos: posicionCamara(), mira: new THREE.Vector3(0, centroY, zPared) };
    if (!camaraLista) { posCam.copy(destino.pos); camaraLista = true; }
    posCam.lerp(destino.pos, 0.08);
    camera.position.copy(posCam);
    camera.lookAt(destino.mira.x, posCam.y, destino.mira.z);
    renderer.render(scene, camera);
  });

  // ---------- Obras colgadas ----------
  const obras = [];                // { grupo, papel, puesto, prop, placa, foco, w, h }
  const matClip = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, metalness: 0.6, roughness: 0.35 });
  const matAlambre = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 1, roughness: 0.25 });

  function colgar(imagen, puesto, { nombre, puntos }) {
    if (puesto < 1 || puesto > 4) return;
    const prop = imagen.width / imagen.height;
    const grupo = new THREE.Group();
    // Papel: con grano y un leve abombado abajo, como una hoja colgada de dos pinzas
    const tex = new THREE.CanvasTexture(conGrano(imagen));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const geo = new THREE.PlaneGeometry(prop, 1, 1, 24);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const v = 0.5 - pos.getY(i);                     // 0 arriba, 1 abajo
      pos.setZ(i, 0.012 * v * v);
    }
    geo.computeVertexNormals();
    const papel = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.DoubleSide }));
    papel.castShadow = true;
    papel.position.z = 0.014;          // separado de la pared: deja una sombra suave
    grupo.add(papel);
    // Dos pinzas negras (binder clips) arriba
    for (const lado of [-1, 1]) {
      const pinza = new THREE.Group();
      const cuerpo = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.022, 0.012), matClip);
      const asa = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0016, 6, 16, Math.PI), matAlambre);
      asa.position.set(0, 0.011, 0.008);
      asa.rotation.x = -0.5;
      pinza.add(cuerpo, asa);
      pinza.traverse((o) => { o.castShadow = true; });
      pinza.userData.lado = lado;
      grupo.add(pinza);
    }
    // Cartela de museo: puesto, nombre y puntos
    const placa = new THREE.Mesh(new THREE.BoxGeometry(1, 0.42, 0.006), [
      ...Array(4).fill(new THREE.MeshStandardMaterial({ color: 0xfbfaf7, roughness: 0.8 })),
      new THREE.MeshStandardMaterial({ map: cartela(puesto, nombre, puntos), roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0xfbfaf7 }),
    ]);
    placa.castShadow = true;
    grupo.add(placa);
    // Foco propio, cálido, desde arriba y adelante
    const foco = new THREE.SpotLight(0xfff2e0, 2, 0, 0.5, 0.55, 0);
    foco.castShadow = true;
    foco.shadow.mapSize.set(1024, 1024);
    foco.shadow.bias = -0.0004;
    foco.shadow.normalBias = 0.01;
    foco.shadow.radius = 6;
    scene.add(foco, foco.target);
    scene.add(grupo);
    obras.push({ grupo, papel, puesto, prop, placa, foco, w: 0, h: 0 });
    disponer();
  }

  // Reparte las obras en la parte visible: 1.º el más grande; 2.º y 3.º medianos; 4.º mucho más pequeño.
  // Pantalla ancha: el 1.º a la izquierda. Pantalla alta (celular): el 1.º arriba.
  function disponer() {
    const W = vista.ancho, H = vista.alto;
    const arriba = centroY + H / 2 - H * MARGEN_ARRIBA;
    const abajo = centroY - H / 2 + H * MARGEN_ABAJO;
    const izq = -W / 2 + W * 0.05, der = W / 2 - W * 0.05;
    const altoUtil = arriba - abajo, anchoUtil = der - izq;
    const celdas = {};
    if (W / H >= 1.1) {
      const corte = izq + anchoUtil * 0.56;
      const medio = abajo + altoUtil * 0.42;
      celdas[1] = { x0: izq, x1: corte, y0: abajo, y1: arriba, max: 1 };
      celdas[2] = { x0: corte, x1: corte + (der - corte) / 2, y0: medio, y1: arriba, max: 1 };
      celdas[3] = { x0: corte + (der - corte) / 2, x1: der, y0: medio, y1: arriba, max: 1 };
      celdas[4] = { x0: corte, x1: der, y0: abajo, y1: medio, max: 0.5 };
    } else {
      const y1 = abajo + altoUtil * 0.5, y2 = abajo + altoUtil * 0.2;
      celdas[1] = { x0: izq, x1: der, y0: y1, y1: arriba, max: 1 };
      celdas[2] = { x0: izq, x1: (izq + der) / 2, y0: y2, y1, max: 1 };
      celdas[3] = { x0: (izq + der) / 2, x1: der, y0: y2, y1, max: 1 };
      celdas[4] = { x0: izq, x1: der, y0: abajo, y1: y2, max: 0.75 };
    }
    for (const o of obras) {
      const c = celdas[o.puesto];
      const cw = (c.x1 - c.x0) * 0.86, ch = (c.y1 - c.y0) * 0.86;
      // espacio para la cartela debajo
      let h = Math.min(ch * 0.8, (cw / o.prop)) * c.max;
      let w = h * o.prop;
      const anchoPlaca = THREE.MathUtils.clamp(w * 0.5, 0.21, 0.38);   // legible aunque la obra sea pequeña
      const altoPlaca = anchoPlaca * 0.42;
      const total = h + 0.03 + altoPlaca;
      if (total > ch) { const k = (ch - 0.03 - altoPlaca) / h; h *= k; w *= k; }
      const cx = (c.x0 + c.x1) / 2;
      const cy = (c.y0 + c.y1) / 2 + (altoPlaca + 0.03) / 2;
      o.w = w; o.h = h;
      o.grupo.position.set(cx, cy, zPared);
      o.papel.scale.set(h, h, h);
      for (const p of o.grupo.children) {
        if (p.userData.lado) p.position.set(p.userData.lado * w * 0.36, h / 2 - 0.004, 0.022);
      }
      o.placa.scale.set(anchoPlaca, anchoPlaca, 1);
      o.placa.position.set(-w / 2 + anchoPlaca / 2, -h / 2 - 0.03 - altoPlaca / 2, 0.003);
      // el foco sale de arriba y adelante, y cubre la obra con su cartela
      o.foco.position.set(cx, cy + 1.3, zPared + 1.5);
      o.foco.target.position.set(cx, cy - altoPlaca / 2, zPared);
      const dist = o.foco.position.distanceTo(o.foco.target.position);
      o.foco.angle = Math.min(0.9, Math.atan((Math.max(w, h + altoPlaca) * 0.85) / dist));
      o.foco.intensity = o.puesto === 1 ? 2.6 : 2.1;
    }
  }

  new ResizeObserver(ajustar).observe(contenedor);
  ajustar();

  // ---------- Clics ----------
  let abierta = false;
  const raycaster = new THREE.Raycaster();
  const rayo = (e) => {
    const r = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const cuarto = obras.find((o) => o.puesto === 4);
    return cuarto && raycaster.intersectObject(cuarto.papel).length ? cuarto : null;
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (!abierta) { temblor = 0.008; alClic(); return; }
    // ya abierta: clic en el collage del 4.º puesto para acercarse (y otro clic para volver)
    if (vistaCuarto) { vistaCuarto = null; canvas.style.cursor = ""; return; }
    const cuarto = rayo(e);
    if (cuarto) {
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const p = cuarto.grupo.position.clone();
      p.y -= 0.04;
      const dist = Math.max((cuarto.h * 0.85) / tan, (cuarto.w * 0.75) / (tan * camera.aspect));
      vistaCuarto = { pos: new THREE.Vector3(p.x, p.y, zPared + dist), mira: p };
      canvas.style.cursor = "zoom-out";
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!abierta || vistaCuarto) return;
    canvas.style.cursor = rayo(e) ? "zoom-in" : "";
  });

  return {
    colgar,
    // La persiana baja desde la caja hasta cerrar (con un pequeño rebote al llegar)
    async bajar() {
      subidaObjetivo = 1; subida = 1;
      await animar(1.6, (t) => {
        const k = t < 0.8 ? Math.pow(t / 0.8, 2) : 1 - Math.sin((t - 0.8) / 0.2 * Math.PI) * 0.03;
        subida = 1 - k; subidaObjetivo = subida;
      });
      subida = subidaObjetivo = 0;
    },
    progreso(p) { if (!abierta) subidaObjetivo = Math.max(subidaObjetivo, p); },
    abrir() { abierta = true; subidaObjetivo = 1; },
    destruir() { renderer.setAnimationLoop(null); renderer.dispose(); canvas.remove(); },
  };
}

// Ruido suave en escala de grises (para el yeso)
function texturaRuido(lado, medio, amplitud) {
  const c = document.createElement("canvas");
  c.width = c.height = lado;
  const g = c.getContext("2d");
  const datos = g.createImageData(lado, lado);
  for (let i = 0; i < datos.data.length; i += 4) {
    const v = 255 * (medio + (Math.random() - 0.5) * 2 * amplitud);
    datos.data[i] = datos.data[i + 1] = datos.data[i + 2] = v;
    datos.data[i + 3] = 255;
  }
  g.putImageData(datos, 0, 0);
  const t = new THREE.CanvasTexture(c);
  return t;
}

// Copia del collage con un grano de papel muy sutil
function conGrano(imagen) {
  const c = document.createElement("canvas");
  c.width = imagen.width; c.height = imagen.height;
  const g = c.getContext("2d");
  g.drawImage(imagen, 0, 0);
  const grano = document.createElement("canvas");
  grano.width = grano.height = 256;
  const gg = grano.getContext("2d");
  const d = gg.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 40;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255;
  }
  gg.putImageData(d, 0, 0);
  g.globalCompositeOperation = "soft-light";
  g.globalAlpha = 0.35;
  g.fillStyle = g.createPattern(grano, "repeat");
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

// Cartela de museo (como las fichas junto a las obras): puesto, nombre y puntos
function cartela(puesto, nombre, puntos) {
  const c = document.createElement("canvas");
  c.width = 1000; c.height = 420;
  const g = c.getContext("2d");
  g.fillStyle = "#fbfaf7";
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#5f5f64";
  g.font = '600 44px "Inter", system-ui, sans-serif';
  g.letterSpacing = "6px";
  g.fillText(`${puesto}.º PUESTO`, 60, 110);
  g.letterSpacing = "0px";
  g.fillStyle = "#1c1c1e";
  g.font = '600 92px "Inter", system-ui, sans-serif';
  let n = nombre || "Jugador";
  while (g.measureText(n).width > 880 && n.length > 2) n = n.slice(0, -2) + "…";
  g.fillText(n, 56, 230);
  g.fillStyle = "#2c2c2e";
  g.font = '400 52px "Inter", system-ui, sans-serif';
  g.fillText(`${puntos} ${puntos === 1 ? "punto" : "puntos"}`, 60, 330);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
