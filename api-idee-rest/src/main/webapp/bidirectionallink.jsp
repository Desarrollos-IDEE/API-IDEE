<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8"%>
<%@ page import="es.api_idee.plugins.PluginsManager"%>
<%@ page import="java.util.Map"%>

<!DOCTYPE html>
<html lang="en">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0">
    <meta http-equiv="X-UA-Compatible" content="IE=edge" />
    <meta name="idee" content="yes">
    <title>Visor base</title>
    <link type="text/css" rel="stylesheet" href="assets/css/apiidee.ol.min.css">
        <link href="plugins/bidirectionallink/bidirectionallink.ol.min.css" rel="stylesheet" />
        <link href="plugins/layerswitcher/layerswitcher.ol.min.css" rel="stylesheet" />
    </link>
    <%
      Map<String, String[]> parameterMap = request.getParameterMap();
      PluginsManager.init (getServletContext());
      String[] cssfiles = PluginsManager.getCSSFiles(parameterMap);
      for (int i = 0; i < cssfiles.length; i++) {
         String cssfile = cssfiles[i];
        %>
        <link type="text/css" rel="stylesheet" href="plugins/<%=cssfile%>" />
        <%
    } %>
</head>

<body>
    <div class="m-api-idee-test-form-frame">
        <div class="m-test-form">
            <div>
                <label for="selectPosicion" title="Posición del plugin en el mapa (left, right)">Posición "position"</label>
                <select name="position" id="selectPosicion">
                    <option value="" selected="selected"></option>
                    <option value="left">Izquierda</option>
                    <option value="right">Derecha</option>
                </select>
            </div>
            <div>
                <label for="selectCollapsed" title="Indica si el panel empieza cerrado; se abre al cargar un GeoPackage con normativa">Colapsado "collapsed"</label>
                <select name="collapsed" id="selectCollapsed">
                    <option value="" selected="selected"></option>
                    <option value="true">true</option>
                    <option value="false">false</option>
                </select>
            </div>
            <div>
                <label for="inputOrder" title="Define en que posición del panel debe aparecer en el conjunto de controles o plugins">Orden entre controles / plugins "order"</label>
                <input type="number" name="order" id="inputOrder" value="-1">
            </div>
            <div>
                <label for="inputTooltip" title="Texto que aparece al pasar el ratón sobre el botón del plugin.">Título de la herramienta "tooltip"</label>
                <input type="text" name="tooltip" id="inputTooltip">
            </div>
        </div>
        <div class="m-test-buttons">
            <button name="eliminar" class="m-test-button" id="botonEliminar">Eliminar Plugin</button>
            <button name="cargar" class="m-test-button" id="botonCargar" title="GeoPackage con tablas visor_*. También se puede arrastrar al mapa o subir desde LayerSwitcher">Cargar GeoPackage</button>
            <button name="quitar" class="m-test-button" id="botonQuitar">Quitar GeoPackage</button>
            <input type="file" id="inputGpkg" accept=".gpkg" hidden>
        </div>
    </div>
    <div id="mapjs" class="m-container"></div>
    <script type="text/javascript" src="vendor/browser-polyfill.js"></script>
    <script type="text/javascript" src="js/apiidee.ol.min.js"></script>
    <script type="text/javascript" src="js/configuration.js"></script>
    <script type="text/javascript" src="plugins/bidirectionallink/bidirectionallink.ol.min.js"></script>
    <script type="text/javascript" src="plugins/layerswitcher/layerswitcher.ol.min.js"></script>
    <%
      String[] jsfiles = PluginsManager.getJSFiles(parameterMap);
      for (int i = 0; i < jsfiles.length; i++) {
         String jsfile = jsfiles[i];
        %>
        <script type="text/javascript" src="plugins/<%=jsfile%>"></script>
        <%
      }
    %>
    <script type="text/javascript">
        const urlParams = new URLSearchParams(window.location.search);
        IDEE.language.setLang(urlParams.get('language') || 'es');

        const map = IDEE.map({
            container: 'mapjs',
            zoom: 5.5,
            maxZoom: 20,
            minZoom: 4,
            center: [-467062.8225, 4683459.6216],
        });
        map.addPlugin(new IDEE.plugin.Layerswitcher({ position: 'left' }));

        let mp = null;
        let geopackage = null;

        const selectPosicion = document.getElementById('selectPosicion');
        const selectCollapsed = document.getElementById('selectCollapsed');
        const inputOrder = document.getElementById('inputOrder');
        const inputTooltip = document.getElementById('inputTooltip');
        const inputGpkg = document.getElementById('inputGpkg');

        [selectPosicion, selectCollapsed, inputOrder, inputTooltip]
            .forEach((ctrl) => ctrl.addEventListener('change', cambiarTest));

        document.getElementById('botonEliminar').addEventListener('click', function () {
            map.removePlugins(mp);
            mp = null;
        });

        document.getElementById('botonQuitar').addEventListener('click', function () {
            if (geopackage !== null) {
                map.removeGeoPackage(geopackage);
                geopackage = null;
            }
        });

        document.getElementById('botonCargar').addEventListener('click', function () {
            inputGpkg.click();
        });

        inputGpkg.addEventListener('change', function () {
            const file = inputGpkg.files[0];
            if (file) {
                geopackage = new IDEE.layer.GeoPackage({ source: file, name: file.name.replace(/\.gpkg$/i, '') });
                map.addLayers(geopackage);
            }
            inputGpkg.value = '';
        });

        function cambiarTest() {
            const objeto = {};
            objeto.position = selectPosicion.options[selectPosicion.selectedIndex].value;
            objeto.collapsed = selectCollapsed.options[selectCollapsed.selectedIndex].value === '' || selectCollapsed.options[selectCollapsed.selectedIndex].value === 'true';
            objeto.order = Number(inputOrder.value);
            objeto.tooltip = inputTooltip.value;

            if (mp !== null) map.removePlugins(mp);
            crearPlugin(objeto);
        }

        function crearPlugin(propiedades) {
            mp = new IDEE.plugin.BidirectionalLink(propiedades);
            map.addPlugin(mp);
        }

        cambiarTest();
    </script>
</body>

</html>
