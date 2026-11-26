// Primera versión: muestra los modelos .glb hechos en Blender,
// con luz, rotación lenta y cámara que se mueve con el mouse.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { corregirMetales } from "/materiales.js";

const canvas = document.getElementById("escena");
const estado = document.getElementById("estado");

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1c1c1e);

// Un "cuarto" virtual para que los metales tengan algo que reflejar
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const sol = new THREE.DirectionalLight(0xffffff, 1.5);
sol.position.set(3, 6, 4);
scene.add(sol);

const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.autoRotate = true;        // rotación lenta
controls.autoRotateSpeed = 0.6;

const loader = new GLTFLoader();
let actual = null;

async function mostrar(nombre) {
  estado.textContent = "Cargando…";
  const gltf = await loader.loadAsync(`/assets/${nombre}.glb`);
  if (actual) scene.remove(actual);
  actual = gltf.scene;
  corregirMetales(actual);

  // La hoja del tapete empieza oculta hasta que se elija un formato
  actual.traverse((o) => {
    if (o.name.startsWith("Hoja_Tapete")) o.visible = false;
  });

  scene.add(actual);
  encuadrar(actual);
  estado.textContent = `${nombre}.glb`;
}

// Pone la cámara a una distancia que deja ver todo el modelo
function encuadrar(objeto) {
  const caja = new THREE.Box3().setFromObject(objeto);
  const centro = caja.getCenter(new THREE.Vector3());
  const radio = caja.getSize(new THREE.Vector3()).length() / 2;
  const distancia = radio / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2));
  camera.position.copy(centro).add(new THREE.Vector3(0.6, 0.5, 0.8).normalize().multiplyScalar(distancia));
  camera.near = distancia / 100;
  camera.far = distancia * 10;
  camera.updateProjectionMatrix();
  controls.target.copy(centro);
  controls.update();
}

document.querySelectorAll(".modelos button").forEach((boton) => {
  boton.addEventListener("click", () => {
    document.querySelector(".modelos .activo")?.classList.remove("activo");
    boton.classList.add("activo");
    mostrar(boton.dataset.modelo).catch(mostrarError);
  });
});

function mostrarError(err) {
  console.error(err);
  estado.textContent = "No se pudo cargar el modelo";
}

function ajustarTamano() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", ajustarTamano);
ajustarTamano();

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

mostrar("mesa").catch(mostrarError);
