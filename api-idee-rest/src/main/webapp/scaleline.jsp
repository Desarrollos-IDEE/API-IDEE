<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" %>
    <%@ page import="es.api_idee.plugins.PluginsManager" %>
        <%@ page import="java.util.Map" %>

            <!DOCTYPE html>
            <html lang="en">

            <head>
                <meta charset="UTF-8">
                <meta name="viewport"
                    content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0">
                <meta http-equiv="X-UA-Compatible" content="IE=edge" />
                <meta name="idee" content="yes">
                <title>Visor base</title>
                <link type="text/css" rel="stylesheet" href="assets/css/apiidee.ol.min.css">
                <link href="plugins/sharemap/sharemap.ol.min.css" rel="stylesheet" />
                </link>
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
                            <label for="selectPosicion" title="Posición del Control">Posición del panel
                                "position"</label>
                            <select name="position" id="selectPosicion">
                                <option value="" selected="selected"></option>
                                <option value="left">Izquierda (left)</option>
                                <option value="right">Derecha (right)</option>
                                <option value="center-top-left">Centro superior izquierdo (center-top-left)</option>
                                <option value="center-top-right">Centro superior derecho (center-top-right)</option>
                                <option value="center-bottom-left">Centro inferior izquierdo (center-bottom-left)
                                </option>
                                <option value="center-bottom-right">Centro inferior derecho (center-bottom-left)
                                </option>
                                <option value="down">Abajo (down)</option>
                            </select>
                        </div>
                        <div>
                            <label for="inputOrder"
                                title="Define en que posición del panel debe aparecer en el conjunto de controles o plugins">Orden
                                entre controles / plugins "order"</label>
                            <input type="number" name="order" id="inputOrder" list="orderSug" value="-1">
                        </div>
                        <div>
                            <label for="inputTooltip" title="Título ilustrativo que aporta información adicional">Título
                                "tooltip"</label>
                            <input type="text" name="tooltip" id="inputTooltip" list="tooltipSug" value="">
                        </div>
                        <div>
                            <label for="selectUnits" title="Unidades de la escala. Por defecto: metric">Unidades
                                "vendorOptions.units"</label>
                            <select name="units" id="selectUnits">
                                <option value="" selected="selected"></option>
                                <option value="metric">metric</option>
                                <option value="imperial">imperial</option>
                                <option value="nautical">nautical</option>
                                <option value="us">us</option>
                                <option value="degrees">degrees</option>
                            </select>
                        </div>
                        <div>
                            <label for="inputMinWidth" title="Anchura mínima en píxeles. Por defecto: 64">Ancho mínimo
                                "vendorOptions.minWidth"</label>
                            <input type="number" name="minWidth" id="inputMinWidth" value="">
                        </div>
                        <div>
                            <label for="selectBar" title="Barra por tramos en lugar de línea. Por defecto: false">Barra
                                "vendorOptions.bar"</label>
                            <select name="bar" id="selectBar">
                                <option value="" selected="selected"></option>
                                <option value="true">true</option>
                                <option value="false">false</option>
                            </select>
                        </div>
                        <div>
                            <label for="inputSteps" title="Número de tramos de la barra. Por defecto: 4">Tramos
                                "vendorOptions.steps"</label>
                            <input type="number" name="steps" id="inputSteps" value="">
                        </div>
                        <div>
                            <label for="selectText" title="Escala numérica sobre la barra. Por defecto: false">Texto
                                "vendorOptions.text"</label>
                            <select name="text" id="selectText">
                                <option value="" selected="selected"></option>
                                <option value="true">true</option>
                                <option value="false">false</option>
                            </select>
                        </div>
                    </div>
                    <div class="m-test-buttons">
                        <button name="eliminar control" class="m-test-button" id="removeButton">Eliminar
                            Control</button>
                    </div>
                </div>
                <div id="mapjs" class="m-container"></div>
                <script type="text/javascript" src="vendor/browser-polyfill.js"></script>
                <script type="text/javascript" src="js/apiidee.ol.min.js"></script>
                <script type="text/javascript" src="js/configuration.js"></script>
                <script type="text/javascript" src="plugins/sharemap/sharemap.ol.min.js"></script>
                <% String[] jsfiles=PluginsManager.getJSFiles(parameterMap); for (int i=0; i < jsfiles.length; i++) {
                    String jsfile=jsfiles[i]; %>
                    <script type="text/javascript" src="plugins/<%=jsfile%>"></script>

                    <% } %>
                        <script type="text/javascript">
                            const urlParams = new URLSearchParams(window.location.search);
                            IDEE.language.setLang(urlParams.get('language') || 'es');
                            let map = IDEE.map({
                                container: 'mapjs',
                                controls: ['scale', 'implementationswitcher'],
                                zoom: 5,
                                maxZoom: 20,
                                minZoom: 4,
                                center: [-467062.8225, 4683459.6216],
                            });
                            window.map = map;
                            window.addEventListener('idee:implementationchange', ({ detail }) => {
                                map = detail.map;
                                window.map = map;
                            });

                            const layerinicial = new IDEE.layer.WMS({
                                url: 'https://www.ign.es/wms-inspire/unidades-administrativas?',
                                name: 'AU.AdministrativeBoundary',
                                legend: 'Limite administrativo',
                                tiled: false,
                            }, {});

                            const layerUA = new IDEE.layer.WMS({
                                url: 'https://www.ign.es/wms-inspire/unidades-administrativas?',
                                name: 'AU.AdministrativeUnit',
                                legend: 'Unidad administrativa',
                                tiled: false
                            }, {});

                            const create = (options) => {
                                if (!map.hasControl(IDEE.control.ScaleLine.NAME)) {
                                    map.addControls(new IDEE.control.ScaleLine(options));
                                }
                            };

                            const remove = () => {
                                const ctrls = map.getControls(IDEE.control.ScaleLine.NAME);
                                if (ctrls.length === 1) map.removeControls(ctrls);
                            };

                            const selectPosition = document.getElementById('selectPosicion');
                            const inputTooltip = document.getElementById('inputTooltip');
                            const inputOrder = document.getElementById('inputOrder');
                            const selectUnits = document.getElementById('selectUnits');
                            const inputMinWidth = document.getElementById('inputMinWidth');
                            const selectBar = document.getElementById('selectBar');
                            const inputSteps = document.getElementById('inputSteps');
                            const selectText = document.getElementById('selectText');

                            const recreate = () => {
                                remove();
                                const options = {};

                                const position = selectPosition.options[selectPosition.selectedIndex].value;
                                if (position !== '') options.position = position;

                                if (inputTooltip.value !== '') options.tooltip = inputTooltip.value;

                                if (inputOrder.value !== undefined) options.order = Number(inputOrder.value);

                                const vendorOptions = {};
                                const units = selectUnits.options[selectUnits.selectedIndex].value;
                                if (units !== '') vendorOptions.units = units;
                                if (inputMinWidth.value !== '') vendorOptions.minWidth = Number(inputMinWidth.value);
                                const bar = selectBar.options[selectBar.selectedIndex].value;
                                if (bar !== '') vendorOptions.bar = (bar === 'true');
                                if (inputSteps.value !== '') vendorOptions.steps = Number(inputSteps.value);
                                const text = selectText.options[selectText.selectedIndex].value;
                                if (text !== '') vendorOptions.text = (text === 'true');
                                options.vendorOptions = vendorOptions;

                                create(options);
                            };

                            [
                                selectPosition,
                                inputTooltip,
                                inputOrder,
                                selectUnits,
                                inputMinWidth,
                                selectBar,
                                inputSteps,
                                selectText,
                            ].forEach((ctrl) => {
                                ctrl.addEventListener('change', recreate);
                            });

                            const removeButton = document.getElementById('removeButton');
                            removeButton.addEventListener('click', () => {
                                remove();
                            });

                            recreate();

                            map.addLayers([layerinicial, layerUA]);
                            let mp = new IDEE.plugin.ShareMap({
                                baseUrl: window.location.href.substring(0, window.location.href.indexOf('api-idee')) + "api-idee/",
                                position: "right",
                            });
                            map.addPlugin(mp);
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