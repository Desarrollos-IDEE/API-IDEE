// Formulario común de dev_ol.html y dev_cesium.html (se inserta antes de este script,
// antes de cargar main.js)
document.currentScript.insertAdjacentHTML('beforebegin', `
<div class="m-api-idee-test-form-frame">
    <div class="m-test-form">
        <div>
            <label for="selectPosicion" title="Posición del plugin sobre el mapa">Posición del plugin
                "position"</label>
            <select name="position" id="selectPosicion">
                <option value="left" selected="selected">left — barra lateral izquierda</option>
                <option value="right">right — barra lateral derecha</option>
                <option value="center-top-left">center-top-left — zona central superior izquierda</option>
                <option value="center-top-right">center-top-right — zona central superior derecha</option>
                <option value="center-bottom-left">center-bottom-left — zona central inferior izquierda</option>
                <option value="center-bottom-right">center-bottom-right — zona central inferior derecha</option>
                <option value="down">down — barra inferior</option>
            </select>
        </div>
        <div>
            <label for="inputOrder"
                title="Define en que posición del panel debe aparecer en el conjunto de controles o plugins">Orden
                entre controles / plugins "order"</label>
            <input type="number" name="order" id="inputOrder" value="0">
        </div>
        <div>
            <label for="inputTooltip"
                title="Texto que se muestra al pasar el ratón sobre el botón del plugin.">Título de la herramienta
                "tooltip"</label>
            <input type="text" name="tooltip" id="inputTooltip" list="tooltipSug" value="MaxExtZoom">
            <datalist id="tooltipSug">
                <option value="Zoom a la extensión del mapa"></option>
            </datalist>
        </div>
        <input type="hidden" id="buttonAPI" value="API Rest" />
    </div>
    <div class="m-test-buttons">
        <button name="eliminar" class="m-test-button" id="botonEliminar">Eliminar Plugin</button>
    </div>
</div>
`);
