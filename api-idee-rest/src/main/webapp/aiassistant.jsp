<%@ page language="java" contentType="text/html; charset=UTF-8"
	pageEncoding="UTF-8"%>
<%@ page import="es.api_idee.plugins.PluginsManager"%>
<%@ page import="java.util.Map"%>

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
<link href="plugins/aiassistant/aiassistant.ol.min.css" rel="stylesheet" />
<link href="plugins/layerswitcher/layerswitcher.ol.min.css" rel="stylesheet" />
</link>
<style type="text/css">
html, body {
	margin: 0;
	padding: 0;
	height: 100%;
	overflow: auto;
}
</style>
<%
      Map<String, String[]> parameterMap = request.getParameterMap();
      PluginsManager.init (getServletContext());
      String[] cssfiles = PluginsManager.getCSSFiles(parameterMap);
      for (int i = 0; i < cssfiles.length; i++) {
         String cssfile = cssfiles[i];
   %>
<link type="text/css" rel="stylesheet" href="plugins/<%=cssfile%>">
</link>
<%
      } %>
</head>

<body>
	<div>
		<label for="selectPosicion">Selector de posición del plugin</label> <select
			name="position" id="selectPosicion">
			<option value="left">Izquierda (left)</option>
			<option value="right" selected="selected">Derecha (right)</option>
		</select>
		<label for="inputTooltip">Parámetro tooltip</label>
        <input type="text" name="tooltip" id="inputTooltip" list="tooltipSug" value="Asistente IA">
        <datalist id="tooltipSug">
            <option value="Asistente IA"></option>
        </datalist>
		<input type="button" value="Eliminar Plugin" name="eliminar" id="botonEliminar">
	</div>

	<div id="mapjs" class="m-container"></div>
	<script type="text/javascript" src="vendor/browser-polyfill.js"></script>
	<script type="text/javascript" src="js/apiidee.ol.min.js"></script>
	<script type="text/javascript" src="js/configuration.js"></script>
	<script type="text/javascript" src="plugins/aiassistant/aiassistant.ol.min.js"></script>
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

        let map = IDEE.map({
            container: 'mapjs',
			layers: ['OSM'],
            zoom: 5,
            maxZoom: 20,
            minZoom: 4,
            center: [-467062.8225, 4683459.6216],
        });

        // Permite cambiar entre las implementaciones OpenLayers y Cesium
        map.addControls(new IDEE.control.ImplementationSwitcher());

        let mp, posicion, tooltip;
        crearPlugin({
            position: posicion,
			tooltip: tooltip,
        });

        const selectPosicion = document.getElementById("selectPosicion");
        const inputTooltip = document.getElementById("inputTooltip");

        selectPosicion.addEventListener('change', cambiarTest);
		inputTooltip.addEventListener('change', cambiarTest);

        function cambiarTest() {
            let objeto = {}
            objeto.position = selectPosicion.options[selectPosicion.selectedIndex].value;
			objeto.tooltip = inputTooltip.value != "" ? objeto.tooltip = inputTooltip.value : "";

            if (mp) map.removePlugins(mp);
            crearPlugin(objeto);
        }

        function crearPlugin(propiedades) {
            // serviceUrl: sin indicarlo se usan rutas relativas al origen; adaptar al desplegar
            mp = new IDEE.plugin.AIAssistant(propiedades);
            map.addPlugin(mp);
        }
        let mp2 = new IDEE.plugin.Layerswitcher({
            position: "left",
        });
        map.addPlugin(mp2);
        const botonEliminar = document.getElementById("botonEliminar");
        botonEliminar.addEventListener("click", function() {
            if (mp) map.removePlugins(mp);
        });

        // Tras cambiar de implementación el mapa y el plugin son otros: se toman los nuevos
        window.addEventListener('idee:implementationchange', ({ detail }) => {
            map = detail.map;
            window.map = map;
            mp = map.getPlugins().find((plugin) => plugin.name === 'aiassistant') || null;
            window.mp = mp;
        });
    </script>
</body>

<!-- Global site tag (gtag.js) - Google Analytics -->
<script async
	src="https://www.googletagmanager.com/gtag/js?id=G-19NTRSBP21"></script>
<script>
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-19NTRSBP21');
</script>

</html>
