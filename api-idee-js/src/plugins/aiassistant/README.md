<p align="center">
  <img src="https://componentes.idee.es/estaticos/imagenes/logos/API_IDEE/API_2/API_2.svg" height="152" />
</p>
<h1 align="center"><strong>API IDEE</strong> <small>🔌 IDEE.plugin.AIAssistant</small></h1>

# Descripción

<p>Añade un botón al mapa que abre un panel lateral con un chat asistido por inteligencia artificial. El usuario puede hacer preguntas en lenguaje natural sobre la información disponible y el asistente responde en el propio chat.</p>
<p>Cuando la respuesta incluye resultados geográficos, se muestran como tarjetas desde las que se puede consultar el detalle de cada elemento y añadirlo al mapa como una capa GeoJSON.</p>
<p>Funciona en 2D (OpenLayers) y en 3D (Cesium). En 3D, al añadir un resultado:</p>
<ul>
  <li>La cámara vuela hasta él.</li>
  <li>La geometría se ajusta al terreno.</li>
  <li>Se dibuja con relleno semitransparente y contorno en los colores del tema.</li>
</ul>
<p>El panel permite iniciar una nueva conversación y activar el modo <i>stream</i>, en el que la respuesta se va mostrando a medida que se genera.</p>

# Dependencias

Para que el plugin funcione correctamente es necesario importar las siguientes dependencias en el documento html:
Para uso de implementación OpenLayers:
- **aiassistant.ol.min.js**
- **aiassistant.ol.min.css**

Para uso de implementación Cesium:
- **aiassistant.cesium.min.js**
- **aiassistant.cesium.min.css**


```html
 <link href="https://componentes.idee.es/api-idee/plugins/aiassistant/aiassistant.ol.min.css" rel="stylesheet" />
 <script type="text/javascript" src="https://componentes.idee.es/api-idee/plugins/aiassistant/aiassistant.ol.min.js"></script>
```

# Parámetros

El constructor se inicializa con un JSON con los siguientes atributos:

- **position**: Lateral del mapa en el que se muestra el panel.
  - 'left': Izquierda.
  - 'right': Derecha (por defecto).

  Por compatibilidad con API-IDEE 1.x también se aceptan 'TL' y 'BL' (equivalen a 'left') y 'TR' y 'BR' (equivalen a 'right').
- **collapsed**: Indica si el panel se inicia cerrado. Por defecto: true.
- **order**: Determina la prioridad visual dentro del contenedor. Un valor más alto desplaza el botón hacia el final del flujo.
- **tooltip**: Texto informativo que se muestra al dejar el ratón encima del botón del plugin y como título del panel. Por defecto: Asistente IA.
- **serviceUrl**: URL base del servicio REST del asistente de IA (sin barra final). Si se omite, las peticiones se hacen con rutas relativas al origen de la página (el servicio debe estar publicado en el mismo origen o bajo un proxy inverso); en otro caso debe indicarse.
- **minPanelWidth**: Ancho mínimo del panel en píxeles. Por defecto: 360.
- **maxPanelWidth**: Ancho máximo del panel en píxeles. Por defecto: 550.

# API-REST

```javascript
URL_API?aiassistant=position*collapsed*order*tooltip*serviceUrl
```

<table>
  <tr>
    <th>Parámetros</th>
    <th>Opciones/Descripción</th>
    <th>Disponibilidad</th>
  </tr>
  <tr>
    <td>position</td>
    <td>left/right</td>
    <td>Base64 ✔️ | Separador ✔️</td>
  </tr>
  <tr>
    <td>collapsed</td>
    <td>true/false</td>
    <td>Base64 ✔️ | Separador ✔️</td>
  </tr>
  <tr>
    <td>order</td>
    <td>Número entero positivo</td>
    <td>Base64 ✔️ | Separador ✔️</td>
  </tr>
  <tr>
    <td>tooltip</td>
    <td>Texto informativo</td>
    <td>Base64 ✔️ | Separador ✔️</td>
  </tr>
  <tr>
    <td>serviceUrl</td>
    <td>URL base del servicio del asistente</td>
    <td>Base64 ✔️ | Separador ✔️</td>
  </tr>
  <tr>
    <td>minPanelWidth / maxPanelWidth</td>
    <td>Número entero positivo</td>
    <td>Base64 ✔️ | Separador ❌</td>
  </tr>
</table>

### Ejemplos de uso API-REST

```
https://componentes.idee.es/api-idee?aiassistant=right*true*0*Asistente%20IA
```

### Ejemplo de uso API-REST en base64

Para la codificación en base64 del objeto con los parámetros del plugin podemos hacer uso de la utilidad IDEE.utils.encodeBase64.
Ejemplo:
```javascript
IDEE.utils.encodeBase64(obj_params);
```

```
https://componentes.idee.es/api-idee?aiassistant=base64=eyJwb3NpdGlvbiI6InJpZ2h0In0=
```

# Ejemplo de uso

```javascript
const map = IDEE.map({
  container: 'map',
});

const mp = new IDEE.plugin.AIAssistant({
  position: 'right',
  tooltip: 'Asistente IA',
});

map.addPlugin(mp);
```

# Servicio del asistente

El plugin se comunica con un servicio REST externo mediante `fetch`. Los recursos utilizados son:

| Método | Ruta | Uso |
|:----:|:----|:----|
| GET | /health | Comprobación del estado del servicio al abrir el panel. |
| POST | /ask | Envío de una pregunta (con soporte de respuesta en *stream*). |
| GET | /artifacts/{id} | Geometría GeoJSON de un resultado. |
| GET | /artifacts/{id}/meta | Metadatos de un resultado. |

El servicio debe permitir peticiones CORS desde el dominio donde se carga el visor.

# 👨‍💻 Desarrollo

## 📐 Configuración del stack de desarrollo / *Work setup*


### 🐑 Clonar el repositorio / *Cloning repository*

Para descargar el repositorio en otro equipo lo clonamos:

```bash
git clone [URL del repositorio]
```

### 1️⃣ Instalación de dependencias / *Install Dependencies*

```bash
npm i
```

### 2️⃣ Arranque del servidor de desarrollo / *Run Application*

```bash
npm run start:ol
npm run start:cesium
```

La página de pruebas (`test/dev.html`) usa el núcleo compilado del repositorio, que el servidor de desarrollo sirve en `/api-idee/`, e incluye el control ImplementationSwitcher. Antes de arrancarla hay que generar:
- El núcleo, con `npm run build:core` desde `api-idee-js`.
- La versión Cesium del plugin, con `npm run build` desde este directorio, para poder cambiar a Cesium.

## 📂 Estructura del código / *Code scaffolding*

```any
/
├── src 📦                  # Código fuente
├── task 📁                 # EndPoints
├── test 📁                 # Testing
├── webpack-config 📁       # Webpack configs
└── ...
```
## 📌 Metodologías y pautas de desarrollo / *Methodologies and Guidelines*

Metodologías y herramientas usadas en el proyecto para garantizar el Quality Assurance Code (QAC)

* ESLint
  * [NPM ESLint](https://www.npmjs.com/package/eslint) \
  * [NPM ESLint | Airbnb](https://www.npmjs.com/package/eslint-config-airbnb)

## ⛽️ Revisión e instalación de dependencias / *Review and Update Dependencies*

Para la revisión y actualización de las dependencias de los paquetes npm es necesario instalar de manera global el paquete/ módulo "npm-check-updates".

```bash
# Install Tool
npm i -g npm-check-updates

# Check dependencies
ncu
```

## 🧪 Tests

```bash
npm run test:all
```

## Tabla de compatibilidad de versiones
[Consulta el api resourcePlugin](https://componentes.idee.es/api-idee/api/actions/resourcesPlugins?name=aiassistant)
