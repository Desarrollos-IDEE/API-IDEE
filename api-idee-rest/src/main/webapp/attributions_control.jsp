<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" %>
    <%@ page import="es.api_idee.plugins.PluginsManager" %>
        <%@ page import="java.util.Map" %>

            <!DOCTYPE html>
            <html lang="es">

            <head>
                <meta charset="UTF-8">
                <meta name="viewport"
                    content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0">
                <meta http-equiv="X-UA-Compatible" content="IE=edge" />
                <meta name="idee" content="yes">
                <title>Control attributions</title>
                <link type="text/css" rel="stylesheet" href="assets/css/apiidee.ol.min.css">
                <link href="plugins/backimglayer/backimglayer.ol.min.css" rel="stylesheet" />
                <link href="plugins/layerswitcher/layerswitcher.ol.min.css" rel="stylesheet" />
                <% Map<String, String[]> parameterMap = request.getParameterMap();
                    PluginsManager.init (getServletContext());
                    String[] cssfiles = PluginsManager.getCSSFiles(parameterMap);
                    for (int i = 0; i < cssfiles.length; i++) { String cssfile=cssfiles[i]; %>
                        <link type="text/css" rel="stylesheet" href="plugins/<%=cssfile%>">
                        </link>
                        <% } %>
            </head>

            <body>
                <div class="m-api-idee-test-form-frame">
                    <div class="m-test-form">
                        <div>
                            <label for="selectPosition" title="Posición del panel del control. Por defecto: left">Posición del panel "position"</label>
                            <select name="position" id="selectPosition">
                                <option value="" selected="selected"></option>
                                <option value="left">Izquierda (left)</option>
                                <option value="right">Derecha (right)</option>
                                <option value="center-top-left">Centro superior izquierdo (center-top-left)</option>
                                <option value="center-top-right">Centro superior derecho (center-top-right)</option>
                                <option value="center-bottom-left">Centro inferior izquierdo (center-bottom-left)</option>
                                <option value="center-bottom-right">Centro inferior derecho (center-bottom-right)</option>
                                <option value="down">Abajo (down)</option>
                            </select>
                        </div>
                        <div>
                            <label for="inputOrder" title="Orden de tabulación del control y de sus enlaces">Orden de tabulación "order"</label>
                            <input type="number" name="order" id="inputOrder" value="">
                        </div>
                        <div>
                            <label for="selectCollapsed" title="Por defecto: el valor de collapsible">Panel colapsado "collapsed"</label>
                            <select name="collapsed" id="selectCollapsed">
                                <option value=""></option>
                                <option value="true">true</option>
                                <option value="false" selected="selected">false</option>
                            </select>
                        </div>
                        <div>
                            <label for="selectCollapsible" title="Por defecto: true">Panel colapsable "collapsible"</label>
                            <select name="collapsible" id="selectCollapsible">
                                <option value="" selected="selected"></option>
                                <option value="true">true</option>
                                <option value="false">false</option>
                            </select>
                        </div>
                        <div>
                            <label for="inputTooltip" title="Texto del botón del panel. Por defecto: la traducción del título">Texto informativo "tooltip"</label>
                            <input type="text" name="tooltip" id="inputTooltip" value="">
                        </div>
                        <div>
                            <label for="inputTitle" title="Título del panel. Por defecto: el valor de tooltip">Título del panel "title"</label>
                            <input type="text" name="title" id="inputTitle" value="">
                        </div>
                        <div>
                            <label for="selectTranslucentPanel" title="Panel translúcido. Por defecto: false">Panel translúcido "translucentPanel"</label>
                            <select name="translucentPanel" id="selectTranslucentPanel">
                                <option value="" selected="selected"></option>
                                <option value="true">true</option>
                                <option value="false">false</option>
                            </select>
                        </div>
                        <div>
                            <label for="selectInlineText" title="Atribuciones en una única línea. Por defecto: false">Texto en una línea "inlineText"</label>
                            <select name="inlineText" id="selectInlineText">
                                <option value="" selected="selected"></option>
                                <option value="true">true</option>
                                <option value="false">false</option>
                            </select>
                        </div>
                        <div>
                            <label for="inputUrlAttribute" title="Texto que se añade al final de la atribución del mapa. Por defecto: Gobierno de España">Texto final "urlAttribute"</label>
                            <input type="text" name="urlAttribute" id="inputUrlAttribute" value="">
                        </div>
                        <div>
                            <label for="inputUrl" title="Fichero de atribuciones por zona del mapa. Por defecto: el KML del PNOA. false no carga ninguno">Fichero por zona "url"</label>
                            <input type="text" name="url" id="inputUrl" list="urlSug" value="">
                            <datalist id="urlSug">
                                <option value="https://componentes.idee.es/estaticos/Datos/reconocimientos/WMTS_PNOA_20170220/atribucionPNOA_Url.kml">KML del PNOA</option>
                                <option value="false">Sin fichero</option>
                            </datalist>
                        </div>
                        <div>
                            <label for="selectType" title="Tipo del fichero de url. Por defecto: kml">Tipo de fichero "type"</label>
                            <select name="type" id="selectType">
                                <option value="" selected="selected"></option>
                                <option value="kml">kml</option>
                                <option value="kmz">kmz</option>
                                <option value="geojson">geojson</option>
                            </select>
                        </div>
                        <div>
                            <label for="inputLayerName" title="Nombre de la capa de atribuciones por zona. Por defecto: attributions">Capa de zonas "layerName"</label>
                            <input type="text" name="layerName" id="inputLayerName" value="">
                        </div>
                        <div>
                            <label for="selectLayer" title="Capa vectorial de zonas; sustituye a url, type y layerName">Capa de zonas propia "layer"</label>
                            <select name="layer" id="selectLayer">
                                <option value="" selected="selected"></option>
                                <option value="zonas">Zonas norte y sur (GeoJSON de ejemplo)</option>
                            </select>
                        </div>
                        <div>
                            <label for="inputScale" title="Escala por debajo de la cual se muestran las atribuciones por zona. Por defecto: 10000">Escala de las zonas "scale"</label>
                            <input type="number" name="scale" id="inputScale" list="scaleSug" min="0" value="">
                            <datalist id="scaleSug">
                                <option value="10000"></option>
                                <option value="500000"></option>
                                <option value="5000000"></option>
                                <option value="100000000"></option>
                            </datalist>
                        </div>
                        <div>
                            <label for="inputAttributionParam" title="Atributo de las zonas con el texto. Por defecto: atribucion">Atributo del texto "attributionParam"</label>
                            <input type="text" name="attributionParam" id="inputAttributionParam" list="attributionParamSug" value="">
                            <datalist id="attributionParamSug">
                                <option value="atribucion"></option>
                                <option value="nombre"></option>
                            </datalist>
                        </div>
                        <div>
                            <label for="inputUrlParam" title="Atributo de las zonas con la URL. Por defecto: url">Atributo de la URL "urlParam"</label>
                            <input type="text" name="urlParam" id="inputUrlParam" list="urlParamSug" value="">
                            <datalist id="urlParamSug">
                                <option value="url"></option>
                                <option value="enlace"></option>
                            </datalist>
                        </div>
                        <div>
                            <label for="inputDefaultAttribution" title="Atribución del mapa cuando no hay ninguna por zona. false no la muestra">Atribución por defecto "defaultAttribution"</label>
                            <input type="text" name="defaultAttribution" id="inputDefaultAttribution" list="defaultAttributionSug" value="">
                            <datalist id="defaultAttributionSug">
                                <option value="Instituto Geográfico Nacional"></option>
                                <option value="false">Sin atribución por defecto</option>
                            </datalist>
                        </div>
                        <div>
                            <label for="inputDefaultURL" title="URL de la atribución por defecto y de las zonas sin URL. Por defecto: https://www.ign.es/">URL por defecto "defaultURL"</label>
                            <input type="url" name="defaultURL" id="inputDefaultURL" value="">
                        </div>
                        <div>
                            <label for="selectCollections" title="Atribuciones añadidas con el control">Colección "collectionsAttributions"</label>
                            <select name="collectionsAttributions" id="selectCollections">
                                <option value="" selected="selected"></option>
                                <option value="texto">Texto</option>
                                <option value="html">HTML</option>
                                <option value="objeto">Objeto con nombre, descripción y URL</option>
                                <option value="zonas">Objeto con fichero por zona</option>
                                <option value="todas">Todas</option>
                            </select>
                        </div>
                    </div>
                    <div class="m-test-buttons">
                        <button type="button" class="m-test-button" id="removeButton">Eliminar control</button>
                        <button type="button" class="m-test-button" id="addSamples">Añadir capas de ejemplo</button>
                        <button type="button" class="m-test-button" id="removeSamples">Quitar capas de ejemplo</button>
                        <button type="button" class="m-test-button" id="addLayerOSM">Añadir capa OSM</button>
                        <button type="button" class="m-test-button" id="removeLayerOSM">Eliminar capa OSM</button>
                        <button type="button" class="m-test-button" id="addManual">Añadir atribución manual</button>
                        <button type="button" class="m-test-button" id="removeManual">Quitar atribución manual</button>
                    </div>
                </div>
                <div id="mapjs" class="m-container"></div>
                <script type="text/javascript" src="vendor/browser-polyfill.js"></script>
                <script type="text/javascript" src="js/apiidee.ol.min.js"></script>
                <script type="text/javascript" src="js/configuration.js"></script>
                <script type="text/javascript" src="plugins/backimglayer/backimglayer.ol.min.js"></script>
                <script type="text/javascript" src="plugins/layerswitcher/layerswitcher.ol.min.js"></script>
                <% String[] jsfiles=PluginsManager.getJSFiles(parameterMap); for (int i=0; i < jsfiles.length; i++) {
                    String jsfile=jsfiles[i]; %>
                    <script type="text/javascript" src="plugins/<%=jsfile%>"></script>

                    <% } %>
                        <script type="text/javascript">
                            const urlParams = new URLSearchParams(window.location.search);
                            const PREVIEWS = 'plugins/backimglayer/images';
                            const OSM_NAME = 'OSM';
                            const ZONES_LAYER = 'zonas_cp009';
                            const MANUAL_ID = 'cp009-manual';
                            const IGN_WMS = 'https://www.ign.es/wms-inspire/unidades-administrativas?';

                            const byId = (id) => document.getElementById(id);
                            const selectPosition = byId('selectPosition');
                            const inputOrder = byId('inputOrder');
                            const selectCollapsed = byId('selectCollapsed');
                            const selectCollapsible = byId('selectCollapsible');
                            const inputTooltip = byId('inputTooltip');
                            const inputTitle = byId('inputTitle');
                            const selectTranslucentPanel = byId('selectTranslucentPanel');
                            const selectInlineText = byId('selectInlineText');
                            const inputUrlAttribute = byId('inputUrlAttribute');
                            const inputUrl = byId('inputUrl');
                            const selectType = byId('selectType');
                            const inputLayerName = byId('inputLayerName');
                            const selectLayer = byId('selectLayer');
                            const inputScale = byId('inputScale');
                            const inputAttributionParam = byId('inputAttributionParam');
                            const inputUrlParam = byId('inputUrlParam');
                            const inputDefaultAttribution = byId('inputDefaultAttribution');
                            const inputDefaultURL = byId('inputDefaultURL');
                            const selectCollections = byId('selectCollections');

                            const pnoaZones = () => IDEE.config.STATIC_RESOURCES_URL + '/Datos/reconocimientos/WMTS_PNOA_20170220/atribucionPNOA_Url.kml';

                            const polygon = (id, properties, [minX, minY, maxX, maxY]) => ({
                                type: 'Feature',
                                id,
                                properties,
                                geometry: {
                                    type: 'Polygon',
                                    coordinates: [[[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]]],
                                },
                            });

                            const points = (coordinates) => ({
                                type: 'FeatureCollection',
                                features: coordinates.map((coordinate, index) => ({
                                    type: 'Feature',
                                    id: 'p' + index,
                                    properties: { nombre: 'Punto ' + (index + 1) },
                                    geometry: { type: 'Point', coordinates: coordinate },
                                })),
                            });

                            const zonesLayer = () => new IDEE.layer.GeoJSON({
                                name: ZONES_LAYER,
                                legend: 'Zonas de ejemplo',
                                source: {
                                    type: 'FeatureCollection',
                                    features: [
                                        polygon('norte', {
                                            atribucion: 'Zona norte (capa layer)',
                                            url: 'https://www.ign.es/',
                                            nombre: 'Zona norte (atributo nombre)',
                                            enlace: 'https://www.idee.es/',
                                        }, [-9.5, 40, 4.5, 44]),
                                        polygon('sur', {
                                            atribucion: 'Zona sur (capa layer)',
                                            url: 'https://www.idee.es/',
                                            nombre: 'Zona sur (atributo nombre)',
                                            enlace: 'https://www.ign.es/',
                                        }, [-18.5, 27.5, 4.5, 40]),
                                    ],
                                },
                            });

                            const COLLECTIONS = {
                                texto: () => ['Colección: atribución de texto'],
                                html: () => ['<a href="https://www.idee.es/" target="_blank" rel="noopener noreferrer">Colección: atribución HTML (IDEE)</a>'],
                                objeto: () => [{
                                    name: 'Colección: objeto',
                                    description: 'Atribución de objeto de la colección',
                                    url: 'https://www.idee.es/',
                                }],
                                zonas: () => [{
                                    name: 'Colección: zonas del PNOA',
                                    url: 'https://pnoa.ign.es/',
                                    contentAttributions: pnoaZones(),
                                    contentType: 'kml',
                                }],
                            };
                            COLLECTIONS.todas = () => ['texto', 'html', 'objeto', 'zonas'].flatMap((key) => COLLECTIONS[key]());

                            const sampleLayers = () => [
                                new IDEE.layer.WMS({
                                    url: IGN_WMS,
                                    name: 'AU.AdministrativeBoundary',
                                    legend: 'Límites (atribución de objeto)',
                                    tiled: false,
                                    attribution: {
                                        name: 'Límites administrativos',
                                        description: 'Límites administrativos © Instituto Geográfico Nacional',
                                        url: 'https://www.ign.es/',
                                    },
                                }),
                                new IDEE.layer.WMS({
                                    url: IGN_WMS,
                                    name: 'AU.AdministrativeUnit',
                                    legend: 'Unidades (atribución HTML)',
                                    tiled: false,
                                    attribution: '<a href="https://www.ign.es/" target="_blank" rel="noopener noreferrer">Unidades administrativas © IGN</a>',
                                }),
                                new IDEE.layer.WMS({
                                    url: 'https://www.ign.es/wms-inspire/pnoa-ma?',
                                    name: 'OI.OrthoimageCoverage',
                                    legend: 'PNOA (atribución por zonas)',
                                    visibility: false,
                                    attribution: {
                                        name: 'PNOA por zonas',
                                        url: 'https://pnoa.ign.es/',
                                        contentAttributions: pnoaZones(),
                                        contentType: 'kml',
                                    },
                                }, { opacity: 0.6 }),
                                new IDEE.layer.GeoJSON({
                                    name: 'puntos_texto',
                                    legend: 'Puntos (atribución de texto)',
                                    source: points([[-3.7, 40.4], [-0.38, 39.47], [2.17, 41.39]]),
                                    attribution: 'Puntos de ejemplo: atribución de texto',
                                }),
                                new IDEE.layer.LayerGroup({
                                    name: 'grupo_atribuciones',
                                    legend: 'Grupo (atribuciones de los hijos)',
                                    layers: [
                                        new IDEE.layer.GeoJSON({
                                            name: 'hijo_texto',
                                            legend: 'Hijo con texto',
                                            source: points([[-5.98, 37.39]]),
                                            attribution: 'Hijo del grupo: atribución de texto',
                                        }),
                                        new IDEE.layer.GeoJSON({
                                            name: 'hijo_objeto',
                                            legend: 'Hijo con objeto',
                                            source: points([[-8.54, 42.88]]),
                                            attribution: {
                                                name: 'Hijo del grupo',
                                                description: 'Atribución de objeto de un hijo del grupo',
                                                url: 'https://www.idee.es/',
                                            },
                                        }),
                                    ],
                                }),
                            ];

                            const SAMPLE_LEGENDS = [
                                'Límites (atribución de objeto)',
                                'Unidades (atribución HTML)',
                                'PNOA (atribución por zonas)',
                                'Puntos (atribución de texto)',
                                'Grupo (atribuciones de los hijos)',
                            ];

                            const wmts = (url, name, legend, attribution, isBase = true) => new IDEE.layer.WMTS({
                                url,
                                name,
                                legend,
                                matrixSet: 'GoogleMapsCompatible',
                                isBase,
                                displayInLayerSwitcher: false,
                                queryable: false,
                                visible: true,
                                format: isBase ? 'image/jpeg' : 'image/png',
                                attribution,
                            });

                            const baseOptions = () => [
                                {
                                    id: 'mapa',
                                    title: 'Mapa IGN (regla del IGN)',
                                    preview: PREVIEWS + '/svqmapa.png',
                                    layers: [wmts('https://www.ign.es/wmts/ign-base?', 'IGNBaseTodo', 'Mapa IGN', { url: 'https://www.scne.es/' })],
                                },
                                {
                                    id: 'imagen',
                                    title: 'Imagen (regla por zoom)',
                                    preview: PREVIEWS + '/svqimagen.png',
                                    layers: [wmts('https://www.ign.es/wmts/pnoa-ma?', 'OI.OrthoimageCoverage', 'Imagen', { url: 'https://pnoa.ign.es/' })],
                                },
                                {
                                    id: 'hibrido',
                                    title: 'Híbrido (dos capas)',
                                    preview: PREVIEWS + '/svqhibrid.png',
                                    layers: [
                                        wmts('https://www.ign.es/wmts/pnoa-ma?', 'OI.OrthoimageCoverage', 'Imagen', { url: 'https://pnoa.ign.es/' }),
                                        wmts('https://www.ign.es/wmts/ign-base?', 'IGNBaseOrto', 'Toponimia', 'Toponimia © Instituto Geográfico Nacional', false),
                                    ],
                                },
                                {
                                    id: 'raster',
                                    title: 'Mapa ráster (texto)',
                                    preview: 'https://www.ign.es/wmts/mapa-raster?layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix=6&TileCol=31&TileRow=24',
                                    layers: [wmts('https://www.ign.es/wmts/mapa-raster?', 'MTN', 'Mapa ráster', 'Mapa Topográfico Nacional © Instituto Geográfico Nacional')],
                                },
                                {
                                    id: 'pnoa_tms',
                                    title: 'PNOA TMS (HTML)',
                                    preview: 'https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/14/7896/10319.jpeg',
                                    layers: [new IDEE.layer.XYZ({
                                        url: 'https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{-y}.jpeg',
                                        name: 'PNOA-MA',
                                        legend: 'PNOA TMS',
                                        projection: 'EPSG:3857',
                                        isBase: true,
                                        displayInLayerSwitcher: false,
                                        queryable: false,
                                        visible: true,
                                        maxZoom: 19,
                                        attribution: '<a href="https://pnoa.ign.es/" target="_blank" rel="noopener noreferrer">PNOA © IGN</a>',
                                    })],
                                },
                                {
                                    id: 'osm',
                                    title: 'OpenStreetMap (objeto)',
                                    preview: PREVIEWS + '/view.png',
                                    layers: [new IDEE.layer.OSM({
                                        name: 'osm_fondo', legend: 'OpenStreetMap', isBase: true, displayInLayerSwitcher: false,
                                    })],
                                },
                            ];

                            const selected = (select) => select.options[select.selectedIndex].value;
                            const bool = (select) => (selected(select) === '' ? undefined : selected(select) === 'true');
                            const text = (input) => (input.value.trim() === '' ? undefined : input.value.trim());
                            const textOrFalse = (input) => (text(input) === 'false' ? false : text(input));
                            const number = (input) => (input.value === '' ? undefined : Number(input.value));

                            const readOptions = () => {
                                const options = {
                                    position: selected(selectPosition) || undefined,
                                    order: number(inputOrder),
                                    collapsed: bool(selectCollapsed),
                                    collapsible: bool(selectCollapsible),
                                    tooltip: text(inputTooltip),
                                    title: text(inputTitle),
                                    translucentPanel: bool(selectTranslucentPanel),
                                    inlineText: bool(selectInlineText),
                                    urlAttribute: text(inputUrlAttribute),
                                    url: textOrFalse(inputUrl),
                                    type: selected(selectType) || undefined,
                                    layerName: text(inputLayerName),
                                    layer: selected(selectLayer) === 'zonas' ? zonesLayer() : undefined,
                                    scale: number(inputScale),
                                    attributionParam: text(inputAttributionParam),
                                    urlParam: text(inputUrlParam),
                                    defaultAttribution: textOrFalse(inputDefaultAttribution),
                                    defaultURL: text(inputDefaultURL),
                                    collectionsAttributions: COLLECTIONS[selected(selectCollections)]?.(),
                                };
                                return Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));
                            };

                            const remove = () => {
                                const controls = map.getControls(IDEE.control.Attributions.NAME);
                                if (controls.length > 0) map.removeControls(controls);
                                const zones = map.getLayers().filter((layer) => layer.name === ZONES_LAYER);
                                if (zones.length > 0) map.removeLayers(zones);
                            };

                            const recreate = () => {
                                remove();
                                map.addControls(new IDEE.control.Attributions(readOptions()));
                            };

                            const addSamples = () => {
                                const present = map.getLayers().map((layer) => layer.legend);
                                map.addLayers(sampleLayers().filter((layer) => !present.includes(layer.legend)));
                            };

                            const removeSamples = () => {
                                const samples = map.getLayers().filter((layer) => SAMPLE_LEGENDS.includes(layer.legend));
                                if (samples.length > 0) map.removeLayers(samples);
                            };

                            const addOSM = () => {
                                if (!map.getLayers().some((layer) => layer.name === OSM_NAME)) {
                                    map.addLayers(new IDEE.layer.OSM({ name: OSM_NAME, legend: 'OSM (atribución de objeto por defecto)' }));
                                }
                            };

                            const removeOSM = () => {
                                const layers = map.getLayers().filter((layer) => layer.name === OSM_NAME);
                                if (layers.length > 0) map.removeLayers(layers);
                            };

                            IDEE.config.baseLayer = [];
                            IDEE.language.setLang(urlParams.get('language') || 'es');

                            let map = IDEE.map({
                                container: 'mapjs',
                                controls: ['scale', 'implementationswitcher'],
                                layers: [],
                                zoom: 6,
                                maxZoom: 20,
                                minZoom: 4,
                                center: [-411884, 4895000],
                            });
                            window.map = map;
                            window.addEventListener(IDEE.evt.IMPLEMENTATION_CHANGE, ({ detail }) => {
                                map = detail.map;
                                window.map = map;
                            });

                            [
                                selectPosition, inputOrder, selectCollapsed, selectCollapsible, inputTooltip, inputTitle,
                                selectTranslucentPanel, selectInlineText, inputUrlAttribute, inputUrl, selectType,
                                inputLayerName, selectLayer, inputScale, inputAttributionParam, inputUrlParam,
                                inputDefaultAttribution, inputDefaultURL, selectCollections,
                            ].forEach((field) => field.addEventListener('change', recreate));

                            byId('removeButton').addEventListener('click', remove);
                            byId('addSamples').addEventListener('click', addSamples);
                            byId('removeSamples').addEventListener('click', removeSamples);
                            byId('addLayerOSM').addEventListener('click', addOSM);
                            byId('removeLayerOSM').addEventListener('click', removeOSM);
                            byId('addManual').addEventListener('click', () => map.addAttribution({
                                id: MANUAL_ID,
                                name: 'Atribución manual',
                                description: 'Añadida con map.addAttribution',
                                url: 'https://www.idee.es/',
                            }));
                            byId('removeManual').addEventListener('click', () => map.removeAttribution(MANUAL_ID));

                            recreate();
                            addSamples();
                            map.addPlugin(new IDEE.plugin.BackImgLayer({
                                position: 'right',
                                collapsed: false,
                                columnsNumber: 3,
                                layerId: 0,
                                empty: true,
                                layerOpts: baseOptions(),
                            }));
                            map.addPlugin(new IDEE.plugin.Layerswitcher({
                                position: 'left',
                                collapsed: false,
                                isMoveLayers: true,
                            }));
                        </script>
            </body>

            <!-- Global site tag (gtag.js) - Google Analytics -->
            <script async src="https://www.googletagmanager.com/gtag/js?id=G-19NTRSBP21"></script>
            <script>
                window.dataLayer = window.dataLayer || [];
                function gtag() { dataLayer.push(arguments); }
                gtag('js', new Date());
                gtag('config', 'G-19NTRSBP21');
            </script>

            </html>
