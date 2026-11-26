// Arreglo de los materiales exportados desde Blender.
// Al exportar, Blender guardó la imagen de rugosidad también como mapa de "metalicidad"
// (en glTF van juntas en una sola imagen). Como esas imágenes son oscuras, los metales
// quedaban casi sin metal y se veían blancos. Aquí se deja solo la rugosidad.
export function corregirMetales(modelo) {
  modelo.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (m.metalnessMap && m.metalnessMap === m.roughnessMap) {
        m.metalnessMap = null;
        m.needsUpdate = true;
      }
    }
  });
}
