<p align="center">
  <img src="https://componentes.idee.es/estaticos/imagenes/logos/API_IDEE/API_2/API_2.svg" height="152" />
</p>
<h1 align="center"><strong>API IDEE</strong> <small>🔌 IDEE.plugin.BackImgLayer</small></h1>

# Descripción

Plugin que permite la elección de la capa de fondo mediante la previsualización de las posibles capas.

# Dependencias
Para que el plugin funcione correctamente es necesario importar las siguientes dependencias en el documento html:

Para uso de implementación OpenLayers:
- **backimglayer.ol.min.js**
- **backimglayer.ol.min.css**

Para uso de implementación Cesium:
- **backimglayer.cesium.min.js**
- **backimglayer.cesium.min.css**

```html
 <link href="https://componentes.idee.es/api-idee/plugins/backimglayer/backimglayer.ol.min.css" rel="stylesheet" />
 <script type="text/javascript" src="https://componentes.idee.es/api-idee/plugins/backimglayer/backimglayer.ol.min.js"></script>
```

# Uso del histórico de versiones

Existe un histórico de versiones de todos los plugins de API-IDEE en [api-idee-legacy](https://github.com/Desarrollos-IDEE/API-IDEE/tree/master/api-idee-legacy/plugins) para hacer uso de versiones anteriores.
Ejemplo:
```html
 <link href="https://componentes.idee.es/api-idee/plugins/backimglayer/backimglayer-1.0.0.ol.min.css" rel="stylesheet" />
 <script type="text/javascript" src="https://componentes.idee.es/api-idee/plugins/backimglayer/backimglayer-1.0.0.ol.min.js"></script>
```

# Parámetros

El constructor se inicializa con un JSON con los siguientes atributos:


- **position**:  Ubicación del plugin sobre el mapa.
  - 'left' (LEFT) - A la izquierda.
  - 'right' (RIGHT) - A la derecha.
- **collapsed**: Indica si el plugin viene colapsado de entrada (true/false). Por defecto: true.
- **order**: Determina la prioridad visual dentro del contenedor. Un valor más alto desplaza el botón hacia el final del flujo.
- **tooltip**: Información emergente para mostrar en el tooltip del plugin (se muestra al dejar el ratón encima del plugin como información). Por defecto: "Capas de fondo".
- **layerId**: Índice de la capa que se quiera cargar por defecto. Por ejemplo, si se pasa el número 2 se mostrará la capa que se encuentre en la segunda posición. Por defecto: 0
- **columnsNumber**: Número de columnas que parametrizan la tabla de capas de fondo disponibles. Por defecto: 2
- **layerVisibility**: Valor que indica si se muestra la capa cargada o no. Por defecto: true
- **layerOpts**: Array con las capas que se quieren utilizar como opciones para capa de fondo. Puede ser undefined (Por ejemplo cuando se accede por API-REST), en este caso, se cogen los valores de ids,previews, titles.
    - **id**: Identificador de la capa.
    - **preview**: Ruta a la imagen de previsualización que se muestra.
    - **title**: Nombre identificativo de la capa que se mostrará sobre la previsualización.
    - **layers**: Array con las capas que se quieren cargar al seleccionar esta opción.
       - [Como añadir las capas y qué parámetros se tienen que usar](https://github.com/Desarrollos-IDEE/API-IDEE/wiki/Capas)
- **empty**: Habilita la posibilidad de mostrar el mapa sin las capas de fondo cargadas del plugin (capa de fondo "vacía"). Verdadero "true", se activa esta funcionalidad. Falso por defecto.

- **ids**: (Cuando layerOpts no se define) ids de las capas separados por ','. Por defecto: 'wmts'
- **previews**: (Cuando layerOpts no se define) Rutas a las imagenes de previsualización de las capas separados por ','. Por defecto: 'https://componentes.idee.es/api-idee/plugins/backimglayer/images/svqmapa.png'.
- **titles**: (Cuando layerOpts no se define) Titulos de las capas separados por ','. Por defecto: 'IGNBaseTodo'.
- **layers**: (Cuando layerOpts no se define) Capas que se quieren cargar. Por defecto: ```WMTS*https://www.ign.es/wmts/ign-base?*IGNBaseTodo*GoogleMapsCompatible*Mapa IGN*false*image/jpeg*false*false*true```
    - Las opciones se separan por ',' y las capas apiladas de una opción, por 'sumar'.
    - Cada capa puede ser una capa rápida (`QUICK*<nombre>`), una cadena WMTS como la del ejemplo o la cadena REST de otro tipo de capa (XYZ, TMS, WMS...), tal como la devuelve `getRestLayer()`.

# API-REST

```javascript
URL_API?backimglayer=position*!collapsed*!tooltip*!layerVisibility*!layerId*!columnsNumber*!empty*!ids*!titles*!previews*!layers
```

<table>
    <tr>
        <th>Parámetros</th>
        <th>Opciones/Descripción</th>
        <th>Disponibilidad</th>
    </tr>
    <tr>
        <td>position</td>
        <td>RIGHT/LEFT</td>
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
        <td>Valor a usar para mostrar en el tooltip del plugin</td>
        <td>Base64 ✔️ | Separador ✔️</td>
    </tr>
    <tr>
        <td>layerVisibility</td>
        <td>true/false</td>
        <td>Base64 ✔️ | Separador ✔️</td>
    </tr>
     <tr>
        <td>layerId</td>
        <td>Índice de la capa a cargar por defecto</td>
        <td>Base64 ✔️ | Separador ✔️</td>
    </tr>
     <tr>
        <td>columnsNumber</td>
        <td>Número de columnas para la tabla de capas de fondo</td>
        <td>Base64 ✔️ | Separador ✔️</td>
    </tr>
    <tr>
        <td>layerOpts</td>
        <td>[{id:'', preview:'', title:'', layers:[]}]</td>
        <td>Base64 ✔️ | Separador ❌</td>
    </tr>
    <tr>
        <td>empty</td>
        <td>true/false</td>
        <td>Base64 ✔️ | Separador ✔️</td>
    </tr>
    <tr>
        <td>ids</td>
        <td>Identificadores de las capas separados por comas</td>
        <td>Base64 ✔️ | Separador ✔️</td>
    </tr>
     <tr>
        <td>titles</td>
        <td>Nombre de las capas separados por comas</td>
        <td>Base64 ✔️ | Separador ✔️</td>
    </tr>
     <tr>
        <td>previews</td>
        <td>URLs de las imágenes de previsualización de las capas separadas por comas</td>
        <td>Base64 ✔️ | Separador ✔️</td>
    </tr>
    <tr>
        <td>layers</td>
        <td>Capas que se quieren cargar separadas por comas</td>
        <td>Base64 ✔️ | Separador ✔️</td>
    </tr>
</table>


<!-- ### Ejemplos de uso API-REST
```
https://componentes.idee.es/api-idee?backimglayer=TR*!true*!true*!Capas%20de%20fondo*!true*!0*!0*!true*!mapa,hibrido*!Mapa,Hibrido*!https://componentes.idee.es/api-idee/plugins/backimglayer/images/svqmapa.png,https://componentes.idee.es/api-idee/plugins/backimglayer/images/svqhibrid.png*!WMTS*https://www.ign.es/wmts/ign-base?*IGNBaseTodo*GoogleMapsCompatible*Mapa%20IGN*false*image/jpeg*false*false*true,WMTS*https://www.ign.es/wmts/pnoa-ma?*OI.OrthoimageCoverage*GoogleMapsCompatible*Imagen%20(PNOA)*false*image/png*false*false*true
``` -->

```
https://componentes.idee.es/api-idee/?backimglayer=TR*!true*!true*!Capas%20de%20fondo*!true
```
### Ejemplo de uso API-REST en base64

Para la codificación en base64 del objeto con los parámetros del plugin podemos hacer uso de la utilidad IDEE.utils.encodeBase64.
Ejemplo:
```javascript
IDEE.utils.encodeBase64(obj_params);
```

Ejemplo de constructor:
```javascript
{
  position: "right",
  collapsed: true,
  order: 0,
  tooltip: "Capas de fondo",
  layerVisibility: true,
  columnsNumber: 0,
  empty: true,
  ids: "mapa,hibrido",
  titles: "Mapa,Hibrido",
  previews:
    "https://componentes.idee.es/api-idee/plugins/backimglayer/images/svqmapa.png,https://componentes.idee.es/api-idee/plugins/backimglayer/images/svqhibrid.png",
  layers:
    "WMTS*https://www.ign.es/wmts/ign-base?*IGNBaseTodo*GoogleMapsCompatible*Mapa IGN*false*image/jpeg*false*false*true,WMTS*https://www.ign.es/wmts/pnoa-ma?*OI.OrthoimageCoverage*GoogleMapsCompatible*Imagen (PNOA)*false*image/png*false*false*true",
}
```
```
https://componentes.idee.es/api-idee?backimglayer=base64=eyJwb3NpdGlvbiI6IlRSIiwiY29sbGFwc2VkIjp0cnVlLCJjb2xsYXBzaWJsZSI6dHJ1ZSwidG9vbHRpcCI6IkNhcGFzIGRlIGZvbmRvIiwibGF5ZXJWaXNpYmlsaXR5Ijp0cnVlLCJjb2x1bW5zTnVtYmVyIjowLCJlbXB0eSI6dHJ1ZSwiaWRzIjoibWFwYSxoaWJyaWRvIiwidGl0bGVzIjoiTWFwYSxIaWJyaWRvIiwicHJldmlld3MiOiJodHRwczovL2NvbXBvbmVudGVzLmNuaWcuZXMvYXBpLWNvcmUvcGx1Z2lucy9iYWNraW1nbGF5ZXIvaW1hZ2VzL3N2cW1hcGEucG5nLGh0dHBzOi8vY29tcG9uZW50ZXMuY25pZy5lcy9hcGktY29yZS9wbHVnaW5zL2JhY2tpbWdsYXllci9pbWFnZXMvc3ZxaGlicmlkLnBuZyIsImxheWVycyI6IldNVFMqaHR0cHM6Ly93d3cuaWduLmVzL3dtdHMvaWduLWJhc2U/KklHTkJhc2VUb2RvKkdvb2dsZU1hcHNDb21wYXRpYmxlKk1hcGEgSUdOKmZhbHNlKmltYWdlL2pwZWcqZmFsc2UqZmFsc2UqdHJ1ZSxXTVRTKmh0dHBzOi8vd3d3Lmlnbi5lcy93bXRzL3Bub2EtbWE/Kk9JLk9ydGhvaW1hZ2VDb3ZlcmFnZSpHb29nbGVNYXBzQ29tcGF0aWJsZSpJbWFnZW4gKFBOT0EpKmZhbHNlKmltYWdlL3BuZypmYWxzZSpmYWxzZSp0cnVlIn0=
```


# Vista 3D (Cesium)

Con el núcleo de Cesium (por ejemplo, al cambiar de implementación con el control `implementationswitcher`) el plugin funciona igual y con los mismos parámetros que en OpenLayers.

- **Orden de las capas**: las capas de la opción elegida quedan siempre por debajo de las capas del usuario; la primera capa de la opción es la base y las demás se apilan encima.
- **Terreno**: cambiar la capa de fondo no quita el terreno.
- **Opciones no disponibles**: si la implementación no puede cargar alguna capa de una opción (por ejemplo, la capa rápida `QUICK*BTN_Completa_MapLibre` en Cesium), la opción se muestra deshabilitada con el aviso «No disponible en la implementación actual del mapa». Si es la opción inicial, se muestra la primera disponible.
- **Cambio de implementación**: se conservan la opción elegida, su visibilidad y las capas de `layerOpts` (métodos `getImplementationOptions()` y `getImplementationLayers()`, a los que llama el control `implementationswitcher`). El plugin vuelve a crear las capas de sus opciones, así que no se duplican. Las capas que la implementación de destino no admite se conservan y vuelven a estar disponibles al volver.
- **API-REST**: `getAPIRest()` incluye como `layerId` la opción elegida en ese momento.
- **Referencias al mapa**: al cambiar de implementación se crea un mapa nuevo con un plugin nuevo y el anterior se destruye. Si el código de la página guarda referencias al mapa o al plugin y las usa después del cambio, debe actualizarlas con el evento `IDEE.evt.IMPLEMENTATION_CHANGE` de `window`:

```javascript
window.addEventListener(IDEE.evt.IMPLEMENTATION_CHANGE, ({ detail }) => {
  map = detail.map;
  mp = map.getPlugins().find((plugin) => plugin.name === 'backimglayer');
});
```

Limitaciones:

- Si la opción elegida es la que se añade a partir de la capa base del mapa (parámetro `baseLayer` del mapa) y las opciones vienen de `ids`, `titles`, `previews` y `layers`, al cambiar de implementación se vuelve a la primera opción.

# Eventos

- **backimglayer:activeChanges**
    - Evento que se dispara al seleccionar una capa de fondo.
    - Expone, como parámetro devuelto, el **identificador** de la capa de fondo seleccionada.

```javascript
pluginbackimglayer.on('backimglayer:activeChanges', (data) => {
    console.log(data.activeLayerId);
});
```

# Ejemplo de uso

```javascript
const map = IDEE.map({
    container: 'map'
});

const mp = new IDEE.plugin.BackImgLayer({
    position: 'left',
    collapsed: true,
    order: 0,
    layerId: 0,
    columnsNumber: 2,
    layerVisibility: true,
    layerOpts: [{
        id: 'mapa',
        preview: 'plugins/backimglayer/images/svqmapa.png', // ruta relativa, edite por la deseada
        title: 'Mapa',
        layers: [new IDEE.layer.WMTS({
            url: 'http://www.ign.es/wmts/ign-base?',
            name: 'IGNBaseTodo',
            legend: 'Mapa IGN',
            matrixSet: 'GoogleMapsCompatible',
            isBase: true,
            displayInLayerSwitcher: false,
            queryable: false,
            visible: true,
            format: 'image/jpeg',
        })],
    },
    {
        id: 'imagen',
        title: 'Imagen',
        preview: 'plugins/backimglayer/images/svqimagen.png', // ruta relativa, edite por la deseada
        layers: [new IDEE.layer.WMTS({
            url: 'http://www.ign.es/wmts/pnoa-ma?',
            name: 'OI.OrthoimageCoverage',
            legend: 'Imagen (PNOA)',
            matrixSet: 'GoogleMapsCompatible',
            isBase: true,
            displayInLayerSwitcher: false,
            queryable: false,
            visible: true,
            format: 'image/jpeg',
        })],
    },
    {
        id: 'hibrido',
        title: 'Híbrido',
        preview: 'plugins/backimglayer/images/svqhibrid.png', // ruta relativa, edite por la deseada
        layers: [new IDEE.layer.WMTS({
                url: 'http://www.ign.es/wmts/pnoa-ma?',
                name: 'OI.OrthoimageCoverage',
                legend: 'Imagen (PNOA)',
                matrixSet: 'GoogleMapsCompatible',
                isBase: false,
                displayInLayerSwitcher: false,
                queryable: false,
                visible: true,
                format: 'image/png',
            }),
            new IDEE.layer.WMTS({
                url: 'http://www.ign.es/wmts/ign-base?',
                name: 'IGNBaseOrto',
                matrixSet: 'GoogleMapsCompatible',
                legend: 'Mapa IGN',
                isBase: true,
                displayInLayerSwitcher: false,
                queryable: false,
                visible: true,
                format: 'image/png',
            })
        ],
    },
    {
        id: 'lidar',
        preview: 'plugins/backimglayer/images/svqlidar.png', // ruta relativa, edite por la deseada
        title: 'LIDAR',
        layers: [new IDEE.layer.WMTS({
            url: 'https://wmts-mapa-lidar.idee.es/lidar?',
            name: 'EL.GridCoverageDSM',
            legend: 'Modelo Digital de Superficies LiDAR',
            matrixSet: 'GoogleMapsCompatible',
            isBase: true,
            displayInLayerSwitcher: false,
            queryable: false,
            visible: true,
            format: 'image/png',
        })],
    },
    ],
});

map.addPlugin(mp);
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

`test/dev.html` (`npm start`) carga el núcleo de API-IDEE desde el WAR desplegado en Tomcat (`http://localhost:8080/api-idee/`) y el plugin desde el código fuente. `test/prod.html` (`npm run test-build`) usa el núcleo de Tomcat y el plugin compilado en `dist/`.

Los mapas de `test/test.js` y de `test/prod.html` incluyen el control `implementationswitcher` para cambiar a mano entre OpenLayers y Cesium. Al cambiar a Cesium, el núcleo 3D se carga desde Tomcat y el plugin desde `dist/backimglayer.cesium.min.js`, así que antes hay que compilarlo con `npm run build`.

Las pruebas Playwright del plugin están en `test/playwright/ol` y `test/playwright/cesium` (`npm run test:playwright-ol`, `npm run test:playwright-cesium` o `npm run test:all`). Usan los bundles compilados del núcleo (`dist/`) y del plugin. Las pruebas comunes a las dos implementaciones están en `test/playwright/common`.

## 📂 Estructura del código / *Code scaffolding*

```any
/
├── src 📦                  # Código fuente
├── task 📁                 # EndPoints
├── test 📁                 # Testing
├── webpack-config 📁       # Webpack configs
└── ...
```

### Fachada e implementaciones

- `src/facade/js/backimglayer.js`: el plugin (opciones, botón, panel, ayuda y API-REST).
- `src/facade/js/backimglayercontrol.js`: la vista (miniaturas, eventos y accesibilidad). Importa su implementación con el alias `impl/backimglayercontrol`, que webpack resuelve a `src/impl/ol/js` o a `src/impl/cesium/js`.
- `src/facade/js/backgroundselection.js`: el modelo que elige, alterna y oculta las opciones y sustituye las capas de fondo del mapa. Solo usa la API de fachada del mapa, así que sirve para las dos implementaciones.
- `src/facade/js/backgroundoptions.js`: la conversión entre los parámetros REST (`ids`, `titles`, `previews`, `layers`) y las opciones.
- Las implementaciones OpenLayers y Cesium no necesitan código propio.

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
[Consulta el api resourcePlugin](https://componentes.idee.es/api-idee/api/actions/resourcesPlugins?name=backimglayer)