// Mesa de trabajo con la bomba: vista general (0.5x), la bomba cae en el centro,
// acercamiento a la estación del jugador (1x) y cronómetro arriba a la derecha.
import * as THREE from "three";
import { sonido } from "/sonidos.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { corregirMetales } from "/materiales.js";

const FOV = 28;                  // cámara con un poco de perspectiva: así el metal refleja distinto en cada zona
const ALTURA_CAIDA = 2.2;        // metros sobre la mesa desde donde cae la bomba
const CAPA_MESA = 1;             // la superficie de la mesa: lo único que se dibuja fuera de la estación
const CAPA_HOJAS = 2;            // las tres hojas de formato: se ven encima del velo oscuro al elegir

export async function crearMesa(contenedor, { estacion, cronometro }) {
  const canvas = document.createElement("canvas");
  canvas.className = "lienzo-mesa";
  contenedor.prepend(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x26282c);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(crearTaller(), 0.02).texture;
  // Luz fría desde arriba (ambientación industrial)
  const luz = new THREE.DirectionalLight(0xe8f0ff, 2.0);
  luz.position.set(1, 4, 2);
  scene.add(luz);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3a3a, 1.0));

  const gltf = await new GLTFLoader().loadAsync("/assets/mesa.glb");
  const modelo = gltf.scene;
  scene.add(modelo);
  modelo.updateMatrixWorld(true);
  corregirMetales(modelo);
  const mesaObj = modelo.getObjectByName("Mesa");
  mesaObj.traverse((o) => o.layers.enable(CAPA_MESA));
  // Superficie de metal que continúa la mesa más allá de sus bordes. Solo se dibuja fuera de la
  // estación (capa CAPA_MESA), para que en el celular toda la pantalla sea mesa, también abajo.
  const metal = mesaObj.isMesh ? mesaObj.material : mesaObj.getObjectByProperty("isMesh", true).material;
  for (const t of [metal.map, metal.roughnessMap, metal.normalMap]) {
    if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; }
  }
  const cajaMesa = new THREE.Box3().setFromObject(mesaObj);
  const extension = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 9.6), metal);
  extension.geometry.attributes.uv.array.forEach((v, i, arr) => { arr[i] = v * 4; });   // misma escala que la mesa
  extension.rotation.x = -Math.PI / 2;
  extension.position.set(0, cajaMesa.max.y - 0.002, 0);
  extension.layers.enable(CAPA_MESA);   // también en la capa 0: así el borde de la mesa no deja una franja oscura
  scene.add(extension);

  // La hoja del tapete empieza oculta hasta que se elija un formato
  modelo.traverse((o) => { if (o.name.startsWith("Hoja_Tapete")) o.visible = false; });

  // ---------- Bomba, su pantalla de 7 segmentos y su sombra ----------
  const bomba = modelo.getObjectByName("Bomba");
  const pantalla = crearPantalla();
  modelo.getObjectByName("Bomba_Pantalla").material =
    new THREE.MeshBasicMaterial({ map: pantalla.textura, toneMapped: false });
  // El cronómetro de arriba a la derecha es esta misma pantalla, sin la bomba
  cronometro.append(pantalla.lienzo);

  const cajaBomba = new THREE.Box3().setFromObject(bomba);
  const yBomba = bomba.position.y;
  const sombra = crearSombra(cajaBomba);
  scene.add(sombra);

  // ---------- Encuadres ----------
  // La cámara de la estación del jugador es la de la estación 1 girada junto con su tapete
  const camCenital = gltf.cameras.find((c) => c.name === "Camara_Cenital");
  const camEstacion = gltf.cameras.find((c) => c.name === "Camara_Estacion");
  const tapete1 = modelo.getObjectByName("Tapete_1");
  const tapeteN = modelo.getObjectByName(`Tapete_${estacion}`) || tapete1;
  const giro = tapeteN.matrixWorld.clone().multiply(tapete1.matrixWorld.clone().invert());
  const giroSolo = new THREE.Matrix4().extractRotation(giro);
  const ALTURA_MESA = tapete1.getWorldPosition(new THREE.Vector3()).y;

  // Una "pose" es: el punto de la mesa que se mira, la orientación y el tamaño del encuadre
  const poseDe = (cam, matriz) => {
    const m = matriz.clone().multiply(cam.matrixWorld);
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion();
    m.decompose(pos, quat, new THREE.Vector3());
    return { objetivo: new THREE.Vector3(pos.x, ALTURA_MESA, pos.z), quat, w: cam.right, h: cam.top };
  };
  const pose05 = poseDe(camCenital, giroSolo);
  pose05.w = pose05.h = 1.32;      // encuadre cuadrado: la mesa (2,4 m) completa con margen, también en celular
  const pose1 = poseDe(camEstacion, giro);
  const copiar = (p) => ({ objetivo: p.objetivo.clone(), quat: p.quat.clone(), w: p.w, h: p.h });
  let pose = copiar(pose05);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 30);
  const tanMedio = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const desplazamiento = new THREE.Vector3();
  let dibujarEncima = null;          // función que dibuja una capa encima de todo (o null)

  // La cámara cubre toda la pantalla, pero los objetos solo se dibujan dentro del rectángulo
  // del encuadre (la estación). Fuera de él solo se dibuja la superficie de la mesa:
  // así la pantalla se llena y nadie alcanza a ver la estación de otro jugador.
  const rectVista = { x: 0, y: 0, w: 1, h: 1 };

  // Cámara libre: solo para la vuelta inicial alrededor de la mesa (en perspectiva)
  let libre = null;                 // { pos, quat, fov } o null

  // Acercamiento dentro de la estación (rueda del mouse, pellizco, o al cortar una pieza).
  // k = cuánto se acerca; ox, oy = desplazamiento en metros (derecha y arriba de la pantalla).
  // Nunca se sale del encuadre de la estación: así no se ve la de otro jugador.
  let enEstacion = false;
  const zoom = { k: 1, ox: 0, oy: 0 };
  const ZOOM_MAX = 4;
  let baseZoom = { w: 1, h: 1 };     // tamaño del encuadre sin acercar (estación o vista de trabajo)
  function limitarZoom() {
    zoom.k = THREE.MathUtils.clamp(zoom.k, 1, ZOOM_MAX);
    const mx = baseZoom.w * (1 - 1 / zoom.k), my = baseZoom.h * (1 - 1 / zoom.k);
    zoom.ox = THREE.MathUtils.clamp(zoom.ox, -mx, mx);
    zoom.oy = THREE.MathUtils.clamp(zoom.oy, -my, my);
  }
  const ejeX = new THREE.Vector3(), ejeY = new THREE.Vector3();

  // Vista de trabajo: al elegir el formato, la cámara se centra en la hoja y la vista ocupa
  // toda la pantalla. Su tamaño depende de la forma de la pantalla (celular vertical o computador).
  // Siempre es lo bastante pequeña para no llegar a las estaciones de los demás.
  let trabajo = null;               // { objetivo, k } (k: 0 = vista de estación, 1 = vista de trabajo)
  function marcoTrabajo() {
    const W = contenedor.clientWidth, H = contenedor.clientHeight;
    if (W / H < 1) { const hw = 0.28; return { hw, hh: hw * (H / W) }; }   // celular vertical
    const hh = 0.38;
    return { hw: Math.min(0.5, hh * (W / H)), hh };   // máx. ±50 cm: nunca llega a las estaciones vecinas
  }
  function poseEfectiva() {
    let base = pose;
    if (trabajo) {
      const m = marcoTrabajo();
      const k = trabajo.k;
      base = {
        objetivo: pose.objetivo.clone().lerp(trabajo.objetivo, k),
        quat: pose.quat,
        w: THREE.MathUtils.lerp(pose.w, m.hw, k),
        h: THREE.MathUtils.lerp(pose.h, m.hh, k),
      };
    } else if (!enEstacion) return pose;
    // Acercamiento (rueda del mouse o pellizco), siempre dentro del encuadre base
    baseZoom = { w: base.w, h: base.h };
    ejeX.set(1, 0, 0).applyQuaternion(base.quat);
    ejeY.set(0, 1, 0).applyQuaternion(base.quat);
    return {
      objetivo: base.objetivo.clone().addScaledVector(ejeX, zoom.ox).addScaledVector(ejeY, zoom.oy),
      quat: base.quat, w: base.w / zoom.k, h: base.h / zoom.k,
    };
  }

  function aplicarPose() {
    const W = contenedor.clientWidth, H = contenedor.clientHeight;
    if (libre) {
      camera.position.copy(libre.pos).add(desplazamiento);
      camera.quaternion.copy(libre.quat);
      camera.fov = libre.fov;
      camera.aspect = W / H;
      camera.near = 0.1;
      camera.far = 30;
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
      Object.assign(rectVista, { x: 0, y: 0, w: W, h: H });
      return;
    }
    const pose = poseEfectiva();
    const a = pose.w / pose.h;
    if (W / H > a) { rectVista.h = H; rectVista.w = Math.round(H * a); }
    else { rectVista.w = W; rectVista.h = Math.round(W / a); }
    rectVista.x = Math.round((W - rectVista.w) / 2);
    rectVista.y = Math.round((H - rectVista.h) / 2);
    // La cámara se aleja lo justo para que el encuadre (alto = 2h) quepa con el ángulo de visión
    const distancia = pose.h / tanMedio;
    const medioAltoPantalla = W / H > a ? pose.h : pose.w * (H / W);
    camera.quaternion.copy(pose.quat);
    camera.position.copy(pose.objetivo).add(new THREE.Vector3(0, distancia, 0)).add(desplazamiento);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(medioAltoPantalla / distancia));
    camera.aspect = W / H;
    camera.near = distancia * 0.2;
    camera.far = distancia * 3;
    // Desplaza la imagen para que el centro del encuadre quede en el centro del rectángulo de la estación
    const desfaseY = H / 2 - (rectVista.y + rectVista.h / 2);
    if (desfaseY) camera.setViewOffset(W, H, 0, desfaseY, W, H); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // Para ubicar el cronómetro y los avisos junto a la estación
    contenedor.style.setProperty("--vista-y", `${rectVista.y}px`);
    contenedor.style.setProperty("--vista-h", `${rectVista.h}px`);
  }

  function ajustar() {
    renderer.setSize(contenedor.clientWidth, contenedor.clientHeight, false);
    aplicarPose();
  }
  new ResizeObserver(ajustar).observe(contenedor);
  ajustar();

  // ---------- Animaciones ----------
  const animaciones = new Set();
  const animar = (duracion, paso) => new Promise((fin) =>
    animaciones.add({ inicio: null, duracion: duracion * 1000, paso, fin }));
  const esperar = (s) => new Promise((r) => setTimeout(r, s * 1000));
  const suave = (t) => 0.5 - Math.cos(Math.PI * t) / 2;
  let sacudida = 0;

  // Velo oscuro de pantalla completa (para elegir el formato)
  const escenaVelo = new THREE.Scene();
  const camaraVelo = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const velo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0x08080a, transparent: true, opacity: 0, depthTest: false, toneMapped: false }));
  escenaVelo.add(velo);
  let oscuridad = 0;

  renderer.setAnimationLoop((ahora) => {
    for (const a of animaciones) {
      a.inicio ??= ahora;
      const t = Math.min(1, (ahora - a.inicio) / a.duracion);
      a.paso(t);
      if (t === 1) { animaciones.delete(a); a.fin(); }
    }
    desplazamiento.set((Math.random() - 0.5) * sacudida, 0, (Math.random() - 0.5) * sacudida);
    aplicarPose();

    const W = contenedor.clientWidth, H = contenedor.clientHeight;
    renderer.setViewport(0, 0, W, H);
    renderer.setScissorTest(false);
    renderer.setClearColor(0x1c1c1e, 1);
    renderer.clear();
    if (libre) {                       // vuelta inicial: se ve toda la mesa en 3D
      camera.layers.enableAll();
      renderer.render(scene, camera);
      return;
    }
    // 1. Toda la pantalla: solo la superficie de la mesa
    camera.layers.set(CAPA_MESA);
    renderer.render(scene, camera);
    // 2. Dentro de la estación: todo. Se deja un margen solo hacia abajo (hacia el jugador) para que
    //    las herramientas del borde no se corten: ahí no hay ninguna otra estación.
    //    Hacia arriba y a los lados no hay margen: ahí empiezan las estaciones vecinas.
    const margen = Math.round(rectVista.h * 0.22);
    const yArriba = rectVista.y;
    const alto = Math.min(H, rectVista.y + rectVista.h + margen) - yArriba;
    renderer.setScissorTest(true);
    renderer.setScissor(rectVista.x, H - yArriba - alto, rectVista.w, alto);   // WebGL mide desde abajo
    camera.layers.set(0);
    renderer.render(scene, camera);
    // 2b. Al elegir formato: todo se oscurece menos las tres hojas
    oscuridad += ((alElegirFormato ? 0.72 : 0) - oscuridad) * 0.12;
    if (oscuridad > 0.01) {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, W, H);
      velo.material.opacity = oscuridad;
      renderer.render(escenaVelo, camaraVelo);
      if (alElegirFormato) {
        renderer.clearDepth();
        camera.layers.set(CAPA_HOJAS);
        renderer.render(scene, camera);
      }
    }
    // 3. Capa encima de todo (la pieza que se acerca a la pantalla y las herramientas flotando)
    if (dibujarEncima) {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, W, H);
      renderer.clearDepth();
      dibujarEncima(renderer, W, H);
    }
  });

  // Sacudida de la mesa que se apaga sola
  const sacudir = (fuerza, duracion) => animar(duracion, (t) => { sacudida = fuerza * (1 - t) * (1 - t); })
    .then(() => { sacudida = 0; });

  // Vuelta inicial: la cámara gira alrededor de la mesa mirando su centro, frena
  // y sube hasta quedar encima (vista cenital), donde empieza la caída de la bomba.
  async function vueltaInicial() {
    const centroMesa = new THREE.Vector3(0, ALTURA_MESA, 0);
    // Ángulo del lado del jugador (su estación queda abajo en la vista cenital)
    const lado = new THREE.Vector3(0, 0, 1).applyMatrix4(giroSolo);
    const anguloJugador = Math.atan2(lado.x, lado.z);
    const fotograma = (angulo, radio, altura) => {
      const pos = new THREE.Vector3(Math.sin(angulo) * radio, ALTURA_MESA + altura, Math.cos(angulo) * radio);
      const m = new THREE.Matrix4().lookAt(pos, centroMesa, new THREE.Vector3(0, 1, 0));
      return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m) };
    };
    // En el celular (pantalla vertical) la cámara se aleja más para que quepa la mesa
    const W = contenedor.clientWidth, H = contenedor.clientHeight;
    const lejos = W / H < 0.8 ? 1.75 : 1;
    extension.visible = false;          // en la vuelta se ven los bordes reales y las patas de la mesa
    libre = { ...fotograma(anguloJugador + 2.4, 3.4 * lejos, 1.3 * lejos), fov: 38 };
    await animar(4.2, (t) => {
      const k = suave(t);
      const f = fotograma(anguloJugador + 2.4 * (1 - k), (3.4 - 0.4 * k) * lejos, (1.3 + 0.7 * k) * lejos);
      libre.pos.copy(f.pos);
      libre.quat.copy(f.quat);
    });
    // Subir hasta la vista cenital
    const desde = { pos: libre.pos.clone(), quat: libre.quat.clone(), fov: libre.fov };
    const guardada = libre;
    libre = null;
    aplicarPose();                                   // calcula la cámara cenital
    const hasta = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov };
    libre = guardada;
    await animar(1.6, (t) => {
      const k = suave(t);
      libre.pos.lerpVectors(desde.pos, hasta.pos, k);
      libre.quat.slerpQuaternions(desde.quat, hasta.quat, k);
      libre.fov = THREE.MathUtils.lerp(desde.fov, hasta.fov, k);
    });
    libre = null;
    extension.visible = true;
  }

  // Acercar la cámara a un punto de la estación (por ejemplo, a la pieza que se va a cortar)
  function acercarA(puntoMundo, anchoMundo, duracion = 0.5) {
    ejeX.set(1, 0, 0).applyQuaternion(pose1.quat);
    ejeY.set(0, 1, 0).applyQuaternion(pose1.quat);
    const d = puntoMundo.clone().sub(pose1.objetivo);
    const desde = { ...zoom };
    Object.assign(zoom, { k: pose1.w / Math.max(anchoMundo, 0.05), ox: d.dot(ejeX), oy: d.dot(ejeY) });
    limitarZoom();
    const destino = { ...zoom };
    Object.assign(zoom, desde);
    return animar(duracion, (t) => {
      const k = suave(t);
      zoom.k = THREE.MathUtils.lerp(desde.k, destino.k, k);
      zoom.ox = THREE.MathUtils.lerp(desde.ox, destino.ox, k);
      zoom.oy = THREE.MathUtils.lerp(desde.oy, destino.oy, k);
    });
  }
  function alejar(duracion = 0.45) {
    const desde = { ...zoom };
    return animar(duracion, (t) => {
      const k = suave(t);
      zoom.k = THREE.MathUtils.lerp(desde.k, 1, k);
      zoom.ox = THREE.MathUtils.lerp(desde.ox, 0, k);
      zoom.oy = THREE.MathUtils.lerp(desde.oy, 0, k);
    });
  }
  // Rueda o pellizco: acercar/alejar manteniendo quieto el punto bajo el dedo o el mouse
  function escalarEn(factor, clientX, clientY) {
    if (!enEstacion) return;
    const r = canvas.getBoundingClientRect();
    const pe = poseEfectiva();
    const px = ((clientX - r.left - (rectVista.x + rectVista.w / 2)) / (rectVista.w / 2)) * pe.w;
    const py = -((clientY - r.top - (rectVista.y + rectVista.h / 2)) / (rectVista.h / 2)) * pe.h;
    const kNuevo = THREE.MathUtils.clamp(zoom.k * factor, 1, ZOOM_MAX);
    const s = 1 - zoom.k / kNuevo;
    zoom.ox += px * s;
    zoom.oy += py * s;
    zoom.k = kNuevo;
    limitarZoom();
  }
  // Mover la vista (con dos dedos), en píxeles de pantalla
  function desplazarVista(dxPix, dyPix) {
    if (!enEstacion) return;
    const pe = poseEfectiva();
    zoom.ox -= (dxPix / (rectVista.w / 2)) * pe.w;
    zoom.oy += (dyPix / (rectVista.h / 2)) * pe.h;
    limitarZoom();
  }

  // =====================================================================
  // Presentación de los collages (sección 4.8)
  // =====================================================================
  // Encuadre de la hoja de una estación (a pantalla completa, con margen alrededor de la hoja)
  function poseHoja(n) {
    const tap = modelo.getObjectByName(`Tapete_${n}`) || tapete1;
    const g = tap.matrixWorld.clone().multiply(tapete1.matrixWorld.clone().invert());
    const base = poseDe(camEstacion, g);
    const hoja = modelo.getObjectByName(`Hoja_Tapete_E${n}`);
    hoja.updateMatrixWorld(true);
    hoja.geometry.computeBoundingBox();
    const cb = hoja.geometry.boundingBox;
    const sw = ((cb.max.x - cb.min.x) / 2) * hoja.scale.x, sh = ((cb.max.z - cb.min.z) / 2) * hoja.scale.z;
    const centro = hoja.getWorldPosition(new THREE.Vector3());
    const a = contenedor.clientWidth / contenedor.clientHeight;
    const hw = Math.max(sw * 1.3, sh * 1.55 * a);
    const hh = hw / a;
    // la hoja queda un poco más arriba en la pantalla: abajo van los botones de voto
    const arriba = new THREE.Vector3(0, 1, 0).applyQuaternion(base.quat);
    const objetivo = new THREE.Vector3(centro.x, ALTURA_MESA, centro.z).addScaledVector(arriba, -hh * 0.24);
    return { objetivo, quat: base.quat, w: hw, h: hh };
  }
  function poseMesaDesde(n) {
    const tap = modelo.getObjectByName(`Tapete_${n}`) || tapete1;
    const g = new THREE.Matrix4().extractRotation(tap.matrixWorld.clone().multiply(tapete1.matrixWorld.clone().invert()));
    const p = poseDe(camCenital, g);
    p.w = p.h = 1.32;
    return p;
  }
  function animarPose(hasta, duracion) {
    const desde = copiar(pose);
    return animar(duracion, (t) => {
      const k = suave(t);
      pose.objetivo.lerpVectors(desde.objetivo, hasta.objetivo, k);
      pose.quat.slerpQuaternions(desde.quat, hasta.quat, k);
      pose.w = THREE.MathUtils.lerp(desde.w, hasta.w, k);
      pose.h = THREE.MathUtils.lerp(desde.h, hasta.h, k);
    });
  }
  // La cámara vuelve a la mesa completa, gira "hacia la derecha" hasta la estación siguiente
  // y se acerca a su collage
  async function irACollage(n) {
    presentando = true;
    trabajo = null;
    enEstacion = false;
    Object.assign(zoom, { k: 1, ox: 0, oy: 0 });
    contenedor.classList.remove("en-estacion", "acercado");
    // la pose actual (con lo que se veía) pasa a ser la pose base, para que no haya saltos
    pose = copiar(poseActualVista());
    await animarPose(poseMesaDesde(n), 1.3);
    await animarPose(poseHoja(n), 1.3);
  }
  function poseActualVista() {
    return { objetivo: camera.position.clone().setY(ALTURA_MESA), quat: camera.quaternion.clone(),
      w: (camera.position.y - ALTURA_MESA) * tanMedio * camera.aspect, h: (camera.position.y - ALTURA_MESA) * tanMedio };
  }

  // Arma en cada estación el collage pegado de su jugador (solo las piezas pegadas, con sus cortes).
  // La estación propia ya tiene sus piezas: ahí solo se ocultan las que no se pegaron.
  async function mostrarCollages(collages, urlFoto, miEstacion) {
    const cargador = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: "none" });
    const imagenes = new Map();
    const fuenteDe = async (f, ancho, alto) => {
      if (f.tipo === "foto") {
        if (!imagenes.has(f.id)) imagenes.set(f.id, cargador.loadAsync(urlFoto(f.id)).then((img) => fotoConBorde(img).lienzo));
        return imagenes.get(f.id);
      }
      const cart = modelo.getObjectByName(`Cartulina_${f.color[0].toUpperCase() + f.color.slice(1)}_1`);
      return lienzoDeCartulina(cart.material, ancho / alto);
    };
    // En todas las estaciones menos la propia se retiran las fotos, cartulinas y hojas sueltas
    // (también en las estaciones sin jugador): en la presentación solo se ven los collages
    for (let n = 1; n <= 4; n++) {
      // las herramientas (bisturí y pegastic) no se muestran al calificar, en ninguna estación
      modelo.getObjectByName(`Tapete_${n}`)?.children.forEach((o) => {
        if (/^(Bisturi_|Pegastic_)/.test(o.name)) o.visible = false;
      });
      if (n === miEstacion) continue;
      modelo.getObjectByName(`Tapete_${n}`)?.children.forEach((o) => {
        if (/^(Foto_|Cartulina_|Formato_)/.test(o.name)) o.visible = false;
      });
    }
    for (const c of collages) {
      if (!c.estacion || c.estacion === miEstacion) continue;
      const tap = modelo.getObjectByName(`Tapete_${c.estacion}`);
      if (!tap) continue;
      // Retirar lo que no forma parte del collage (fotos, cartulinas y hojas de formato sueltas)
      tap.children.forEach((o) => {
        if (/^(Foto_|Cartulina_|Formato_)/.test(o.name)) o.visible = false;
      });
      const hoja = modelo.getObjectByName(`Hoja_Tapete_E${c.estacion}`);
      if (c.formato) {
        hoja.geometry.computeBoundingBox();
        const cb = hoja.geometry.boundingBox;
        const [w, h] = MEDIDAS_HOJA[c.formato];
        hoja.scale.set(w / (cb.max.x - cb.min.x), 1, h / (cb.max.z - cb.min.z));
        hoja.visible = true;
      }
      const piezas = [...c.piezas].sort((a, b) => a.orden - b.orden);
      for (const [i, d] of piezas.entries()) {
        let origen = await fuenteDe(d.fuente, d.ancho, d.alto);
        if (d.espejo) origen = espejar(origen);
        const lienzo = document.createElement("canvas");
        lienzo.width = origen.width; lienzo.height = origen.height;
        recortar(lienzo.getContext("2d"), origen, d.ops);
        const tex = new THREE.CanvasTexture(lienzo);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = false;
        const geo = new THREE.PlaneGeometry(d.ancho, d.alto);
        geo.rotateX(-Math.PI / 2);
        const pos = geo.attributes.position, uv = geo.attributes.uv;
        for (let k = 0; k < pos.count; k++) uv.setXY(k, pos.getX(k) / d.ancho + 0.5, pos.getZ(k) / d.alto + 0.5);
        const malla = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.5, roughness: 0.45, side: THREE.DoubleSide }));
        // posición y giro guardados respecto a la hoja
        malla.position.set(hoja.position.x + d.x, 0.006 + i * 0.0006, hoja.position.z + d.z);
        malla.rotation.y = d.giro + hoja.rotation.y;
        malla.renderOrder = 1000 + i;
        tap.add(malla);
      }
      // trazos del marcador, encima de las piezas
      if (c.trazos?.length && c.formato) {
        const [w, h] = MEDIDAS_HOJA[c.formato];
        const tinta = planoTinta(w, h);
        tinta.dibujar(c.trazos);
        tinta.malla.position.set(hoja.position.x, 0.007 + piezas.length * 0.0006, hoja.position.z);
        tinta.malla.rotation.y = hoja.rotation.y;
        tap.add(tinta.malla);
      }
    }
  }

  // Dibuja un collage como imagen plana: la hoja (con su formato) y sus piezas pegadas, recortadas.
  // Sirve para colgarlo en la pared de la exposición final.
  async function imagenCollage(c, urlFoto) {
    const [wHoja, hHoja] = MEDIDAS_HOJA[c.formato] || MEDIDAS_HOJA.cuadrado;
    const PX = 2600;                                  // píxeles por metro (≈ 880 px de ancho en horizontal)
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(wHoja * PX);
    lienzo.height = Math.round(hHoja * PX);
    const g = lienzo.getContext("2d");
    g.fillStyle = "#f4f3ef";                          // papel blanco
    g.fillRect(0, 0, lienzo.width, lienzo.height);
    // pliegues en cruz, como la hoja doblada en cuatro
    g.strokeStyle = "rgba(0,0,0,0.05)";
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(lienzo.width / 2, 0); g.lineTo(lienzo.width / 2, lienzo.height);
    g.moveTo(0, lienzo.height / 2); g.lineTo(lienzo.width, lienzo.height / 2); g.stroke();
    const cargador = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: "none" });
    for (const d of [...(c.piezas || [])].sort((a, b) => a.orden - b.orden)) {
      let origen;
      if (d.fuente.tipo === "foto") origen = fotoConBorde(await cargador.loadAsync(urlFoto(d.fuente.id))).lienzo;
      else {
        const cart = modelo.getObjectByName(`Cartulina_${d.fuente.color[0].toUpperCase() + d.fuente.color.slice(1)}_1`);
        origen = lienzoDeCartulina(cart.material, d.ancho / d.alto);
      }
      if (d.espejo) origen = espejar(origen);
      const pieza = document.createElement("canvas");
      pieza.width = origen.width; pieza.height = origen.height;
      recortar(pieza.getContext("2d"), origen, d.ops);
      g.save();
      g.translate((d.x + wHoja / 2) * PX, (d.z + hHoja / 2) * PX);
      g.rotate(-d.giro);                              // en la mesa, giro positivo = contra el reloj visto desde arriba
      g.shadowColor = "rgba(0,0,0,0.18)";
      g.shadowBlur = 6;
      g.drawImage(pieza, (-d.ancho / 2) * PX, (-d.alto / 2) * PX, d.ancho * PX, d.alto * PX);
      g.restore();
    }
    dibujarTrazos(g, c.trazos, wHoja, hHoja, PX);      // marcador encima de todo
    return lienzo;
  }

  // La bomba grande del centro solo se usa en la animación inicial
  let presentando = false;          // ya empezó la votación: la intro no debe volver a la estación
  function quedarseEnEstacion() {
    if (presentando) return;
    pose = copiar(pose1);
    enEstacion = true;
    bomba.visible = false;
    sombra.visible = false;
    contenedor.classList.add("en-estacion");
  }

  // ---------- Fotos del archivo compartido ----------
  // Cada foto se dibuja con su borde blanco y la proporción de la imagen que subió el jugador.
  // Las casillas que sobran (con menos de 4 jugadores hay menos de 12 fotos) se ocultan.
  const LADO_FOTO = 0.14;            // lado más largo de una foto en la mesa: 14 cm (pedido del autor: se veían pequeñas en la hoja)
  const ESCALA_CASILLA = LADO_FOTO / 0.09;   // las casillas del modelo miden 9 cm
  const casillasFoto = {};           // "01" -> [Foto_01_E1, Foto_01_E2, ...]
  modelo.traverse((o) => {
    const m = /^Foto_(\d\d)_E\d$/.exec(o.name);
    if (m) (casillasFoto[m[1]] ??= []).push(o);
  });
  async function ponerFotos(urls) {
    const cargador = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: "none" });
    const fotos = [];
    for (const [num, objs] of Object.entries(casillasFoto)) {
      const url = urls[Number(num) - 1];
      if (!url) { objs.forEach((o) => { o.visible = false; }); continue; }
      const img = await cargador.loadAsync(url);
      const { textura, lienzo, ancho, alto } = fotoConBorde(img);
      fotos.push({ num, url, lienzo, ancho: ancho * LADO_FOTO, alto: alto * LADO_FOTO,
        casilla: objs.find((o) => o.parent === tapeteN) });
      const material = objs[0].material.clone();
      material.map = textura;
      material.needsUpdate = true;
      // La casilla es un cuadrado de 9 cm: se ajusta a la proporción de la foto
      objs.forEach((o) => { o.material = material; o.scale.set(ancho * ESCALA_CASILLA, 1, alto * ESCALA_CASILLA); o.visible = true; });
    }
    return fotos;
  }

  // ---------- Formato de papel ----------
  const MEDIDAS_HOJA = { vertical: [0.22, 0.28], horizontal: [0.34, 0.225], cuadrado: [0.26, 0.26] };
  const hojasFormato = {
    vertical: modelo.getObjectByName(`Formato_Vertical_E${estacion}`),
    horizontal: modelo.getObjectByName(`Formato_Horizontal_E${estacion}`),
    cuadrado: modelo.getObjectByName(`Formato_Cuadrado_E${estacion}`),
  };
  const hojaTapete = modelo.getObjectByName(`Hoja_Tapete_E${estacion}`);
  hojaTapete.geometry.computeBoundingBox();
  const cajaHoja = hojaTapete.geometry.boundingBox;
  let alElegirFormato = null;          // función que avisa a la pantalla cuando se toca una hoja
  let formatoResaltado = null;

  // Resaltar una hoja: se levanta un poco y se aclara
  const materialesHoja = new Map();
  // las luces también alumbran la capa de las hojas (si no, se verían grises encima del velo)
  scene.traverse((o) => { if (o.isLight) o.layers.enable(CAPA_HOJAS); });
  for (const [nombre, hoja] of Object.entries(hojasFormato)) {
    hoja.layers.enable(CAPA_HOJAS);
    hoja.material = hoja.material.clone();
    hoja.userData.y = hoja.position.y;
    materialesHoja.set(hoja, nombre);
  }
  function resaltar(nombre) {
    formatoResaltado = nombre;
    for (const [n, hoja] of Object.entries(hojasFormato)) {
      const si = n === nombre;
      hoja.position.y = hoja.userData.y + (si ? 0.012 : 0);
      hoja.material.emissive = new THREE.Color(si ? 0x2a4fd1 : 0x000000);
      hoja.material.emissiveIntensity = si ? 0.35 : 0;
    }
  }

  const raycaster = new THREE.Raycaster();
  const puntero = new THREE.Vector2();
  function hojaBajo(evento) {
    const r = canvas.getBoundingClientRect();
    puntero.set(((evento.clientX - r.left) / r.width) * 2 - 1, -((evento.clientY - r.top) / r.height) * 2 + 1);
    camera.layers.set(0);
    raycaster.setFromCamera(puntero, camera);
    const golpe = raycaster.intersectObjects(Object.values(hojasFormato), false)[0];
    return golpe ? materialesHoja.get(golpe.object) : null;
  }
  canvas.addEventListener("pointermove", (e) => {
    if (alElegirFormato) canvas.style.cursor = hojaBajo(e) ? "pointer" : "";
  });
  canvas.addEventListener("click", (e) => {
    if (!alElegirFormato) return;
    const nombre = hojaBajo(e);
    if (nombre) { sonido.papel(); alElegirFormato(nombre); }
  });

  let formatoPuesto = null;
  function ponerHojaEnTapete(nombre) {
    formatoPuesto = nombre;
    const [w, h] = MEDIDAS_HOJA[nombre];
    hojaTapete.scale.set(w / (cajaHoja.max.x - cajaHoja.min.x), 1, h / (cajaHoja.max.z - cajaHoja.min.z));
    hojaTapete.visible = true;
    // La hoja elegida "pasa" al tapete; las otras dos ya no sirven y se retiran
    for (const h of Object.values(hojasFormato)) h.visible = false;
    resaltar(null);
    alElegirFormato = null;
    contenedor.classList.remove("eligiendo-formato");
    canvas.style.cursor = "";
  }

  // ---------- Lo que usa la pantalla ----------
  return {
    ponerTiempo(ms) { pantalla.dibujar(ms); },
    ponerFotos,
    // Mientras no haya formato, tocar una hoja llama a "funcion(nombre)"
    esperarFormato(funcion) {
      alElegirFormato = funcion;
      contenedor.classList.toggle("eligiendo-formato", !!funcion);
    },
    resaltarFormato: resaltar,
    ponerHojaEnTapete,
    // Presentación de los collages
    mostrarCollages,
    imagenCollage,
    // Para la revancha: detener y retirar la mesa
    destruir() {
      renderer.setAnimationLoop(null);
      renderer.dispose();
      canvas.remove();
      pantalla.lienzo.remove();
      contenedor.classList.remove("en-estacion", "acercado", "exploto");
    },
    irACollage,
    // Acercamiento dentro de la estación
    acercarA, alejar, escalarEn, desplazarVista,
    acercado: () => zoom.k > 1.02,
    // Vista de trabajo centrada en la hoja (a pantalla completa)
    async entrarTrabajo() {
      if (trabajo) return;
      Object.assign(zoom, { k: 1, ox: 0, oy: 0 });
      hojaTapete.updateMatrixWorld(true);
      const centro = hojaTapete.getWorldPosition(new THREE.Vector3());
      trabajo = { objetivo: new THREE.Vector3(centro.x, ALTURA_MESA, centro.z), k: 0 };
      await animar(0.9, (t) => { trabajo.k = suave(t); });
    },
    marcoTrabajo,
    enTrabajo: () => !!trabajo,
    camara: () => camera,
    encima(funcion) { dibujarEncima = funcion; },
    animar,
    // Para el módulo de la estación (piezas, bisturí y pegastic)
    escena: scene,
    lienzo: canvas,
    tapete: tapeteN,
    hoja: hojaTapete,
    formato: () => formatoPuesto,
    eligiendoFormato: () => !!alElegirFormato,
    // Rayo desde la cámara por el punto tocado (solo capa 0: lo que se ve en la estación)
    rayo(evento) {
      const r = canvas.getBoundingClientRect();
      puntero.set(((evento.clientX - r.left) / r.width) * 2 - 1, -((evento.clientY - r.top) / r.height) * 2 + 1);
      camera.layers.set(0);
      raycaster.layers.set(0);
      raycaster.setFromCamera(puntero, camera);
      return raycaster;
    },

    // Animación inicial: mesa completa (0.5x), la bomba cae al centro y la cámara se acerca a la estación (1x)
    async intro({ animada = true } = {}) {
      if (!animada) return quedarseEnEstacion();

      // 0. Vuelta alrededor de la mesa en perspectiva, para mostrar que es un objeto real,
      //    y luego la cámara sube hasta la vista cenital (0.5x)
      bomba.visible = false;
      sombra.visible = false;
      await vueltaInicial();
      bomba.visible = true;
      sombra.visible = true;

      // 1. La bomba cae desde arriba; su sombra crece y se oscurece mientras se acerca a la mesa
      bomba.position.y = yBomba + ALTURA_CAIDA;
      sombra.material.opacity = 0;
      await esperar(0.3);
      await animar(0.62, (t) => {
        const k = t * t;                                  // cae acelerando, como con gravedad
        bomba.position.y = yBomba + ALTURA_CAIDA * (1 - k);
        sombra.material.opacity = 0.55 * k;
        sombra.scale.setScalar(1.6 - 0.6 * k);
      });
      // 2. Golpe: se aplasta un poco, rebota y la mesa tiembla
      sonido.golpeMesa();
      sacudir(0.035, 0.5);
      await animar(0.45, (t) => {
        const golpe = Math.sin(t * Math.PI * 2.5) * Math.exp(-5 * t);
        bomba.scale.set(1 + 0.14 * golpe, 1 - 0.2 * golpe, 1 + 0.14 * golpe);
        bomba.position.y = yBomba + Math.max(0, Math.sin(t * Math.PI) * 0.05 * (1 - t));
      });
      bomba.scale.set(1, 1, 1);
      bomba.position.y = yBomba;
      await esperar(1.4);

      // 3. Acercamiento a la estación del jugador
      const desde = copiar(pose);
      await animar(1.6, (t) => {
        const k = suave(t);
        pose.objetivo.lerpVectors(desde.objetivo, pose1.objetivo, k);
        pose.quat.slerpQuaternions(desde.quat, pose1.quat, k);
        pose.w = THREE.MathUtils.lerp(desde.w, pose1.w, k);
        pose.h = THREE.MathUtils.lerp(desde.h, pose1.h, k);
      });
      quedarseEnEstacion();
    },

    async explotar() {
      sonido.explosion();
      contenedor.classList.add("exploto");
      await sacudir(0.05, 1.3);
    },
  };
}

// Entorno para los reflejos: un taller gris oscuro con una luz grande encima (como el softbox de
// Blender) que se va apagando hacia los bordes. Con la cámara en perspectiva, cada zona de la mesa
// refleja una parte distinta de esa luz: así se ve metal y no pintura gris.
function crearTaller() {
  const taller = new THREE.Scene();
  taller.add(new THREE.Mesh(
    new THREE.SphereGeometry(12, 32, 16),
    new THREE.MeshBasicMaterial({ color: 0x1f2024, side: THREE.BackSide })));

  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 256;
  const g = lienzo.getContext("2d");
  const grad = g.createRadialGradient(100, 110, 10, 128, 128, 128);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.3, "#8a9099");
  grad.addColorStop(0.7, "#5a5f68");
  grad.addColorStop(1, "#3a3d43");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const luzTecho = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 18),      // grande: también cubre lo que refleja la mesa lejos de la cámara
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(lienzo), color: new THREE.Color(0.7, 0.72, 0.78) }));
  luzTecho.position.set(0.4, 5, -0.3);
  luzTecho.rotation.x = Math.PI / 2;             // mirando hacia abajo
  taller.add(luzTecho);

  // Tubos de luz a los lados, para el brillo de los bordes
  const tubo = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4.2, 4.8) });
  for (const [x, z, ry] of [[-7, 0, Math.PI / 2], [7, 0, -Math.PI / 2]]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(8, 0.5), tubo);
    panel.position.set(x, 3.5, z);
    panel.rotation.y = ry;
    taller.add(panel);
  }
  return taller;
}

// Foto impresa: la imagen con un borde blanco, conservando su proporción
function fotoConBorde(img) {
  const LADO = 768, BORDE = 0.05;                     // borde: 5 % del lado más largo
  const ratio = img.width / img.height;
  const w = ratio >= 1 ? LADO : Math.round(LADO * ratio);
  const h = ratio >= 1 ? Math.round(LADO / ratio) : LADO;
  const lienzo = document.createElement("canvas");
  lienzo.width = w; lienzo.height = h;
  const g = lienzo.getContext("2d");
  const b = Math.round(LADO * BORDE);
  g.fillStyle = "#f6f4ef";
  g.fillRect(0, 0, w, h);
  g.drawImage(img, b, b, w - 2 * b, h - 2 * b);
  const textura = new THREE.CanvasTexture(lienzo);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.flipY = false;                               // misma orientación que las imágenes del .glb
  textura.anisotropy = 4;
  return { textura, lienzo, ancho: w / LADO, alto: h / LADO };
}

// Borde blanco fino en cada corte: el alma del papel fotográfico que se ve al cortarlo
export function bordePapel(g, ops, W, H) {
  if (!ops.length) return;
  g.globalCompositeOperation = "source-atop";          // solo pinta donde todavía hay papel
  g.lineJoin = "round";
  const base = Math.max(W, H);
  for (const op of ops) {
    g.beginPath();
    op.poli.forEach(([u, v], i) => (i ? g.lineTo(u * W, v * H) : g.moveTo(u * W, v * H)));
    g.closePath();
    if (op.rasgado) {
      // papel rasgado: una franja blanca ancha e irregular (las fibras del papel), con capas corridas
      const fibras = (dx, dy, ancho, alfa) => {
        g.save(); g.translate(dx, dy);
        g.strokeStyle = `rgba(250, 248, 242, ${alfa})`;
        g.lineWidth = ancho;
        g.stroke();
        g.restore();
      };
      const a = Math.max(2, base * 0.006);
      fibras(a, -a * 0.6, Math.max(6, base * 0.034), 0.35);
      fibras(-a * 0.8, a, Math.max(5, base * 0.024), 0.5);
      fibras(0, 0, Math.max(3, base * 0.014), 0.95);
    } else {
      g.strokeStyle = "rgba(252, 250, 244, 0.92)";
      g.lineWidth = Math.max(2, base * 0.007);
      g.stroke();
    }
  }
  g.globalCompositeOperation = "source-over";
}

// Capa de tinta del marcador: un plano del tamaño de la hoja con los trazos dibujados
export function planoTinta(wHoja, hHoja) {
  const PX = 2400;
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(wHoja * PX); lienzo.height = Math.round(hHoja * PX);
  const g = lienzo.getContext("2d");
  const tex = new THREE.CanvasTexture(lienzo);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(wHoja, hHoja);
  geo.rotateX(-Math.PI / 2);
  const malla = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }));
  malla.renderOrder = 3000;
  return {
    malla,
    dibujar(trazos) { g.clearRect(0, 0, lienzo.width, lienzo.height); dibujarTrazos(g, trazos, wHoja, hHoja, PX); tex.needsUpdate = true; },
  };
}

// Imagen volteada (espejo horizontal), para las piezas que el jugador volteó
export function espejar(imagen) {
  const c = document.createElement("canvas");
  c.width = imagen.width; c.height = imagen.height;
  const g = c.getContext("2d");
  g.translate(c.width, 0); g.scale(-1, 1);
  g.drawImage(imagen, 0, 0);
  return c;
}

// Trazos del marcador sobre la hoja (en metros, desde el centro de la hoja), dibujados en un lienzo
export function dibujarTrazos(g, trazos, wHoja, hHoja, PX) {
  g.save();
  g.strokeStyle = "#111112";
  g.lineCap = g.lineJoin = "round";
  for (const t of trazos || []) {
    if (!t.puntos?.length) continue;
    g.lineWidth = (t.grosor || 0.005) * PX;
    g.beginPath();
    t.puntos.forEach(([x, z], i) => {
      const px = (x + wHoja / 2) * PX, py = (z + hHoja / 2) * PX;
      if (i) g.lineTo(px, py); else { g.moveTo(px, py); g.lineTo(px + 0.01, py); }
    });
    g.stroke();
  }
  g.restore();
}

// Recorta una imagen con los cortes de una pieza (lo mismo que hace estacion.js)
function recortar(g, origen, ops) {
  const W = g.canvas.width, H = g.canvas.height;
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

// Imagen de una cartulina con su proporción (su textura del modelo)
function lienzoDeCartulina(material, proporcion) {
  const c = document.createElement("canvas");
  c.width = 768;
  c.height = Math.round(768 / proporcion);
  const g = c.getContext("2d");
  if (material.map?.image) g.drawImage(material.map.image, 0, 0, c.width, c.height);
  else { g.fillStyle = `#${material.color.getHexString()}`; g.fillRect(0, 0, c.width, c.height); }
  return c;
}

// Sombra suave y redonda bajo la bomba (para que se note la caída)
function crearSombra(caja) {
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 128;
  const g = lienzo.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(0,0,0,0.9)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const lado = Math.max(caja.max.x - caja.min.x, caja.max.z - caja.min.z) * 1.4;
  const sombra = new THREE.Mesh(
    new THREE.PlaneGeometry(lado, lado),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(lienzo), transparent: true, opacity: 0.55, depthWrite: false }));
  sombra.rotation.x = -Math.PI / 2;
  sombra.position.set((caja.min.x + caja.max.x) / 2, caja.min.y + 0.002, (caja.min.z + caja.max.z) / 2);
  return sombra;
}

// Pantalla de 7 segmentos dibujada en un lienzo (misma disposición que bomba_pantalla.png).
// Sirve a la vez de textura de la bomba y de cronómetro en la esquina.
function crearPantalla() {
  const W = 1000, H = 560;
  const lienzo = document.createElement("canvas");
  lienzo.width = W; lienzo.height = H;
  lienzo.setAttribute("aria-hidden", "true");
  const g = lienzo.getContext("2d");
  const textura = new THREE.CanvasTexture(lienzo);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.flipY = false;                 // misma orientación que la imagen del .glb

  // Segmentos: a arriba, b arriba-der, c abajo-der, d abajo, e abajo-izq, f arriba-izq, g centro
  const DIGITOS = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];
  const ANCHO = 150, ALTO = 380, GROSOR = 26, Y0 = 90, INCLINA = 0.06;

  function segmento(cx, letra) {
    const x0 = cx - ANCHO / 2, x1 = cx + ANCHO / 2, y0 = Y0, ym = Y0 + ALTO / 2, y1 = Y0 + ALTO, t = GROSOR;
    const p = {
      a: [[x0 + t, y0], [x1 - t, y0], [x1 - 2 * t, y0 + t], [x0 + 2 * t, y0 + t]],
      d: [[x0 + 2 * t, y1 - t], [x1 - 2 * t, y1 - t], [x1 - t, y1], [x0 + t, y1]],
      g: [[x0 + t, ym], [x0 + 2 * t, ym - t / 2], [x1 - 2 * t, ym - t / 2], [x1 - t, ym], [x1 - 2 * t, ym + t / 2], [x0 + 2 * t, ym + t / 2]],
      f: [[x0, y0 + t], [x0 + t, y0 + 2 * t], [x0 + t, ym - t], [x0, ym - t / 2]],
      e: [[x0, ym + t / 2], [x0 + t, ym + t], [x0 + t, y1 - 2 * t], [x0, y1 - t]],
      b: [[x1, y0 + t], [x1, ym - t / 2], [x1 - t, ym - t], [x1 - t, y0 + 2 * t]],
      c: [[x1, ym + t / 2], [x1, y1 - t], [x1 - t, y1 - 2 * t], [x1 - t, ym + t]],
    }[letra];
    g.beginPath();
    p.forEach(([x, y], i) => {
      const xi = x + (ym - y) * INCLINA;      // leve inclinación, como en el diseño
      i ? g.lineTo(xi, y) : g.moveTo(xi, y);
    });
    g.closePath();
    g.fill();
  }

  function digito(cx, n) {
    for (const letra of "abcdefg") {
      const encendido = DIGITOS[n].includes(letra);
      g.fillStyle = encendido ? "#ff3a22" : "#3a0f0b";
      g.shadowColor = encendido ? "rgba(255, 60, 30, 0.9)" : "transparent";
      g.shadowBlur = encendido ? 18 : 0;
      segmento(cx, letra);
    }
  }

  let ultimo = null;
  function dibujar(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s === ultimo) return;
    ultimo = s;
    const min = Math.floor(s / 60), seg = s % 60;
    g.shadowBlur = 0;
    g.fillStyle = "#140808";
    g.fillRect(0, 0, W, H);
    [Math.floor(min / 10), min % 10, Math.floor(seg / 10), seg % 10].forEach((d, i) => digito([185, 385, 655, 855][i], d));
    g.fillStyle = "#ff3a22"; g.shadowColor = "rgba(255, 60, 30, 0.9)"; g.shadowBlur = 18;
    for (const y of [210, 350]) { g.beginPath(); g.arc(485, y, 22, 0, Math.PI * 2); g.fill(); }
    textura.needsUpdate = true;
  }
  dibujar(3 * 60 * 1000);
  return { lienzo, textura, dibujar };
}
