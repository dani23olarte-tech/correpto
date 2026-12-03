# PROYECTO.md — Videojuego multijugador de creación de collages

> **Para la IA de programación:** este documento es la fuente principal de información del proyecto.
> No agregues mecánicas, sistemas de puntuación, funcionalidades, animaciones ni comportamientos que no estén aquí.
> Si algo no está definido, **no lo inventes**: déjalo marcado como *pendiente de definición* (ver la sección final).
> El proyecto es **exclusivamente para escritorio**.

---

## 1. ¿Qué hace la aplicación?

Es un **videojuego multijugador** en el que varias personas crean collages **al mismo tiempo**, bajo **presión de tiempo** y a partir de una **situación o temática aleatoria**.

**Intención:** promover la creatividad espontánea. Los jugadores no deben preocuparse demasiado por la calidad estética del resultado ni por lograr una composición perfecta.

### Reglas generales de la partida

| Regla | Valor |
|---|---|
| Jugadores por partida | Mínimo **2**, máximo **4** |
| Fotografías por jugador | Exactamente **3** |
| Cartulinas por jugador | Máximo **2** por partida |
| Duración de la fase de creación | **3 minutos** (cuenta regresiva) |
| Bonificación por desactivar la bomba primero | **+2 puntos** |

### Flujo de la partida

1. Todos los jugadores cargan sus fotografías.
2. El anfitrión inicia el juego (botón **Jugar**). Solo es posible cuando **todos** han cargado sus fotografías.
3. Se revela una **temática aleatoria** y comienza una cuenta regresiva de **3 minutos**.
4. Todos crean su collage usando un **archivo compartido de fotografías**, **cartulinas de colores** y **herramientas de recorte y pegado**.
5. El **primer jugador** que termina su collage y **desactiva la bomba** detiene el tiempo para todos y obtiene **2 puntos adicionales**.
6. Si **nadie** desactiva la bomba antes de que el tiempo llegue a cero, **la bomba explota y todos pierden**, y se vuelve a la pantalla de inicio (sin presentación ni votación).
7. Si la bomba fue desactivada, se **presentan** los collages y los jugadores **votan**.
8. Se muestran los **resultados** y el **ganador**.

---

## 2. ¿Quiénes utilizan la aplicación?

Cualquier persona que quiera divertirse, estimular su creatividad y pasar un buen rato creando collages con otras personas.

- **No** se necesitan conocimientos de diseño, ilustración, composición ni habilidades artísticas.
- La experiencia debe ser **intuitiva** y permitir que **cualquier persona** participe.

---

## 3. Objetos 3D y estética visual

### Estética general

- Estética **3D realista**, con ambientación **industrial**.
- Tipografía de la interfaz (pantallas, botones y textos): **Inter**, una sans limpia y moderna (antes era Arazati Codex Ariel; el autor la cambió porque no se veía profesional). Títulos en seminegrita, botones en grosor medio.
- Espacio principal: una **mesa metálica gris** con **iluminación fría**.
- Los objetos pueden presentar **marcas de uso, rayones, desgaste y señales de manipulación** para reforzar su apariencia física y realista.

### Elementos 3D principales

1. **Bomba** con temporizador: 5 cartuchos de dinamita rojos atados con cinta negra, caja de temporizador gris con pantalla digital roja de 7 segmentos (empieza en `03:00`) y cables rojos, negros, azules y amarillos (referente: `bomba de tiempo.jpeg`). Está en el **centro de la mesa**. En el modelo 3D, la pantalla es el objeto `Bomba_Pantalla`: **el programa debe actualizar sus números con la cuenta regresiva**.
2. **Máquina con un botón** (instrucción en pantalla: **"DESCUBRE LA SITUACIÓN"**, en negrita y mayúsculas; la tapa del botón dice **"PRESIONA EL BOTÓN"** en círculo, con la misma letra que tenía "EMERGENCY STOP") que, al presionarlo, expulsa una **tarjeta** con la temática aleatoria. Diseño aprobado por el autor (no había referente del cuerpo): caja de metal gris pintado y gastado (32 × 22 × 24 cm) con remaches, rejilla lateral y una **ranura al frente** por donde sale la tarjeta. Encima tiene el **botón de emergencia**: caja amarilla con botón rojo de hongo y el texto "EMERGENCY STOP" (referente: `Boton para parar la ruleta.jpeg`). La **tarjeta** usa la plantilla del autor `Material de Apoyo/TARJETAS BR-02.png` (logo "correpto" arriba, garabatos y bloque de color con la temática en minúsculas, tipografía Ancizar Sans Light). Hay **una tarjeta por temática** en `public/assets/tarjetas/tarjeta_01.png` a `tarjeta_30.png` (el número es el de la lista de temáticas), alternando **cian, magenta y amarillo**. En la amarilla el texto y el logo van en gris casi negro para que haya contraste. Se generan con `blender/generar_tarjetas.py`. La máquina **no está sobre la mesa**: aparece en una **pantalla aparte**, vista **cenital** (desde arriba) sobre **fondo blanco**. En el modelo 3D, la tarjeta es `Tarjeta_Tematica`: **el programa debe escribir en ella la temática que salió**.
3. **Mesa metálica cuadrada** de 2,4 × 2,4 m: tabla de metal gris y estructura de tubos **pintada de naranja** (patas, marco bajo la tabla y travesaños inferiores), con ruedas. Referente: `Material de Apoyo/Referentes/patas mesa.webp`.
4. **Tapetes verdes de corte.**
5. **Bisturí metálico.**
6. **Pegastic.**
7. **Cartulinas** de colores **amarillo, azul y rojo**.
8. **Fotografías y papeles recortables.**
9. **Persiana metálica enrollable**, para la revelación del ganador.

### ⚠️ Referencias visuales: carpeta `Material de Apoyo`

La carpeta **`Material de Apoyo`** contiene las imágenes de referencia de los objetos y de la estética general:

- `Material de Apoyo/Bocetos/`: bocetos del autor (7 imágenes).
- `Material de Apoyo/Referentes/`: fotos de referencia de los objetos (bomba, botón, exacto o bisturí, pegastick, mesa, tabla de corte, cartulinas), de la interfaz, de la escala caliente/frío, de la exposición final y de la tipografía.

- **Antes** de definir colores específicos, materiales, texturas, acabados, proporciones y apariencia de cada objeto, **hay que revisar las imágenes de esa carpeta**.
- **No** se debe inventar una apariencia visual definitiva para los objetos cuyas referencias estén pendientes.

---

## 4. ¿Qué ve el usuario en pantalla?

### 4.1. Pantalla de inicio

El usuario puede:

- **Seleccionar la cantidad de jugadores** (mínimo 2, máximo 4).
- **Crear una partida.**
- **Seleccionar el modo de juego.**

La persona que **crea la partida es el anfitrión**. Si el anfitrión **se va de la sala**, el rol de anfitrión **pasa al jugador que lleva más tiempo** en ella.

Al crear la partida se genera un **link de la sala** y un **código de 5 letras o números**. Los demás jugadores se unen **abriendo el link** o **escribiendo el código** en la pantalla de inicio ("o únete con un código").

Hay botones para **regresar**: "← Volver" en el registro, "← Salir de la sala" en la sala de espera y "← Salir" (con dos toques) durante la partida.

Modos de juego:

| Espacio | Estado |
|---|---|
| **Multijugador** | Disponible (único modo por ahora) |
| **`???`** | Visible pero **no disponible**. Solo indica que existe otro modo. |

### 4.2. Registro de jugadores y carga de fotografías

- Cada jugador ingresa un **nombre de usuario**.
- Cada jugador carga **exactamente 3 fotografías personales**.
- Las fotografías de todos se guardan en un **archivo compartido**: todos pueden ver y usar las fotos de los demás.
  - Ejemplo: con 4 jugadores hay **12 fotografías** disponibles para todos.
- En esta pantalla aparece un **mensaje que anima** a cargar fotografías aleatorias y a no tomarse demasiado en serio la selección.

**Sala de espera (lobby):**

- Después de ingresar el nombre y cargar las fotos, el jugador pasa al lobby.
- En el lobby se ve **quiénes se han unido** y **quiénes ya terminaron** de subir sus 3 fotografías.
- La partida **no puede comenzar** hasta que:
  1. **todos** los participantes hayan cargado sus fotografías, **y**
  2. el **anfitrión** presione el botón **Jugar**.

### 4.3. Selección aleatoria de la temática

- Al comenzar la partida se muestra, en una **pantalla aparte** (no sobre la mesa), una **máquina 3D con un botón**, vista **cenital** sobre **fondo blanco**. En el archivo de Blender está en la escena `Pantalla_Maquina`.
- El **anfitrión** es quien presiona el botón de la máquina.
- Después de **presionar el botón**, de la máquina **sale una tarjeta** con una **situación o temática** elegida al azar, que todos deben interpretar con su collage.
- La temática es **la misma para todos**.
- Las temáticas son **situaciones ridículas y abiertas**: deben poder interpretarse con **cualquier tipo de fotografía**. No deben pedir objetos, animales o personajes concretos que los jugadores quizá no tengan en sus fotos.
- La máquina elige una al azar de esta lista:

  1. El peor lunes de la historia.
  2. Una cita que salió terriblemente mal.
  3. Lo que pasa en una fiesta cuando se va la luz.
  4. El día en que todo el mundo olvidó cómo caminar.
  5. Una reunión familiar que terminó en caos.
  6. Lo que de verdad hacen los muebles cuando no estás en casa.
  7. Unas vacaciones planeadas por alguien que odia las vacaciones.
  8. El último día en la Tierra, pero todos están aburridos.
  9. Una entrevista de trabajo absurda.
  10. Llegar tarde a tu propia boda.
  11. Un superhéroe con un superpoder completamente inútil.
  12. El sueño más raro que has tenido.
  13. Un viaje en el tiempo que salió mal.
  14. Una pelea por el último trozo de pizza.
  15. El vecino más ruidoso del universo.
  16. Tu peor corte de pelo hecho realidad.
  17. Un concurso de talentos donde nadie tiene talento.
  18. La alarma suena y nadie quiere levantarse.
  19. Una película de terror, pero todo es tierno.
  20. El grupo de chat familiar convertido en imagen.
  21. Mudarse a otro planeta con solo una maleta.
  22. Una invasión, pero de cosas que no tienen sentido.
  23. El caos de un centro comercial en Navidad.
  24. Un día en la vida de alguien muy, muy dramático.
  25. Una noticia falsa que todos creyeron.
  26. Ganar la lotería y perder el billete.
  27. Un restaurante con el peor servicio del mundo.
  28. El fin de semana que nadie recuerda.
  29. Una competencia para ver quién es más torpe.
  30. Si tu mascota tuviera redes sociales.
- Se revela **solo después** de que todos hayan cargado sus fotografías. Los jugadores **no deben conocerla** durante la selección y carga de imágenes.

### 4.4. Inicio del temporizador

- Después de revelar la temática aparece una **bomba 3D con un temporizador digital**. Aparece **sola, 5 segundos después** de que la tarjeta termina de salir de la máquina (tiempo para leer la temática).
- La cuenta regresiva empieza en **3:00**.
- La bomba es el **elemento visual central** de la presión de tiempo.

### 4.5. Mesa de trabajo

- Mesa principal **cuadrada, metálica y realista**.
- La cámara empieza mostrando la mesa completa desde una perspectiva **cenital** (desde arriba).

Niveles de zoom:

| Zoom | Qué muestra |
|---|---|
| **0.5x** | La mesa completa con las estaciones de trabajo de todos los jugadores |
| **1x** | Una única estación de trabajo |

- Al empezar la fase de creación: primero se ve la mesa completa en **0.5x** y luego la cámara se acerca a **1x** sobre la estación del jugador.
- **Vista de trabajo:** al elegir el formato, la cámara se centra en la hoja y la vista ocupa toda la pantalla; las hojas no elegidas se retiran y las fotos, cartulinas, bisturí y pegastic vuelan a acomodarse alrededor de la hoja para que todo se vea grande (celular: fotos arriba, cartulinas y herramientas abajo; computador: fotos a los lados). La vista nunca llega a las estaciones de los demás.
- Antes de la vista cenital hay una **vuelta de la cámara alrededor de la mesa, en perspectiva**, para mostrar que es un objeto 3D real; luego la cámara sube a la vista cenital (0.5x), cae la bomba y se acerca a la estación (pedido del autor).
- En la estación, el jugador puede **acercarse** (rueda del mouse o pellizco con dos dedos) sin salir de su estación. Al usar el bisturí, tocar una pieza acerca la cámara a ella para ver bien qué se corta.
- **Las herramientas se toman tocando los objetos 3D, no con botones** (pedido del autor):
  - Tocar una foto o cartulina la **acerca a la pantalla**: sube y se ve grande en el centro, con la mesa oscurecida detrás. El bisturí y el pegastic **flotan** debajo de ella.
  - Tocar el bisturí flotante: va a la mano y su cuchilla sigue al dedo; se dibuja el corte sobre la pieza grande. Lo recortado queda en la pantalla; el sobrante baja a su lugar en la mesa.
  - Tocar el pegastic flotante: la pieza baja a la hoja (donde estaba, si ya estaba sobre ella; si no, al centro) y el pegastic la frota hasta pegarla.
  - Arrastrar la pieza grande: baja a la mesa bajo el dedo para ubicarla. Tocar fuera: vuelve a su lugar.
  - En la mesa, tocar el pegastic lo toma (sigue al dedo); tocar una pieza sobre la hoja la pega.
  - **Bisturí con imán:** el imán solo actúa cuando el dedo va **despacio** y **a lo largo** de un borde de la imagen (contornos, borde de la foto o de un corte anterior): entonces el trazo se pega a ese borde. Dibujando a velocidad normal, el corte es libre y sale exactamente como se dibuja (por ejemplo, un círculo).
  - El bisturí y el pegastic se pueden **arrastrar** a cualquier lugar de la mesa, donde le resulte cómodo al jugador. Las fotos pueden quedar encimadas: al elegir una se ve completa.
  - En la vista de trabajo, la **rueda del mouse** (o el pellizco) acerca la hoja; arrastrar el fondo mueve la vista.
- **Durante los 3 minutos de creación, cada jugador solo ve su propia estación.** No puede ver los collages ni el progreso de los demás.

### 4.6. Distribución de la estación de trabajo

**La distribución y los tamaños de cada estación siguen `Material de Apoyo/Bocetos/BOCETOS-02.png`**. Las herramientas son las más importantes del juego, así que se ven más grandes que en la vida real (vista cenital a zoom 1x, con el jugador abajo): tapete con el formato de papel en el centro-abajo; los tres formatos de papel (vertical, horizontal y cuadrado) arriba; fotografías alrededor del tapete a izquierda y derecha; bisturí en el borde izquierdo; pegastic abajo a la izquierda; cartulinas abajo a la derecha.

**Posición de las 4 estaciones sobre la mesa** (vista cenital): una en cada lado de la mesa cuadrada, cerca del borde y orientada hacia el jugador que se sienta en ese lado. Cada estación está un poco girada, como si se hubiera puesto a mano. Como la cámara se desplaza "hacia la derecha" de una estación a la siguiente, el recorrido da la vuelta a la mesa.

Cada estación contiene:

| Elemento | Ubicación / detalle |
|---|---|
| Tapete verde de corte | En el **centro** de la estación. Mide 50 × 36 cm, verde con cuadrícula blanca (referente: `Tabla de corte.jpeg`) |
| Formato de papel | **Sobre el tapete**. Proporción seleccionable: **horizontal**, **vertical** o **cuadrado 1:1**. Es una hoja blanca con pliegues en cruz (doblada en cuatro), como en `BOCETOS-02.png`. Las 3 opciones se muestran como hojas sueltas **arriba** de la estación (vertical a la izquierda, horizontal al centro, cuadrada a la derecha); **el tapete empieza vacío**: no hay ninguna hoja sobre él hasta que el jugador elige un formato. Al elegirlo, aparece sobre el tapete una hoja con esa proporción (vertical 22 × 28 cm, horizontal 34 × 22,5 cm, cuadrado 26 × 26 cm). En el modelo 3D: `Formato_Vertical`, `Formato_Horizontal`, `Formato_Cuadrado` y `Hoja_Tapete` (oculta al inicio; se muestra con la proporción elegida) |
| Fotografías disponibles | **Distribuidas alrededor** del tapete, a izquierda y derecha, un poco desordenadas (según `BOCETOS-02.png`). Cada una es una foto impresa con **borde blanco**, de unos **14 cm** en su lado más largo (se agrandó a pedido del autor: a 9 cm se veían muy pequeñas en la hoja). **Cada foto conserva el formato (proporción) de la imagen que subió el jugador**: horizontal, vertical o cuadrada; no se recorta a cuadrado. En el modelo 3D hay 12 fotos con materiales `Foto_01` a `Foto_12` y una imagen provisional numerada y cuadrada: **el programa debe reemplazar esa imagen por las fotos que suben los jugadores y ajustar la proporción de cada foto (con su borde blanco) a la de la imagen subida** |
| Bisturí metálico | Delgado, tipo exacto de mango de aluminio (referente: `Exacto.jpeg`), **más grande que uno real** (unos 33 cm) para que se vea bien, con la cuchilla triangular claramente visible. Sobre la mesa, en el **borde izquierdo** de la estación, en diagonal y con la cuchilla hacia arriba (según `BOCETOS-02.png`) |
| Pegastic | **Abajo a la izquierda** de la estación (según `BOCETOS-02.png`), sobre la mesa y acostado en diagonal, **más grande que uno real** (unos 23 cm) para que se vea bien. Barra blanca mate con etiqueta "Pegastic" (referente: `pegastick.jpeg`) |
| Cartulinas | **Amarilla, azul y roja** (máximo **2** por jugador por partida). Abiertas en **abanico** en la esquina **abajo a la derecha** de la estación (forma según `BOCETOS-02.png`; solo 3 colores) |
| Bomba pequeña (indicador de tiempo restante) | **Esquina superior derecha de la interfaz**. Cuando la cámara está en **1x** (estación personal), la bomba se muestra **pequeña** en esa esquina con la cuenta regresiva (unos 190 px de ancho en una pantalla de 1600 px, aprox. 12 % del ancho), **sin tapar los formatos de papel ni las herramientas**. Es la misma bomba 3D del centro de la mesa, vista en miniatura. La bomba grande en el centro solo se usa para la **animación inicial** (cuando aparece y empieza la cuenta) |
| Botón **Desactivar bomba** | Debajo de la bomba pequeña, en la esquina superior derecha. Se confirma con un segundo toque para evitar desactivarla por accidente. |

**Elección del formato de papel:** el jugador elige la proporción (horizontal, vertical o cuadrado 1:1) **dentro de los 3 minutos**, con el temporizador ya corriendo. Una vez elegido, el formato **no se puede cambiar**.

### 4.7. Detención del tiempo

- Cuando el **primer** jugador presiona **Desactivar bomba**, el temporizador se **detiene inmediatamente para todos**.
- **Todos** reciben una **notificación** que indica que la bomba fue desactivada y que el tiempo se detuvo.
- El jugador que la desactivó recibe **2 puntos adicionales**.
- Si el temporizador llega a **cero** sin que nadie la haya desactivado: **la bomba explota y todos pierden**.
  - Después de la explosión aparece una pantalla con el mensaje **"Nadie desactivó la bomba"** (todos pierden) y luego se **vuelve a la pantalla de inicio**.
  - **No** hay presentación de collages, **ni** votación, **ni** ganador.

### 4.8. Presentación y votación de collages

Cuando se detiene el tiempo, empieza la presentación:

1. La cámara vuelve a la vista general de la mesa en **0.5x**.
2. Se desplaza **hacia la derecha** hasta la estación del siguiente jugador.
3. Hace zoom a **1x** para mostrar su collage.
4. Los jugadores votan ese collage.
5. Cuando **todos** han votado el collage presentado, la cámara vuelve a **0.5x** y se desplaza **hacia la derecha** al siguiente collage.
6. Se repite hasta presentar **todos** los trabajos.

**Calificación con manos de papel** (material del autor en `Material de Apoyo/calificaciones/`):

| Mano | Puntos |
|---|---|
| **1 dedo** (azul) | **1 punto** |
| **2 dedos** (amarillo) | **2 puntos** |
| **3 dedos** (verde) | **3 puntos** |

- Los jugadores califican los collages de **los demás participantes**. Mientras se califica, se muestra **el nombre del autor** de cada collage (decisión del autor). Quien es autor del collage presentado ve "Tu collage" y espera a que los demás califiquen.
- Los botones son las tres manos recortadas, como pegatinas de papel.
- La puntuación final de cada jugador es la **suma de los puntos de todos los votos recibidos**, más los **2 puntos adicionales** si desactivó la bomba.
- **Empates:** si dos o más jugadores tienen la misma puntuación, queda por encima **el jugador que desactivó la bomba**. Si ninguno de los empatados desactivó la bomba, queda por encima **el que recibió más manos de 3 dedos**.

### 4.9. Revelación del ganador

1. Al terminar las votaciones, una **persiana metálica enrollable desciende** y oculta los resultados.
2. En pantalla aparece el texto: **"El ganador es..."**
3. **Todos** los jugadores deben hacer **clic izquierdo repetidamente** para levantar la persiana. Con cada clic **sube progresivamente** hasta revelar los resultados Los clics de todos se suman: se necesitan 7 clics por jugador.
4. Los resultados aparecen sobre una **pared blanca**, como en una **exposición de arte**.

**Revelación con expectativa** (pedido del autor): cuando la persiana termina de subir, la galería está **a oscuras** (no se ve nada). Luego **la luz parpadea** como tubos que arrancan, **se prende por completo** y los focos se encienden uno por uno (el del ganador al final). Después la cámara hace un **acercamiento dinámico al 1.º puesto** (con un leve arco) y aparece "El ganador es [nombre]" (o "¡Ganaste!"). Debajo hay botones para **ver cada puesto** ("1.º", "2.º", "3.º", "4.º" con su nombre) y "Ver todos"; también se puede tocar una obra para acercarse y otra vez para volver.

**Composición de los resultados:**

| Puesto | Tamaño y ubicación |
|---|---|
| **1.º** | Collage **de mayor tamaño**, a la **izquierda**, con mayor protagonismo |
| **2.º y 3.º** | Tamaño **intermedio**, claramente visibles |
| **4.º** | **Mucho más pequeño** |

- La persiana **ocupa toda la pantalla** (la cámara encuadra justo su hueco). La pared se ve como una galería: luz tenue, un foco cálido sobre cada obra, sombras reales, pinzas negras arriba y una **cartela de museo** debajo con el puesto, el nombre y los puntos. En pantalla ancha el 1.º va a la izquierda; en celular, arriba.
- Se puede hacer **clic** sobre el collage del **4.º puesto** para **acercarse** y verlo en mayor tamaño.
- **Partidas con menos de 4 jugadores:** en la pared se muestran **solo los collages que existen**, cada uno con el tamaño que le corresponde por su puesto. No se muestran marcos vacíos para los puestos que nadie ocupa.

**Después de los resultados** aparecen dos botones:

| Botón | Qué hace |
|---|---|
| **Revancha** | Juega otra partida con las mismas personas en la misma sala y con **las mismas fotografías originales** de la partida anterior. No se vuelven a cargar fotos: se pasa directamente a la máquina de temáticas. **Lo pulsa el anfitrión** (los demás ven que el anfitrión puede pedirla). |
| **Volver al inicio** | Regresa a la pantalla de inicio |

---

## 5. ¿Qué puede hacer el usuario?

- Crear una partida y seleccionar la cantidad de jugadores.
- Unirse a una partida abriendo el link de la sala o escribiendo su código.
- Ingresar su nombre de usuario.
- Cargar tres fotografías.
- Esperar a que los demás participantes completen su carga.
- Iniciar la partida **si es el anfitrión**.
- Presionar el botón de la máquina para sacar la tarjeta con la temática **si es el anfitrión**.
- Observar la temática aleatoria.
- Seleccionar el formato de papel para su collage.
- Recortar fotografías y cartulinas con el bisturí.
- **Rasgar** una pieza (botón "Rasgar" debajo de la pieza de cerca): se dibuja por dónde romperla y el borde queda irregular, con una franja blanca de fibras.
- **Voltear** una pieza (botón "Voltear"): queda en espejo.
- **Marcador negro grueso** (objeto 3D en la mesa, junto al pegastic): se toca para tomarlo y se dibuja sobre la hoja; tocar fuera de la hoja lo suelta. Los trazos forman parte del collage.
- Mover y organizar libremente los elementos **antes** de pegarlos.
- Pegar elementos usando el pegastic.
- Desactivar la bomba.
- Observar los collages de los demás **después** de que se detiene el tiempo.
- Votar usando la escala térmica.
- Hacer clic repetidamente para levantar la persiana y revelar los resultados.
- Acercarse al collage del 4.º puesto.

### Reglas de recorte y pegado

- **Cortar y pegar son acciones irreversibles.**
- **Corte libre con el bisturí:** el jugador mantiene presionado el clic del mouse y dibuja con él la forma que quiera recortar, como con un bisturí real. Al soltar el clic, la forma dibujada queda recortada.
- **Las cartulinas funcionan igual que las fotografías:** se recortan con el bisturí (corte libre), sus fragmentos sobrantes quedan disponibles para reutilizarse y se pegan con el pegastic.
- **Cartulinas sin límite:** cada jugador puede cortar todas las cartulinas que quiera (el autor quitó el límite de 2).
- **Antes de pegar**, el jugador puede mover y organizar libremente un elemento sobre el formato de papel.
- **Después de pegar** con el pegastic, el elemento queda **fijado** y **no puede volver a moverse**.
- Al recortar una fotografía, **el fragmento sobrante no desaparece**: queda disponible en el **archivo de piezas** para reutilizarse.
- **Solo** los elementos **pegados con pegastic** forman parte del collage final. Los elementos sueltos u organizados sobre el papel pero **no pegados** **no** aparecen en el resultado final.

---

## 6. ¿Qué comparten los usuarios?

| Elemento | Qué se comparte |
|---|---|
| **Archivo de fotografías** | Todas las fotos cargadas forman un archivo común. Cualquier jugador puede usar cualquiera, sin importar quién la subió. |
| **Temática** | Todos reciben la misma temática aleatoria al empezar la fase de creación. |
| **Reglas y temporizador** | Mismas reglas y misma cuenta regresiva de 3 minutos. Si un jugador desactiva la bomba, el tiempo se detiene para todos. |
| **Cartulinas** | Todos tienen los mismos colores (amarillo, azul y rojo). Máximo 2 por jugador por partida. |
| **Resultados** | Después de detenerse el tiempo, todos pueden ver los collages de los demás. |
| **Votaciones** | Todos participan en la evaluación con la escala térmica. |
| **Resultados finales** | Todos conocen las posiciones y el ganador al terminar la partida. |

**Privacidad durante la creación:** aunque los recursos son compartidos, cada jugador **solo ve su propia estación** durante la fase de creación. Los collages y el progreso de los demás permanecen **ocultos** hasta que se detiene el temporizador.

---

## Reglas obligatorias para la IA de programación

- **No** cambies las reglas de la partida.
- **No** permitas que los jugadores vean el trabajo de los demás durante la creación.
- **No** elimines los fragmentos sobrantes de las fotografías recortadas.
- **No** incluyas en el collage final los elementos que no hayan sido pegados.
- Respeta el límite de **3 fotografías** por jugador. Las cartulinas no tienen límite.
- Respeta el límite de **4 jugadores**.
- Respeta la duración de **3 minutos** y los **2 puntos adicionales** para quien desactive primero la bomba.
- Consulta la carpeta **`Material de Apoyo`** antes de tomar decisiones sobre la apariencia visual de los objetos.
- Si algo no está definido, **no lo resuelvas inventando** una funcionalidad: déjalo como pendiente de definición.

---

## Pendiente de definición

Por ahora **no hay puntos pendientes**. Si aparece algo que este documento no define, no lo resuelvas inventando: agrégalo aquí y pregúntale al autor del proyecto.
