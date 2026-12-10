# Entreno — app de entrenamiento en máquinas (PWA)

App web para planificar, hacer y registrar entrenamientos de gimnasio, con **dos perfiles independientes** (tú y tu novia). Funciona en el móvil, se instala como app y **no necesita conexión ni servidor propio**. Sin dependencias, sin registro y sin coste.

## Qué incluye

- **Inicio**: la semana con una tarjeta por sesión (día, grupo muscular, nº de ejercicios, duración estimada, estado) y los días de descanso diferenciados.
- **Plan inicial** (todo en máquinas):
  - Lunes · Pierna A · Miércoles · Tren superior A · Viernes · Pierna B · Sábado · Tren superior B.
  - El perfil 1 ("Yo") lleva ejercicios de pierna con recorrido adaptado, **marcados como pendientes de validar** y con registro de molestias. El perfil 2 ("Mi novia") lleva un plan genérico **sin ninguna suposición de lesiones**. Ambos son totalmente editables.
- **Entrenamiento**: una tarjeta por ejercicio con series, peso y repeticiones por serie, check por serie, comentario, "Finalizar ejercicio" y "Finalizar entrenamiento". Se guarda sola en el historial.
- **Último peso, repeticiones anteriores, evolución y peso de referencia**. La referencia solo es una sugerencia: **nunca sube los pesos sin que pulses el botón**.
- **Repetir último peso**, botones − / +, cronómetro de descanso (con sonido y vibración si el dispositivo lo permite).
- **Dolor 0–10 antes/durante/después**, inflamación y dolor por ejercicio, con **advertencia** de detener o adaptar y consultar con un fisioterapeuta o traumatólogo (dolor alto, inflamación o empeoramiento). El umbral se ajusta en Ajustes.
- **Progreso**: sesiones realizadas, evolución semanal y mensual (sesiones, volumen, tiempo), calendario, historial, **sesiones no completadas**, mejor marca de cada ejercicio y gráfica de evolución del peso de cada ejercicio.
- **Plan editable**: añadir, editar, borrar y reordenar ejercicios y días, cambiar series/repeticiones/descanso, marcar "pendiente de validar".
- **Marcar un entrenamiento como completado** sin registrar series, duración de cada sesión, notas personales.
- **Copia de seguridad**: exportar/importar JSON (los dos perfiles) y exportar CSV.

> La rutina del perfil 1 es **provisional** y no es un tratamiento. Valida ejercicios, rangos y cargas con un profesional que conozca tu rodilla.

## Probarla en tu ordenador

Los módulos de JavaScript no funcionan abriendo `index.html` con doble clic; necesitan servirse por web. En la carpeta de la app:

```bash
python3 -m http.server 8765
```

y abre <http://localhost:8765>.

## Publicarla gratis (para usarla desde el iPhone)

Necesitas una dirección **https** pública. Cualquiera de estas opciones es gratuita:

**Opción A — Netlify Drop (la más rápida, sin cuenta de GitHub)**
1. Entra en <https://app.netlify.com/drop>.
2. Arrastra la **carpeta completa** `entreno` (la que contiene `index.html`).
3. Te da una dirección tipo `https://nombre-aleatorio.netlify.app`. Ábrela en el iPhone.

**Opción B — GitHub Pages**
1. Crea un repositorio nuevo y sube todos los archivos de esta carpeta a la raíz.
2. En *Settings → Pages*, elige la rama `main` y la carpeta `/ (root)`.
3. Tu app quedará en `https://TU-USUARIO.github.io/NOMBRE-REPO/`.

**Opción C — Cloudflare Pages**
1. *Workers & Pages → Create → Pages → Upload assets*, sube la carpeta.

## Instalarla en el iPhone

1. Abre la dirección **en Safari**.
2. Pulsa **Compartir** → **Añadir a pantalla de inicio**.
3. Usa siempre la app desde ese icono.

### Muy importante sobre tus datos

- Los datos se guardan **en el propio dispositivo** (localStorage). **No viajan a la nube** ni se comparten entre dispositivos.
- En iOS, la app instalada y Safari **tienen almacenamiento separado**: lo que anotes en una no aparece en la otra. Decide si usas la app instalada y úsala siempre.
- Si borras los datos del sitio, desinstalas la app o cambias de teléfono, **se pierden**. Por eso: **exporta una copia de seguridad de vez en cuando** (Ajustes → Exportar copia) y guárdala en Archivos o iCloud. Para pasar los datos a otro móvil, importa esa copia.
- Si tú y tu novia usáis **el mismo móvil**, los dos perfiles viven en él. Si usáis **móviles distintos**, cada uno tendrá su propia copia de la app: usad cada uno su perfil y exportad vuestras copias.
- Cuando publiques una versión nueva, cambia `VERSION` en `sw.js` (por ejemplo `entreno-v1.0.1`) para que los móviles se actualicen.

## Estructura

```
index.html            Página única
manifest.webmanifest  Datos para instalarla como app
sw.js                 Funcionamiento sin conexión (service worker)
css/styles.css        Estilos (tema oscuro, acento por perfil)
icons/                Iconos (generados con tools/make-icons.py)
js/
  main.js             Arranque, rutas y barra inferior
  storage.js          ÚNICA capa que toca localStorage
  store.js            Estado en memoria + guardado
  model.js            Lógica: sesiones, referencias de peso, estadísticas, dolor, plan
  seed.js             Plan inicial de cada perfil
  catalog.js          Catálogo de ejercicios de máquina para sugerir
  backup.js           Exportar/importar JSON y CSV
  ui.js, rest.js      Componentes (hojas, gráficas SVG) y cronómetro
  views/              Pantallas: home, workout, progress, plan, settings
tests/
  unit.mjs            node tests/unit.mjs        (lógica pura)
  e2e.cjs             pruebas en navegador (necesita Playwright)
```

### Preparado para la nube

Cada perfil se guarda en su **propia clave** y cada perfil/sesión lleva `updatedAt`. Para añadir una base de datos y sincronización basta con implementar el mismo contrato que `storage.js` (`loadMeta/saveMeta/loadProfile/saveProfile/removeProfile`) contra tu servicio y sustituir el objeto `storage`. El resto de la app no cambia.

## Limitaciones conocidas

- **Sin sincronización entre dispositivos** (ver arriba). No se simula.
- El **aviso sonoro del descanso solo suena con la app abierta y la pantalla encendida**: iOS suspende las páginas web en segundo plano y no permite alarmas a una web. La app pide mantener la pantalla encendida durante el entrenamiento (iOS 16.4 o superior); si tu versión no lo admite, la pantalla puede apagarse sola.
- El peso de referencia es una regla simple (todas las series al máximo de repeticiones → sugiere +2,5 kg; con dolor alto en la última sesión → sugiere no subir). No sustituye el criterio de un entrenador o fisioterapeuta.
