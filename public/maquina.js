// Pantalla de la máquina de temáticas: vista cenital sobre fondo blanco.
// El anfitrión presiona el botón rojo y sale la tarjeta por la ranura.
import * as THREE from "three";
import { sonido } from "/sonidos.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { corregirMetales } from "/materiales.js";

const DURACION_TARJETA = 2.8;   // segundos que tarda en salir (lento, para que se vea)
const PAUSA_ANTES = 0.35;       // la máquina "piensa" un momento antes de expulsarla
const VIBRACION = 0.0008;       // metros que tiembla la máquina mientras la expulsa
const HUNDIDO_BOTON = 0.008;    // metros que baja el botón al presionarlo

export async function crearMaquina(contenedor, { alPresionar }) {
  const canvas = document.createElement("canvas");
  canvas.className = "lienzo-maquina";
  contenedor.prepend(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;   // sombras suaves y difusas

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.8;

  // Luz desde arriba, un poco ladeada, para que la máquina proyecte sombra sobre el blanco
  const luz = new THREE.DirectionalLight(0xffffff, 1.6);
  luz.position.set(-0.12, 1.2, -0.18);
  luz.castShadow = true;
  luz.shadow.mapSize.set(1024, 1024);
  luz.shadow.radius = 18;
  luz.shadow.blurSamples = 24;
  Object.assign(luz.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 0.1, far: 3 });
  scene.add(luz);

  const piso = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShadowMaterial({ opacity: 0.22 }));
  piso.rotation.x = -Math.PI / 2;
  piso.receiveShadow = true;
  scene.add(piso);

  // Cámara cenital: mira hacia abajo, con la ranura de la máquina hacia la parte baja de la pantalla
  const camera = new THREE.OrthographicCamera();
  camera.up.set(0, 0, -1);
  camera.position.set(0, 3, 0);
  camera.lookAt(0, 0, 0);

  const [gltf, tapa] = await Promise.all([
    new GLTFLoader().loadAsync("/assets/maquina.glb"),
    new THREE.TextureLoader().loadAsync("/assets/boton_tapa.jpg"),
  ]);
  const modelo = gltf.scene;
  corregirMetales(modelo);
  // La tapa amarilla dice "PRESIONA EL BOTÓN" (misma letra que tenía "EMERGENCY STOP")
  tapa.colorSpace = THREE.SRGBColorSpace;
  tapa.flipY = false;
  modelo.traverse((o) => {
    if (o.isMesh && o.material?.name === "Boton_Tapa") {
      tapa.anisotropy = 8;
      o.material = o.material.clone();
      o.material.map = tapa;
      o.material.needsUpdate = true;
    }
  });
  modelo.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(modelo);

  // Piezas que se mueven
  const tarjeta = modelo.getObjectByName("Tarjeta_Tematica");
  const botones = [];          // el hongo rojo: es lo que se hunde y brilla
  const zonaBoton = [];        // todo el botón (hongo, tapa y caja amarilla): es lo que se puede tocar
  modelo.traverse((o) => {
    if (!o.isMesh) return;
    const nombre = o.material?.name || "";
    if (nombre === "Boton_Rojo") botones.push(o);
    if (nombre.startsWith("Boton_")) zonaBoton.push(o);
  });
  const botonY = botones.map((b) => b.position.y);
  // Material propio del hongo para poder hacerlo brillar sin afectar otras piezas
  botones.forEach((b) => { b.material = b.material.clone(); b.material.emissive = new THREE.Color(0xff2a00); b.material.emissiveIntensity = 0; });
  const iluminar = (si) => botones.forEach((b) => { b.material.emissiveIntensity = si ? 0.35 : 0; });

  // La tarjeta empieza escondida dentro de la máquina
  const cajaTarjeta = new THREE.Box3().setFromObject(tarjeta);
  const largoTarjeta = cajaTarjeta.max.z - cajaTarjeta.min.z;
  const tarjetaFuera = tarjeta.position.clone();
  const tarjetaDentro = tarjetaFuera.clone().add(new THREE.Vector3(0, 0, -largoTarjeta * 1.02));
  tarjeta.position.copy(tarjetaDentro);
  tarjeta.visible = false;

  // Encuadre: la máquina y la tarjeta ya afuera, con margen
  const caja = new THREE.Box3().setFromObject(modelo).union(cajaTarjeta);
  const centro = caja.getCenter(new THREE.Vector3());
  const ancho = caja.max.x - caja.min.x, alto = caja.max.z - caja.min.z;
  camera.position.set(centro.x, 3, centro.z);
  camera.lookAt(centro.x, 0, centro.z);

  function ajustar() {
    const w = contenedor.clientWidth, h = contenedor.clientHeight;
    renderer.setSize(w, h, false);
    const margen = 1.35;
    const escala = Math.max((ancho * margen) / w, (alto * margen) / h);
    camera.left = (-w / 2) * escala; camera.right = (w / 2) * escala;
    camera.top = (h / 2) * escala; camera.bottom = (-h / 2) * escala;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(ajustar).observe(contenedor);
  ajustar();

  // ---- Interacción: clic o toque sobre el botón rojo ----
  let puedePresionar = false;
  const raycaster = new THREE.Raycaster();
  const puntero = new THREE.Vector2();

  function sobreBoton(evento) {
    const r = canvas.getBoundingClientRect();
    puntero.set(((evento.clientX - r.left) / r.width) * 2 - 1, -((evento.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(puntero, camera);
    return raycaster.intersectObjects(zonaBoton, false).length > 0;
  }
  canvas.addEventListener("pointermove", (e) => {
    const encima = puedePresionar && sobreBoton(e);
    canvas.style.cursor = encima ? "pointer" : "";
    iluminar(encima);
  });
  canvas.addEventListener("pointerleave", () => iluminar(false));
  canvas.addEventListener("click", (e) => { if (puedePresionar && sobreBoton(e)) presionar(); });

  function presionar() {
    sonido.botonMaquina();
    puedePresionar = false;
    canvas.style.cursor = "";
    iluminar(false);
    animar(0.25, (t) => {
      const baja = Math.sin(t * Math.PI) * HUNDIDO_BOTON;
      botones.forEach((b, i) => { b.position.y = botonY[i] - baja; });
    });
    alPresionar();
  }

  // ---- Animaciones simples ----
  const animaciones = new Set();
  function animar(duracion, paso) {
    // el tiempo empieza a contar en el primer cuadro dibujado, no antes
    return new Promise((fin) => animaciones.add({ inicio: null, duracion: duracion * 1000, paso, fin }));
  }
  const esperar = (s) => new Promise((r) => setTimeout(r, s * 1000));
  // Arranca y frena suave; las ondulaciones dan un avance mecánico, como una impresora de tickets
  const salida = (t) => {
    const base = 0.5 - Math.cos(Math.PI * t) / 2;
    return Math.min(1, Math.max(0, base + 0.012 * Math.sin(t * Math.PI * 2 * 7) * Math.sin(Math.PI * t)));
  };
  // Si la pestaña está escondida, el navegador pausa las animaciones: esperar a que se vea
  const visible = () => document.hidden
    ? new Promise((r) => document.addEventListener("visibilitychange", function v() {
        if (!document.hidden) { document.removeEventListener("visibilitychange", v); r(); }
      }))
    : Promise.resolve();

  renderer.setAnimationLoop((ahora) => {
    for (const a of animaciones) {
      a.inicio ??= ahora;
      const t = Math.min(1, (ahora - a.inicio) / a.duracion);
      a.paso(t);
      if (t === 1) { animaciones.delete(a); a.fin(); }
    }
    renderer.render(scene, camera);
  });

  // ---- Lo que usa la pantalla ----
  return {
    habilitar(si) { puedePresionar = si; if (!si) iluminar(false); },
    presionarConTeclado() { if (puedePresionar) presionar(); },
    // Revancha: la tarjeta vuelve a esconderse dentro de la máquina
    reiniciar() { tarjeta.visible = false; tarjeta.position.copy(tarjetaDentro); },

    async sacarTarjeta(urlTarjeta, { animada = true } = {}) {
      const textura = await new THREE.TextureLoader().loadAsync(urlTarjeta);
      textura.colorSpace = THREE.SRGBColorSpace;
      textura.flipY = false;                    // misma orientación que en el .glb
      textura.anisotropy = renderer.capabilities.getMaxAnisotropy();
      tarjeta.material = new THREE.MeshBasicMaterial({ map: textura });   // colores exactos, sin sombras
      tarjeta.visible = true;
      if (!animada) { tarjeta.position.copy(tarjetaFuera); return; }
      await visible();
      await esperar(PAUSA_ANTES);
      const x0 = modelo.position.x;
      sonido.motorTarjeta(DURACION_TARJETA);
      await animar(DURACION_TARJETA, (t) => {
        tarjeta.position.lerpVectors(tarjetaDentro, tarjetaFuera, salida(t));
        modelo.position.x = x0 + (t < 1 ? Math.sin(t * 140) * VIBRACION : 0);
      });
    },
  };
}
