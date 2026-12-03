# Avance del proyecto

Última sesión: 25 de noviembre de 2026.

## Hecho (Momento 2: diseñar en Blender)

Archivo: `blender/escena.blend`

- Escena `Scene` (la mesa):
  - Mesa de 2,4 × 2,4 m con estructura naranja.
  - 4 estaciones según `BOCETOS-02`: tapete, bisturí, pegastic, 3 cartulinas, 12 fotos provisionales y 3 formatos de papel. La hoja del tapete está oculta.
  - Bomba en el centro de la mesa.
- Escena `Pantalla_Maquina`: la máquina de temáticas con el botón y la tarjeta, en vista cenital sobre fondo blanco.
- Escena `Pantalla_Ganador`: persiana metálica enrollable galvanizada delante de la pared blanca de exposición, vista frontal. `Persiana_Cortina` tiene el origen arriba: para subirla basta mover Z. Textura real "Corrugated Iron 02" de Poly Haven (CC0), copiada en `blender/texturas/corrugated_iron_02_*`.
- Los renders de revisión están en `renders/` y las texturas en `blender/texturas/`.

- Tarjetas de temáticas: 30 PNG en `public/assets/tarjetas/` (cian, magenta y amarillo), hechas con `blender/generar_tarjetas.py`.

- Materiales listos para la web: todos usan solo Principled BSDF + imágenes + Normal Map (regla del PDF). Ningún objeto pasa de 5.000 triángulos (el mayor: `Persiana_Cortina`, 3.748). Las imágenes calculadas están en `blender/texturas/` (`*_color`, `*_normal`, `*_rugosidad*`, `mesa_*`). Renders de control: `renders/web_*.png`.
- `Tarjeta_Tematica` tiene la proporción de las tarjetas (18 × 10,8 cm = 1182:709), con `tarjeta_01.png` de muestra.

## Exportado (`public/assets/`)

Un `.glb` por pantalla (no uno por objeto: así cada pieza conserva su nombre y su posición, y las texturas no se repiten). Texturas en JPEG.

| Archivo | Peso | Contenido |
|---|---|---|
| `mesa.glb` | 1,6 MB | Mesa, 4 estaciones (Tapete_N, Bisturi_N, Pegastic_N, Cartulina_*_N, Foto_XX_EN, Formato_*_EN, Hoja_Tapete_EN), Bomba con Bomba_Pantalla y cables. Cámaras `Camara_Cenital` y `Camara_Estacion`. |
| `maquina.glb` | 0,3 MB | Maquina, Tarjeta_Tematica, Boton_Cable. Cámara `Camara_Maquina`. |
| `persiana.glb` | 1,6 MB | Persiana_* y Pared_Exposicion. Cámara `Camara_Ganador`. |

Notas para la app (Momento 3):
- `Hoja_Tapete_E1..4` viene visible: el código la oculta hasta que se elija el formato.
- Las 4 copias de cada foto comparten material: clonar el material antes de cambiar la imagen de una sola estación.
- Tarjeta: cambiar su imagen por una tarjeta al azar con material sin sombras (MeshBasicMaterial, `flipY = false`) para que los colores salgan exactos.
- Persiana: subir `Persiana_Cortina` moviendo su posición vertical (el origen está arriba).
- Si se cambia algo en Blender, volver a exportar con `use_active_scene=True` (si no, se cuelan objetos de otras escenas).

## Momento 3: la app

Primera versión (paso 9 del PDF), probada en http://localhost:3000:
- `server.js`: Express entrega `public/` y Three.js (desde `node_modules`), Socket.IO conectado, `/api/health` → `{"ok": true}`, puerto `process.env.PORT` (3000 por defecto).
- `public/index.html`, `main.js`, `estilos.css`: muestra `mesa.glb`, `maquina.glb` y `persiana.glb` con botones, luz, rotación lenta y cámara con el mouse.
- `package.json` (script `start`) y `.gitignore` (node_modules, .env).
- Para arrancar: `npm install` (una vez) y `npm start`.

Cambio 1 — Pantalla de inicio (sección 4.1), basada en `BOCETOS-01` y las referencias de interfaz:
- `public/index.html`, `estilos.css`, `inicio.js`: logo "correpto" (recortado de BOCETOS-01, `public/img/logo-correpto.png`), fondo collage (`public/img/fondo-inicio.jpg`), modo de juego (Multijugador / ??? no disponible), jugadores (2, 3 o 4) y botón "Crear partida".
- Al crear: código de 5 letras, link `/sala/CODIGO` con botón "Copiar link" y contador "N de M jugadores" en tiempo real. Quien abre el link entra a la sala; si no existe o está llena, ve un mensaje y "Volver al inicio".
- `server.js`: salas en memoria (`sala:crear`, `sala:unirse`, `sala:estado`), valida 2–4 jugadores y sala llena.
- Tipografía de la interfaz: Inter (Google Fonts), con jerarquía de grosores (antes Arazati Codex Ariel). Logo a 240 px y opciones compactas (pedido del autor).
- Mínimo 2 jugadores, confirmado por el autor y anotado en PROYECTO.md.
- Color de selección: azul de la cartulina (#1f4fd1) con texto blanco.

Cambio 2 — Registro y sala de espera (sección 4.2):
- Registro: nombre (máx. 20) + exactamente 3 fotos, con vista previa, botón para quitar y mensaje de ánimo. El navegador reduce cada foto a 1600 px (conserva su proporción) antes de enviarla.
- Sala de espera: código, link para copiar, lista de jugadores con estado (Entrando… / Subiendo fotos / Listo), anfitrión marcado. El botón **Jugar** solo lo ve el anfitrión y se activa con 2 o más jugadores y todos listos.
- `server.js`: `jugador:registrar`, `partida:jugar`; fotos guardadas en memoria y servidas en `/fotos/CODIGO/ID` (archivo compartido). No deja entrar a una partida ya empezada.
- Si el anfitrión se va, el rol pasa al jugador que lleva más tiempo en la sala (decisión del autor).
- Al pulsar Jugar, todos pasan a la máquina de temáticas.
- Probado: reglas en el servidor (2 fotos, nombre vacío, archivo que no es imagen, Jugar antes de tiempo, Jugar sin ser anfitrión, entrar a partida en curso) y flujo completo con dos pestañas en celular.
- El visor de modelos sigue en `/visor.html`.
- Probado: escritorio, celular (390 px), dos pestañas en la misma sala, sala llena y capacidad inválida.

Cambio 3 — Máquina de temáticas (sección 4.3):
- `public/maquina.js`: carga `maquina.glb` en vista cenital (cámara ortográfica) sobre fondo blanco, con sombra suave. El botón rojo 3D se presiona con clic o toque (baja un poco); hay también un botón "Presionar el botón" para teclado. La tarjeta empieza escondida dentro de la máquina y, tras una pausa corta, sale por la ranura en 2,8 s con avance mecánico mientras la máquina vibra (si la pestaña está escondida, espera a que se vea), con la imagen `tarjeta_NN.png` en material sin sombras (colores exactos).
- `server.js`: lee las 30 temáticas de PROYECTO.md; `maquina:presionar` (solo el anfitrión, una sola vez) elige una al azar y la envía a todos.
- Debajo de la máquina se lee "La temática es …" en grande (para leerla bien en celular).
- Todo el botón (hongo rojo, tapa y caja amarilla) se puede tocar; el hongo brilla al pasar el mouse y al presionar aparece "Sacando la tarjeta…". Si el servidor no responde, avisa y deja reintentar.
- El servidor manda `Cache-Control: no-cache` para que Chrome no use código viejo, y escribe en la consola cuando el anfitrión presiona.
- Los demás ven "Esperando a que [anfitrión] presione el botón".
- Probado en celular: anfitrión presiona con clic en el botón 3D, el otro jugador ve la misma tarjeta, no se puede presionar dos veces.

Cambio 4 — Bomba y temporizador (secciones 4.4 a 4.7):
- La bomba aparece sola 5 s después de que sale la tarjeta (decisión del autor). El reloj de 3:00 lo lleva el servidor (`bomba.fin`), así que todos ven el mismo tiempo.
- `public/mesa.js`: mesa completa (0.5x, encuadre cuadrado) → la bomba **cae** al centro (sombra que crece, golpe con rebote y sacudida de la mesa) → la cámara se acerca a la estación del jugador (1x). Cámara con algo de perspectiva (28°) para que el metal refleje distinto en cada zona. Cada jugador recibe una estación (1 a 4) en orden de llegada; su vista es la de `Camara_Estacion` girada junto con su tapete.
- Privacidad: la cámara cubre toda la pantalla, pero fuera del rectángulo de la estación solo se dibuja la superficie de la mesa (capa `CAPA_MESA`); los objetos solo se dibujan dentro de la estación, así nadie ve la estación de otro.
- Celular en vertical: la estación queda centrada; la mesa de metal llena toda la pantalla (una superficie de metal continúa la mesa más allá de sus bordes); el cronómetro y el botón van centrados justo encima de la estación; los avisos van en el centro de la pantalla (pedido del autor). Los objetos se dibujan también en una franja debajo de la estación, para que las herramientas del borde no se corten; arriba y a los lados no, porque ahí están las estaciones vecinas.
- La bomba grande se oculta después del acercamiento; arriba a la derecha queda **solo el cronómetro** (la pantalla de 7 segmentos, ~12 % del ancho), dibujado en un lienzo con el mismo estilo de `bomba_pantalla.png`; ese mismo lienzo es la textura de la pantalla de la bomba.
- **Desactivar bomba**: botón tipo píldora oscura con luz roja parpadeante, debajo del cronómetro (dos toques): detiene el tiempo para todos, +2 puntos a quien la desactivó, aviso a todos con el tiempo en que se detuvo.
- Si llega a 0: destello, sacudida, "Nadie desactivó la bomba" (frase elegida por el autor) con una barra roja que se vacía, y a los 6 s todos vuelven al inicio; el servidor cierra la sala.
- `public/materiales.js`: corrige un error del exportador de Blender (la rugosidad quedaba también como mapa de metal y los metales se veían blancos).
- Reflejos de la mesa: entorno propio de "taller" oscuro con una luz grande encima con degradado (como el softbox de Blender) y tubos a los lados.
- Pruebas rápidas: `SEGUNDOS_BOMBA=12 npm start` acorta la bomba (solo en el computador).
- Probado en celular con dos jugadores: intro, estación, desactivar (Dani +2, tiempo detenido en 2:40) y explosión con vuelta al inicio.

Cambio 5a — Fotos reales y formato de papel (sección 4.6):
- Fotos: el servidor envía el archivo compartido (`archivo`: ids de las fotos de todos, en orden de jugador). En cada estación, la casilla `Foto_NN` muestra la foto NN con borde blanco (5 %) y **su proporción real** (la casilla de 9 cm se ajusta); las casillas sobrantes se ocultan (con 2 jugadores hay 6 fotos).
- Formato: tras el acercamiento, un mensaje en el centro pide tocar una de las tres hojas de arriba. Primer toque: la hoja se resalta y se pide confirmar; segundo toque: el servidor lo guarda (`estacion:formato`, una sola vez, solo durante los 3 min) y la hoja aparece en el tapete con esa proporción (vertical 24 × 30 cm, horizontal 42,6 × 28,2 cm, cuadrado 30 × 30 cm). No se puede cambiar.
- Probado en celular: fotos horizontal, vertical y cuadrada derechas; formato vertical en el tapete; el servidor rechaza cambiar de formato y formatos inventados.

Cambio 5b — Recortar, mover y pegar (reglas de recorte y pegado):
- `public/estacion.js`: cada foto y cada cartulina de la estación es una **pieza**. Una pieza guarda su imagen de origen y su lista de cortes (`ops`: polígonos en coordenadas 0–1 de la imagen, quedándose con lo de dentro o lo de fuera). Al cortar con el bisturí (corte libre, mantener y dibujar), la pieza se divide: lo recortado es una pieza nueva y el sobrante sigue disponible.
- Herramientas **sin botones**: tocar una foto/cartulina la sube a la pantalla (capa "de cerca" dibujada encima de todo, con cámara en píxeles) y el bisturí y el pegastic flotan debajo; se toman tocándolos. El corte se dibuja sobre la pieza grande; lo recortado queda arriba y el sobrante baja a la mesa. El pegastic flotante baja la pieza a la hoja y la pega. Arrastrar la pieza grande la deja en la mesa; tocar fuera la devuelve. La foto grande se ubica debajo del cronómetro. Mover: arrastrar piezas (las pegadas no se mueven). Pegastic: toca una pieza que esté sobre la hoja → el pegastic va y la frota → queda fija.
- Herramientas en la mano: el bisturí 3D sigue al dedo/mouse con la punta de la cuchilla en el punto de corte; el pegastic va a la pieza y la frota en zigzag.
- Acercar: rueda del mouse o pellizco (dos dedos); con el bisturí, tocar una pieza acerca la cámara a ella. Botón "Ver toda la estación". El acercamiento nunca sale del encuadre de la estación (privacidad).
- Intro: vuelta de la cámara alrededor de la mesa en perspectiva (se ven bordes y patas naranjas), luego sube a la vista cenital.
- Servidor: `cartulina:usar` (máx. 2 por jugador, cuenta al primer corte) y `pieza:pegar` (guarda la pieza pegada: fuente, cortes, tamaño, posición y giro respecto a la hoja). El collage es privado hasta que se detiene el tiempo.
- Probado en celular: bisturí en la mano, acercar a la foto, corte circular (hueco + círculo), mover el círculo a la hoja, pegastic frotando y pegando; pieza pegada no se mueve; no se puede pegar fuera de la hoja.

Cambio 5c — Ver de cerca (pedido del autor: "no se ve qué estoy haciendo"):
- Fotos de 14 cm (antes 9) y hojas más pequeñas: vertical 22 × 28, horizontal 34 × 22,5, cuadrado 26 × 26 cm.
- Vista de trabajo (`mesa.entrarTrabajo`): al elegir el formato, la cámara se centra en la hoja y ocupa toda la pantalla (celular: ±28 cm de ancho; computador: ±38 cm de alto, máximo ±50 cm de ancho para no llegar a las estaciones vecinas).
- `acomodar()` en `estacion.js`: las piezas y las herramientas vuelan alrededor de la hoja (celular: fotos arriba en cuadrícula, cartulinas y herramientas justo debajo de la hoja; computador: fotos a los lados, herramientas abajo a la izquierda, cartulinas abajo a la derecha). Las hojas de formato no elegidas se retiran.
- Probado en tamaño celular (375 × 812) y en el panel de escritorio (800 × 590).

Cambio 5d — Rueda, herramientas movibles e imán:
- Rueda del mouse / pellizco también en la vista de trabajo (hasta 4x, hacia el cursor, sin salir del marco). Botón "Ver toda la estación".
- Bisturí y pegastic se arrastran a cualquier lugar; tocarlos sin arrastrar los usa.
- Bisturí magnético (`iman()` en `estacion.js`): mapa de bordes (Sobel) de la pieza a 240 px; cada punto del trazo se pega al borde más fuerte en un radio de 14 px del mapa (~6 % del lado). Probado: un círculo torcido y más grande quedó pegado al círculo de la foto.
- Las fotos pueden encimarse (decisión del autor).
- Imán corregido (el autor no podía hacer círculos): ahora solo atrae si el dedo va despacio (< 0,22 px/ms, velocidad suavizada) y en la misma dirección del borde (alineación ≥ 0,8), con alcance de 8 px del mapa y sin saltos. Probado: un círculo a velocidad normal sale redondo aunque cruce letras; uno lento por fuera de un círculo de la foto se pega a su contorno.

Cambio 6 — Presentación y votación (sección 4.8):
- Servidor: 4 s después de desactivar la bomba empieza la presentación (`fase: presentacion`). Orden: por estación ("hacia la derecha"). `voto` (frío 1, intermedio 3, caliente 5): nadie vota por su collage, un voto por collage. Cuando todos votaron, pausa de 1,5 s y siguiente collage. Al terminar, `fase: resultados` con la tabla: total = votos + 2 si desactivó; empates: primero quien desactivó, luego más votos Caliente.
- Los collages (solo piezas pegadas) se envían a todos desde la presentación (`collages` en el estado); antes son privados.
- `mesa.js`: `mostrarCollages()` arma en cada estación la hoja con su formato y las piezas pegadas (con sus cortes); retira fotos, cartulinas y hojas sueltas de todas las estaciones menos la propia (en la propia se ocultan las piezas no pegadas). `irACollage(n)`: la cámara vuelve a la mesa completa, gira hacia la estación del autor y se acerca a su hoja (a pantalla completa, con espacio abajo para los votos).
- Pantalla de votación: cartel "Collage N de M" + "Collage de [nombre]" (o "Tu collage"); tres manchas de color (Frío azul, Intermedio amarillo, Caliente rojo); estado "Votaste. Esperando a los demás (x de y)".
- Resultados: lista provisional con puestos y puntos (se reemplazará por la persiana).
- Probado con dos jugadores: tour de cámara, collage de Sofía con su pieza recortada en círculo, votos, voto repetido rechazado, resultado Dani 7 (5 + 2) y Sofía 5.

Cambio 7 — Revelación del ganador con la persiana (sección 4.9):
- Servidor: al terminar la votación, `persiana: { clics, necesarios }` con 7 clics por jugador. `persiana:clic` suma el clic de cualquier jugador (máximo uno cada 70 ms por persona). `partida:revancha` (solo el anfitrión, en resultados): borra formatos, cartulinas, collages, puntos extra, temática y bomba, y vuelve a la máquina con las mismas fotos; `revancha` cuenta las partidas para que cada navegador sepa que empezó otra.
- `persiana.js`: carga `persiana.glb` (pared blanca, caja, guías y persiana metálica) con la cámara de Blender. Los collages se dibujan como imagen (`mesa.imagenCollage`) y se cuelgan con clips y un rótulo "puesto, nombre · puntos": 1.º grande a la izquierda, 2.º y 3.º medianos, 4.º pequeño; solo los que existen. La persiana baja con un pequeño rebote, "El ganador es...", y con los clics de todos se enrolla en la caja (se encoge hacia arriba). Barra azul de avance abajo.
- Al abrirse: título "¡Ganaste!" o "El ganador es [nombre]", botones Revancha (solo el anfitrión; los demás ven "El anfitrión puede pedir la revancha") y Volver al inicio. Clic en el collage del 4.º puesto: la cámara se acerca; otro clic vuelve.
- Revancha en el navegador: se destruyen la persiana y la mesa (también el cronómetro), la tarjeta vuelve a la máquina y se limpian avisos y botones.
- Probado con dos jugadores: persiana, clics de los dos, resultados (empate 5-5 ganado por quien desactivó), Revancha, segunda partida completa (Dani 5, Sofía 3) y acercamiento al 4.º puesto con cuatro collages de prueba.

Cambio 8 — Pedido del autor: "el recorte es raro, la persiana debe ocupar la pantalla, todo se ve irreal, la tipografía no se ve profesional":
- Tipografía: Inter en toda la interfaz (títulos 600, botones 500, etiquetas en mayúsculas pequeñas). Se quitó Arazati.
- Persiana: la cámara encuadra el hueco de la persiana a pantalla completa ("cover"); al enrollarse sale por arriba. Pared de yeso con grano, luz de galería (ambiente tenue + foco cálido con sombra por obra), papel con grano y leve abombado, pinzas negras, cartela de museo. Las obras se reparten según la forma de la pantalla (ancha: 1.º a la izquierda; celular: 1.º arriba, 2.º y 3.º al medio, 4.º abajo).
- Bisturí: el trazo se suaviza al cortar (puntos cada 3 px, promedio de ±15 px, simplificación) y la línea en vivo se dibuja curva. Cada corte deja un borde blanco fino (`bordePapel` en `mesa.js`), como el alma del papel fotográfico; también en la presentación y en la pared final.
- Aviso rojo en el centro si se pierde la conexión con el servidor.

Cambio 9 — Pedido del autor: "el mensaje de abajo no deja ver las fotos; todo más moderno y real":
- La ayuda de abajo ya no se queda fija: es una píldora de vidrio oscuro que aparece unos 4 s cuando cambia algo y se desvanece. Los avisos cortos (por ejemplo "Ese trazo no toca la pieza") también salen ahí, no en el centro.
- La temática se ve siempre en la mesa: etiqueta "TEMÁTICA" arriba al centro (en celular, una línea arriba; el cronómetro baja un poco). Se oculta en la votación.
- Toda la capa de interfaz sobre el 3D usa el mismo estilo "vidrio" (fondo oscuro translúcido con desenfoque, bordes suaves, texto blanco): botón de la bomba, avisos, carteles de la votación, título y ayuda de la persiana.

Cambio 10 — Prueba completa hecha por Claude (sala → máquina → mesa → corte → pegastic → bomba → votación → persiana → revancha):
- La temática en la máquina ahora sale arriba (antes tapaba la tarjeta que sale por abajo).
- En la mesa, la etiqueta de la temática aparece después de elegir el formato (antes tapaba la hoja del medio); el aviso de elegir formato va abajo.
- El corte solo sigue al dedo o mouse que lo empezó (otro dedo u otro puntero ya no lo arruina).
- Fondo oscuro mientras carga la persiana; botón "Presionar el botón" en píldora.
- Arreglado después: si un jugador nunca elige formato, el servidor le da "vertical" al empezar la presentación y su hoja (en blanco) sale en la votación y en la pared; en su propia pantalla se pone esa hoja en el tapete. En computador, las herramientas bajan (66 % del marco) y las fotos de la izquierda suben un poco: el pegastic ya no tapa la última foto.
- La intro de la mesa ya no vuelve a mostrar el cronómetro si la votación empezó antes de que terminara (caso de prueba muy rápido).

Cambio 11 — Pedido del autor: unirse con código, botones de regreso y sin herramientas al calificar:
- Inicio: debajo de "Crear partida", "o únete con un código" (campo de 5 caracteres + Unirse; acepta minúsculas y Enter). Probado: entra a la sala; un código inexistente muestra el aviso.
- Regreso: "← Volver" en el registro, "← Salir de la sala" en la sala de espera (probado) y "← Salir" arriba a la izquierda en la máquina y la mesa, con dos toques (aparece; la salida no se probó en partida).
- Al calificar se ocultan el bisturí y el pegastic en todas las estaciones (`mostrarCollages` y `soloPegadas`). Probado en Chrome: con el pegastic dejado encima de la hoja, en la votación no se ve en ninguna estación.

Cambio 12 — Material del autor (`Material de Apoyo/calificaciones` y `correcciones`):
- Calificación con manos de papel recortadas: 1 dedo (azul) = 1 punto, 2 dedos (amarillo) = 2, 3 dedos (verde) = 3. Desempate: más manos de 3 dedos. Textos "Califica este collage", "Calificaste…". Imágenes en `public/img/votos/` (fondo blanco quitado).
- Máquina: instrucción "DESCUBRE LA SITUACIÓN" (negrita, mayúsculas); la tapa del botón dice "PRESIONA EL BOTÓN" en Arial Bold como antes "EMERGENCY STOP" (`public/assets/boton_tapa.jpg`, también en `blender/texturas/boton_tapa_presiona.png`); el botón duplicado de abajo solo aparece con teclado.
- Elegir formato: todo se oscurece menos las tres hojas (capa `CAPA_HOJAS` dibujada sobre un velo) y la instrucción va al centro.
- Cartulinas sin límite (servidor y navegador).
- Herramientas nuevas: Voltear (espejo, con animación de giro; `espejo` viaja al servidor), Rasgar (borde irregular con franja blanca de fibras; `rasgado` en el corte) y marcador negro grueso 3D (trazos de 5,5 mm guardados con `trazo:dibujar` y dibujados en la votación y en la pared).
- Revelación: galería a oscuras tras la persiana, parpadeo de luz, focos que se encienden uno por uno, vuelo de la cámara al 1.º puesto y botones para ver cada puesto o todos.
- Probado en el navegador de la app: máquina, oscurecido del formato, marcador, voltear, rasgar, manos de calificación, revelación completa y botón "2.º".
- Pendiente encontrado: si la conexión de un jugador se cae (por ejemplo, el celular cambia de app), al volver el servidor ya no lo reconoce como jugador de la sala.

Cambio 13 — Pedido del autor: "más dinámica la revelación; el control del marcador está extraño":
- Marcador: en la mano se inclina como un lápiz sostenido con la mano derecha (cuerpo hacia abajo a la derecha) y la punta queda justo bajo el dedo, sin retraso. Modelo más claro (aro metálico, etiqueta "MARCADOR PERMANENTE", punta de fieltro). Trazo de 8 mm. En computador, pegastic, bisturí y marcador quedan en una fila debajo del tapete, sin encimarse ni salirse de la pantalla.
- Revelación: la persiana sube a oscuras; apagón total y un foco buscador recorre la pared pasando por las obras (de último a primero), se pasa de largo y frena en el ganador; "¡clac!" se prende todo con un pequeño temblor; la cámara vuela al 1.º puesto con un rebote al llegar y cae confeti de cartulina (azul, rojo, amarillo y blanco).
- Probado en el navegador de la app: marcador en la mano y trazo bajo la punta; revelación completa (buscador, encendido, acercamiento, confeti y botones).

Cambio 14 — Sonidos (pedido del autor):
- `public/sonidos.js`: todos los sonidos se generan en el navegador con Web Audio (tonos y ruido filtrado), sin archivos de audio descargados. Suenan desde el primer toque o clic (regla de los navegadores).
- Botón de altavoz abajo a la izquierda en todas las pantallas: silencia o activa, y se recuerda en el navegador.
- Dónde suenan: botón y motor de la máquina; caída de la bomba; tic del reloj cada segundo (más agudo en los últimos 10); desactivar (relé y dos pitidos); explosión; tomar y soltar papeles; elegir formato; bisturí rayando mientras se corta (más fuerte si el dedo va rápido) y chasquido al terminar; rasgar (crujidos de papel); voltear (giro en el aire); pegastic frotando; marcador sobre el papel mientras se dibuja; calificar con una mano; persiana que baja traqueteando, cada clic y cuando se enrolla; apagón, zumbido del foco buscador con redoble de suspenso, "¡clac!" de las luces y fanfarria con confeti al llegar al ganador.
- Probado: los 22 sonidos se ejecutan sin errores, una partida completa sin errores y el botón de silencio. No se pudo escucharlos desde aquí: falta que el autor los oiga y diga cuáles ajustar.

## Falta

1. Construir el juego paso a paso (un cambio por mensaje). El juego ya está completo de principio a fin; siguiente: revisar detalles con el autor (por ejemplo, collages pequeños en celular).
2. Arreglar el contraste de las tarjetas cian (texto blanco, 2,38).
3. Opcional: suavizar la sombra de la pantalla de la máquina.
4. Momento 4: publicado. GitHub: https://github.com/dani23olarte-tech/correpto · Render (plan gratis): https://correpto.onrender.com (para publicar cambios: git push y luego Manual Deploy en Render).

## Para retomar

1. Abrir Blender 4.5 (no la versión 5.3) y abrir `blender/escena.blend`.
2. En la vista 3D, pulsar N → pestaña "MCP for Blender" → Start MCP Server.
3. Abrir Claude en la carpeta `appp` y decir: "Lee AVANCE.md y seguimos".
