<p align="center">
  <img src="https://componentes.idee.es/estaticos/imagenes/logos/API_IDEE/API_2/API_2.svg" height="152" />
</p>
<h1 align="center"><strong>API IDEE</strong> <small>🔌 IDEE.plugin.BidirectionalLink</small></h1>

# Descripción

<p>Plugin que muestra en un panel lateral la normativa HTML de los GeoPackages que publican tablas de visor (<code>visor_Layers</code>, <code>visor_Normative</code> y <code>visor_Vinculaciones</code>) y vincula en ambos sentidos sus artículos con las geometrías del mapa.</p>

- **Detección.** Al añadirse al mapa un GeoPackage (LayerSwitcher, arrastrar el fichero, `IDEE.layer.GeoPackage` o API-REST) con la tabla `visor_Layers`, el panel se abre con su normativa. Los GeoPackages ordinarios no se ven afectados.
- **Mapa → normativa.** Al seleccionar una o varias geometrías se listan y marcan **todos** sus artículos vinculados.
- **Normativa → mapa.** Al pulsar el título de un artículo, o «Ver en el mapa», se resaltan **todas** sus geometrías vinculadas, sin modificar su simbología. «Centrar en el mapa» encuadra lo resaltado y «Limpiar» quita la selección.
- **Varios paquetes.** El último paquete añadido se muestra en el panel. Si hay más de un paquete de visor en el mapa, un selector en la cabecera del panel permite elegir qué normativa se muestra. Si se quita el paquete activo, el panel se cierra y el selector ofrece los que quedan. Desde código: `plugin.getControl().getPackages()` y `plugin.getControl().selectPackage(geopackage)`.
- **Paquetes incompletos.** El panel indica qué tablas o columnas faltan y muestra lo utilizable.
- **Seguridad.** El HTML del paquete se sanitiza por lista blanca: no se ejecutan scripts, atributos de eventos ni enlaces con protocolos peligrosos.

La identidad de una geometría es el par `(layer_id, geometry_id)`: `layer_id` es el `id` de `visor_Layers` (cuyo `name` es la tabla vectorial) y `geometry_id` el atributo `id` de la entidad. Documentación técnica: [`docs/bidirectional-link.md`](../../../../docs/bidirectional-link.md).

# Dependencias

Para que el plugin funcione correctamente es necesario importar las siguientes dependencias en el documento html:
Para uso de implementación OpenLayers:
- **bidirectionallink.ol.min.js**
- **bidirectionallink.ol.min.css**

Para uso de implementación Cesium:
- **bidirectionallink.cesium.min.js**
- **bidirectionallink.cesium.min.css**

```html
 <link href="https://componentes.idee.es/api-idee/plugins/bidirectionallink/bidirectionallink.ol.min.css" rel="stylesheet" />
 <script type="text/javascript" src="https://componentes.idee.es/api-idee/plugins/bidirectionallink/bidirectionallink.ol.min.js"></script>
```

Requiere una versión de la API con `IDEE.layer.GeoPackage#getAttributeRows`. Con versiones anteriores el panel lo indica y no lee la normativa.

# Parámetros

El constructor se inicializa con un JSON con los siguientes atributos:

- **position**: Posición del panel. Por defecto: 'right'.
  - 'left': Izquierda.
  - 'right': Derecha.
- **collapsed**: Indica si el panel empieza cerrado. Se abre al cargar un paquete con normativa. Por defecto: true.
- **collapsible**: Indica si el panel se puede cerrar. Por defecto: true.
- **tooltip**: Texto del botón. Por defecto: 'Normativa vinculada'.
- **order**: Orden del botón entre los controles y plugins del mapa.

# API-REST

```javascript
URL_API?bidirectionallink=position*collapsed*order*tooltip*collapsible
```

<table>
  <tr>
    <th>Parámetros</th>
    <th>Opciones/Descripción</th>
    <th>Disponibilidad</th>
  </tr>
  <tr><td>position</td><td>right/left</td><td>Base64 ✔️ | Separador ✔️</td></tr>
  <tr><td>collapsed</td><td>true/false</td><td>Base64 ✔️ | Separador ✔️</td></tr>
  <tr><td>order</td><td>Número</td><td>Base64 ✔️ | Separador ✔️</td></tr>
  <tr><td>tooltip</td><td>Texto</td><td>Base64 ✔️ | Separador ✔️</td></tr>
  <tr><td>collapsible</td><td>true/false</td><td>Base64 ✔️ | Separador ✔️</td></tr>
</table>

### Ejemplo de uso API-REST

```
https://componentes.idee.es/api-idee?bidirectionallink=right*true
```

### Ejemplo de uso API-REST en base64

```
https://componentes.idee.es/api-idee?bidirectionallink=base64=eyJwb3NpdGlvbiI6InJpZ2h0In0=
```

# Ejemplo de uso

```javascript
const map = IDEE.map({ container: 'map' });

const plugin = new IDEE.plugin.BidirectionalLink({
  position: 'right',
  collapsed: true,
});
map.addPlugin(plugin);

const gpkg = new IDEE.layer.GeoPackage({ url: 'https://ejemplo.es/plan.gpkg', name: 'plan' });
map.addLayers(gpkg);
```

# 👨‍💻 Desarrollo

Para el stack de desarrollo de este componente se ha utilizado

* NodeJS Version: 14.16
* NPM Version: 6.14.11
* Entorno Windows.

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
npm start:ol
npm start:cesium
```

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
# Install and Run
$npm i -g npm-check-updates
$ncu
```

## Tabla de compatibilidad de versiones   
[Consulta el api resourcePlugin](https://componentes.idee.es/api-idee/api/actions/resourcesPlugins?name=bidirectionallink)