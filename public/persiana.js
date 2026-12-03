// Revelación del ganador (sección 4.9): la persiana baja y tapa la pared blanca de la exposición;
// todos hacen clic para subirla y aparecen los collages colgados como en una galería.
// La persiana ocupa toda la pantalla: la cámara encuadra justo el hueco de la persiana.
import * as THREE from "three";
import { sonido } from "/sonidos.js";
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
  const hemi = new THREE.HemisphereLight(0xfffaf2, 0x6b6660, 0.3);
  scene.add(hemi);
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

  // Galería a oscuras: un "telón" negro justo delante de las obras (detrás de la persiana).
  // Mientras la persiana sube no se ve nada; después la luz parpadea y se prende.
  const apagon = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), new THREE.MeshBasicMaterial({ color: 0x050506, transparent: true, opacity: 1, depthWrite: false }));
  apagon.position.set(0, 1, zPared + 0.06);
  apagon.renderOrder = 10;
  scene.add(apagon);
  let oscuro = 1;                  // 1 = galería apagada, 0 = luz completa
  let luz = 1;                     // nivel de todas las luces de la sala (0 = negro total)
  let sacudida = 0;                // temblor de cámara (se apaga solo)

  // Foco buscador: un haz estrecho que recorre la pared a oscuras antes de la revelación
  const buscador = new THREE.SpotLight(0xfff6e8, 0, 0, 0.15, 0.35, 0);
  buscador.position.set(0, 2.9, zPared + 2.6);
  buscador.castShadow = true;
  buscador.shadow.mapSize.set(1024, 1024);
  buscador.shadow.bias = -0.0004;
  scene.add(buscador, buscador.target);
  let buscadorI = 0;

  // Confeti de cartulina (azul, rojo, amarillo y blanco) que cae delante de la pared
  const N_CONFETI = 180;
  const confeti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.024, 0.034),
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85 }), N_CONFETI);
  confeti.frustumCulled = false;
  confeti.visible = false;
  scene.add(confeti);
  const COLORES_CONFETI = [0x1f4fd1, 0xc8102e, 0xf2c200, 0xf4f3ef, 0x1f4fd1, 0xc8102e, 0xf2c200];
  const papeles = Array.from({ length: N_CONFETI }, (_, i) => {
    confeti.setColorAt(i, new THREE.Color(COLORES_CONFETI[i % COLORES_CONFETI.length]));
    return { p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), fase: Math.random() * 6, vivo: false };
  });
  const ayudante = new THREE.Object3D();
  function lanzarConfeti(centro) {
    confeti.visible = true;
    for (const c of papeles) {
      c.p.set(centro.x + (Math.random() - 0.5) * 0.5, centro.y + 0.2 + Math.random() * 0.3, zPared + 0.15 + Math.random() * 0.5);
      const a = Math.random() * Math.PI * 2, f = 0.6 + Math.random() * 1.6;
      c.v.set(Math.cos(a) * f * 0.9, 0.8 + Math.random() * 1.8, Math.sin(a) * f * 0.25);
      c.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      c.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 8);
      c.vivo = true;
    }
  }
  function moverConfeti(dt, t) {
    if (!confeti.visible) return;
    let vivos = 0;
    papeles.forEach((c, i) => {
      if (c.vivo) {
        c.v.y -= 2.2 * dt;                                       // gravedad
        c.v.multiplyScalar(1 - 1.6 * dt);                        // el aire frena el papel
        c.v.y = Math.max(c.v.y, -0.55);                          // y cae flotando
        c.p.addScaledVector(c.v, dt);
        c.p.x += Math.sin(t * 3 + c.fase) * 0.12 * dt;           // vaivén
        c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
        if (c.p.y < centroY - vista.alto * 0.7) c.vivo = false;
        else vivos++;
      }
      ayudante.position.copy(c.p);
      ayudante.rotation.copy(c.r);
      ayudante.scale.setScalar(c.vivo ? 1 : 0);
      ayudante.updateMatrix();
      confeti.setMatrixAt(i, ayudante.matrix);
    });
    confeti.instanceMatrix.needsUpdate = true;
    if (!vivos) confeti.visible = false;
  }
  let ultimoCuadro = 0;

  // ---------- Cámara: el hueco de la persiana llena la pantalla ----------
  const camBlender = gltf.cameras[0];
  const camera = new THREE.PerspectiveCamera(camBlender.fov, 1, 0.05, 50);
  const centroY = (HUECO.arriba + HUECO.abajo) / 2;
  let vista = { ancho: 2 * HUECO.x, alto: HUECO.arriba - HUECO.abajo };   // lo que se ve, en metros
  let enfoque = null;              // puesto que se está mirando de cerca (null = toda la pared)
  let vuelo = null;                // { desde, hasta, inicio, duracion, fin } mientras la cámara vuela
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
  const miraCam = new THREE.Vector3();
  const baseFov = camBlender.fov;
  let camaraLista = false;

  // Encuadre de cerca de una obra (con su cartela)
  function encuadrePuesto(puesto) {
    const o = obras.find((x) => x.puesto === puesto);
    if (!o) return { pos: posicionCamara(), mira: new THREE.Vector3(0, centroY, zPared) };
    const tan = Math.tan(THREE.MathUtils.degToRad(baseFov / 2));
    const alto = o.h + o.altoPlaca + 0.05;
    const mira = o.grupo.position.clone();
    mira.y -= (o.altoPlaca + 0.03) / 2;
    // aire arriba para el título y abajo para los botones: la obra ocupa ~62 % del alto de la pantalla
    const dist = Math.max((alto * 0.8) / tan, (o.w * 0.66) / (tan * camera.aspect));
    mira.y -= alto * 0.08;            // la obra queda un poco más arriba que el centro (abajo van los botones)
    return { pos: new THREE.Vector3(mira.x, mira.y, zPared + dist), mira };
  }
  // Vuela la cámara hasta un puesto (o a toda la pared con null)
  function volarA(puesto, duracion = 1.6, rebote = false) {
    const desde = { pos: posCam.clone(), mira: miraCam.clone() };
    enfoque = puesto;
    const hasta = enfoque ? encuadrePuesto(enfoque) : { pos: posicionCamara() };
    const lado = (hasta.pos.x - desde.pos.x) * -0.15;
    return new Promise((fin) => { vuelo = { desde, inicio: null, duracion: duracion * 1000, arco: rebote ? 0.55 : 0.35, lado, fin, rebote }; });
  }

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
    cortina.visible = subida < 0.998 && !(abierta && luz < 0.5);   // a oscuras no se ve ni el rollo de la persiana
    // luz: el telón negro, la sala y los focos
    apagon.material.opacity = oscuro;
    apagon.visible = oscuro > 0.002;
    hemi.intensity = 0.3 * luz;
    cenital.intensity = 1.6 * luz;
    scene.environmentIntensity = 0.25 * luz;
    for (const o of obras) o.foco.intensity = o.base * (1 - oscuro) * luz * (o.parpadeo ?? 1);
    buscador.intensity = buscadorI;
    const dt = Math.min(0.05, (ahora - (ultimoCuadro || ahora)) / 1000);
    ultimoCuadro = ahora;
    moverConfeti(dt, ahora / 1000);
    sacudida *= 0.88;
    // cámara: vuelo animado, o quieta en su encuadre
    const encuadre = enfoque ? encuadrePuesto(enfoque) : { pos: posicionCamara(), mira: new THREE.Vector3(0, centroY, zPared) };
    if (!camaraLista) { posCam.copy(encuadre.pos); miraCam.copy(encuadre.mira); camaraLista = true; }
    if (vuelo) {
      vuelo.inicio ??= ahora;
      const t = Math.min(1, (ahora - vuelo.inicio) / vuelo.duracion);
      // suave al salir; con "rebote" se pasa un poquito y vuelve (llegada con energía)
      const k = vuelo.rebote
        ? 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2)
        : (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      posCam.lerpVectors(vuelo.desde.pos, encuadre.pos, k);
      miraCam.lerpVectors(vuelo.desde.mira, encuadre.mira, k);
      // arco: la cámara se aleja un poco a mitad de camino y se inclina, como un travelling
      posCam.z += Math.sin(Math.PI * k) * vuelo.arco;
      posCam.x += Math.sin(Math.PI * k) * vuelo.lado;
      camera.fov = baseFov * (1 + Math.sin(Math.PI * Math.min(1, k)) * (vuelo.rebote ? 0.22 : 0.12));
      camera.updateProjectionMatrix();
      if (t === 1) { const f = vuelo.fin; vuelo = null; camera.fov = baseFov; camera.updateProjectionMatrix(); f(); }
    } else {
      posCam.lerp(encuadre.pos, 0.1);
      miraCam.lerp(encuadre.mira, 0.1);
    }
    camera.position.copy(posCam);
    if (sacudida > 0.0005) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * sacudida, (Math.random() - 0.5) * sacudida, 0));
    camera.lookAt(miraCam);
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
    obras.push({ grupo, papel, puesto, prop, placa, foco, w: 0, h: 0, base: 0, altoPlaca: 0, parpadeo: 1 });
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
      o.base = o.puesto === 1 ? 2.8 : 2.1;
      o.altoPlaca = altoPlaca;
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
    const golpe = raycaster.intersectObjects(obras.map((o) => o.papel), false)[0];
    return golpe ? obras.find((o) => o.papel === golpe.object) : null;
  };
  let revelado = false;
  canvas.addEventListener("pointerdown", (e) => {
    if (!abierta) { temblor = 0.008; sonido.persianaClic(); alClic(); return; }
    if (!revelado || vuelo) return;
    const o = rayo(e);
    const destino = o && o.puesto !== enfoque ? o.puesto : null;
    volarA(destino, 1.2).then(() => alEnfocar?.(enfoque));
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!revelado) return;
    const o = rayo(e);
    canvas.style.cursor = o ? (o.puesto === enfoque ? "zoom-out" : "zoom-in") : enfoque ? "zoom-out" : "";
  });
  let alEnfocar = null;

  const esperar = (seg) => new Promise((r) => setTimeout(r, seg * 1000));
  // "Clac" de los interruptores al prenderse todo (nivel de luz, duración)
  const CLAC = [[1, 0.05], [0.25, 0.06], [1, 0.08], [0.55, 0.04], [1, 0]];
  // Recorrido del foco buscador: pasa por todas las obras de último a primero y frena en el ganador
  function recorridoBuscador() {
    const puntos = [new THREE.Vector3(-vista.ancho * 0.6, centroY + vista.alto * 0.3, zPared)];
    const orden = [...obras].sort((a, b) => b.puesto - a.puesto);
    for (const o of orden) puntos.push(o.grupo.position.clone().setZ(zPared));
    const primero = obras.find((o) => o.puesto === 1);
    if (primero) {
      // se pasa de largo y vuelve, como quien busca a alguien entre el público
      puntos.push(primero.grupo.position.clone().add(new THREE.Vector3(vista.ancho * 0.18, -0.15, 0)).setZ(zPared));
      puntos.push(primero.grupo.position.clone().setZ(zPared));
    }
    return new THREE.CatmullRomCurve3(puntos, false, "catmullrom", 0.4);
  }

  return {
    colgar,
    // La persiana baja desde la caja hasta cerrar (con un pequeño rebote al llegar)
    async bajar() {
      subidaObjetivo = 1; subida = 1;
      sonido.persianaBaja(1.6);
      await animar(1.6, (t) => {
        const k = t < 0.8 ? Math.pow(t / 0.8, 2) : 1 - Math.sin((t - 0.8) / 0.2 * Math.PI) * 0.03;
        subida = 1 - k; subidaObjetivo = subida;
      });
      subida = subidaObjetivo = 0;
    },
    progreso(p) { if (!abierta) subidaObjetivo = Math.max(subidaObjetivo, p); },
    // Revelación: la persiana termina de subir a oscuras, la luz parpadea, se prende del todo
    // (los focos uno por uno, el del ganador al final) y la cámara vuela al 1.º puesto.
    async abrir() {
      if (abierta) return;
      abierta = true;
      subidaObjetivo = 1;
      oscuro = 1;
      sonido.persianaSube();
      await esperar(1.3);                                      // la persiana sube: detrás no se ve nada
      // apagón total (la persiana ya está arriba) y un foco que busca al ganador
      luz = 0; oscuro = 0;
      sonido.apagon();
      for (const o of obras) o.parpadeo = 0;
      await esperar(0.45);
      const curva = recorridoBuscador();
      buscador.target.position.copy(curva.getPoint(0));
      sonido.foco(4.3);
      sonido.redoble(3.6);
      for (const [i, d] of [[9, 0.06], [0, 0.08], [9, 0]].entries()) { buscadorI = d[0]; await esperar(d[1]); }
      await animar(3.2, (t) => {
        const k = 1 - Math.pow(1 - t, 2.4);                    // rápido al principio, frena al final
        buscador.target.position.copy(curva.getPoint(k));
      });
      await esperar(0.55);
      // ¡clac! se prende todo de golpe
      sacudida = 0.025;
      sonido.clac();
      for (const o of obras) o.parpadeo = 1;
      for (const [nivel, d] of CLAC) { luz = nivel; await esperar(d); }
      await animar(0.5, (t) => { buscadorI = 9 * (1 - t); });
      await esperar(0.2);
      // acercamiento con energía al ganador y lluvia de confeti al llegar
      const primero = obras.find((o) => o.puesto === 1);
      const llegada = volarA(1, 1.35, true);
      await esperar(1.0);
      if (primero) lanzarConfeti(primero.grupo.position);
      sonido.fanfarria();
      sacudida = 0.012;
      await llegada;
      revelado = true;
    },
    // Ver un puesto de cerca (1 a 4) o toda la pared (null)
    ver(puesto) { if (revelado && !vuelo) return volarA(puesto, 1.4); },
    alEnfocar(fn) { alEnfocar = fn; },
    puestos: () => obras.map((o) => o.puesto).sort(),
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
