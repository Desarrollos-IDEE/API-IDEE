# IDEE.plugin.selectionzoom

Plugin que permite la elección del área geográfica de la capa de fondo. Existen varias vistas predefinidas disponibles.

|  Herramienta abierta  |Herramienta cerrada
|:----:|:----:|
|![Selectionzoom abierto](./src/facade/assets/images/selectionzoom-abierto.png)|![Selectionzoom cerrado](./src/facade/assets/images/selectionzoom-cerrado.png)|

# Dependencias

Para que el plugin funcione correctamente es necesario importar las siguientes dependencias en el documento html:

Para uso de implementación OpenLayers:
- **selectionzoom.ol.min.js**
- **selectionzoom.ol.min.css**

Para uso de implementación Cesium:
- **selectionzoom.cesium.min.js**
- **selectionzoom.cesium.min.css**

```html
 <link href="https://componentes.idee.es/api-idee/plugins/selectionzoom/selectionzoom.ol.min.css" rel="stylesheet" />
 <script type="text/javascript" src="https://componentes.idee.es/api-idee/plugins/selectionzoom/selectionzoom.ol.min.js"></script>
```

# Uso del histórico de versiones

Existe un histórico de versiones de todos los plugins de API-IDEE en [api-idee-legacy](https://github.com/Desarrollos-IDEE/API-IDEE/tree/master/api-idee-legacy/plugins) para hacer uso de versiones anteriores.
Ejemplo:
```html
 <link href="https://componentes.idee.es/api-idee/plugins/selectionzoom/selectionzoom-1.0.0.ol.min.css" rel="stylesheet" />
 <script type="text/javascript" src="https://componentes.idee.es/api-idee/plugins/selectionzoom/selectionzoom-1.0.0.ol.min.js"></script>
```

# Parámetros

El constructor se inicializa con un JSON de options con los siguientes atributos:

- **position**:  Ubicación del plugin sobre el mapa.
  - 'left' (LEFT) - A la izquierda.
  - 'right' (RIGHT) - A la derecha.
- **collapsed**: Indica si el plugin viene colapsado de entrada (true/false). Por defecto: true.
- **collapsible**: Indica si el plugin puede abrirse y cerrarse (true) o si permanece siempre abierto (false). Por defecto: true.
- **order**: Determina la prioridad visual dentro del contenedor. Un valor más alto desplaza el botón hacia el final del flujo.
- **tooltip**: Texto que se muestra al dejar el ratón encima del plugin. Por defecto: Vistas predefinidas.
- **options**: Lista con las vistas predefinidas. Por defecto: Península, Canarias, Baleares, Ceuta y Melilla. Cada vista es un objeto con:
  - **id** (opcional): identificador de la vista (texto o número). Si falta, se genera uno a partir de su posición. No puede repetirse: si se repite, solo vale la primera vista con ese id.
  - **title** (opcional): nombre que se muestra en el panel, tal cual se indica (no se traduce). Si falta, se muestra el id.
  - **preview** (opcional): ruta, absoluta o relativa, de la imagen de previsualización. Si falta, la vista se muestra sin imagen.
  - Una de estas dos modalidades espaciales, que no pueden mezclarse:
    - **bbox**: extensión `[minX, minY, maxX, maxY]` a la que se ajusta la vista, con los mínimos menores que los máximos.
    - **center** + **zoom**: punto central `[x, y]` o `[x, y, z]` y nivel de zoom (número mayor o igual que 0). Las dos propiedades son obligatorias en esta modalidad.

## Sistema de referencia y formatos

- **bbox** y **center** se indican siempre en **EPSG:3857**, sea cual sea la proyección del mapa. En OpenLayers se transforman a la proyección del mapa y en Cesium a EPSG:4979 (longitud y latitud).
- Las coordenadas pueden ser un array de números o una cadena con los valores separados por comas o espacios (por ejemplo, `'-1844272.6, 3228700.1'`). **zoom** admite también una cadena numérica.
- **options** puede recibirse también como cadena JSON (parámetro posicional de la API REST).

| Configuración espacial | Resultado |
|---|---|
| `bbox` válido | Aceptada |
| `center` + `zoom` válidos | Aceptada |
| `center` sin `zoom` / `zoom` sin `center` | Rechazada |
| `bbox` junto a `center` o `zoom` | Rechazada |
| Sin modalidad espacial | Rechazada |

Las vistas rechazadas no se muestran y sus errores se notifican juntos en un diálogo. El resto de vistas siguen funcionando.

## Coordenada Z y zoom en 3D

- En **OpenLayers** la Z de **center** se ignora: la vista es la misma que con `[x, y]`.
- En **Cesium**, la Z es la altura del punto de destino en metros sobre el elipsoide (la componente vertical de EPSG:4979). Si no se indica, se usa la altura del terreno en ese punto y, si el mapa no tiene terreno, 0.
- En **Cesium**, **zoom** fija la distancia de la cámara al punto de destino, con la misma tabla de niveles de zoom que usa el mapa en 3D. La cámara se coloca en vertical sobre el destino y orientada al norte. La escala resultante es aproximada y no coincide exactamente con la del mismo zoom en OpenLayers.
- Con **bbox**, la cámara de Cesium se coloca en vertical y orientada al norte para ver la extensión completa.

# Ejemplo de uso

```javascript
   const map = IDEE.map({
     container: 'map'
   });

   const mp = new IDEE.plugin.SelectionZoom({
    position: 'left',
    collapsible: true,
    collapsed: true,
    order: 1,
    options: [
      {
        id: 'peninsula',
        title: 'Península',
        preview: 'https://componentes.idee.es/api-idee/plugins/selectionzoom/images/espana.png',
        bbox: [-1200091.444315327, 4348955.797933925, 365338.89496508264, 5441088.058207252]
      },
      {
        id: 'canarias',
        title: 'Canarias',
        preview: 'https://componentes.idee.es/api-idee/plugins/selectionzoom/images/canarias.png',
        center: '-1844272.618465, 3228700.074766',
        zoom: 8
      },
      {
        id: 'teide',
        center: [-1852634.6, 3283360.8, 3715],
        zoom: 13
      }
    ]
    });

   map.addPlugin(mp);
```

## Tabla de compatibilidad de versiones   
[Consulta el api resourcePlugin](https://componentes.idee.es/api-idee/api/actions/resourcesPlugins?name=selectionzoom)