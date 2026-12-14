import { getValue } from './i18n/language';

/**
 * Este método devuelve el resto de una división con el signo del divisor.
 * @param {Number} a Dividendo.
 * @param {Number} b Divisor.
 * @returns {Number} Resto.
 */
const modulo = (a, b) => {
  const r = a % b;
  return r * b < 0 ? r + b : r;
};

/**
 * Este método redondea un número a un número de decimales.
 * @param {Number} n Número.
 * @param {Number} decimals Decimales.
 * @returns {Number} Número redondeado.
 */
const toFixed = (n, decimals) => {
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
};

/**
 * Este método rellena con ceros a la izquierda la parte entera de un número.
 * @param {Number} number Número.
 * @param {Number} width Cifras mínimas de la parte entera.
 * @param {Number} [precision] Decimales.
 * @returns {String} Número con ceros a la izquierda.
 */
const padNumber = (number, width, precision) => {
  const numberString = precision !== undefined ? number.toFixed(precision) : `${number}`;
  let decimal = numberString.indexOf('.');
  decimal = decimal === -1 ? numberString.length : decimal;
  return decimal > width ? numberString : new Array(1 + width - decimal).join('0') + numberString;
};

/**
 * Este método escribe un ángulo en grados, minutos y segundos seguido del hemisferio.
 * @param {String} hemispheres Hemisferios positivo y negativo: 'NS' o 'EW'.
 * @param {Number} degrees Ángulo en grados decimales.
 * @param {Number} [fractionDigits] Decimales de los segundos.
 * @returns {String} Ángulo en grados, minutos y segundos.
 */
export const degreesToStringHDMS = (hemispheres, degrees, fractionDigits) => {
  const normalizedDegrees = modulo(degrees + 180, 360) - 180;
  const x = Math.abs(3600 * normalizedDegrees);
  const decimals = fractionDigits || 0;

  let deg = Math.floor(x / 3600);
  let min = Math.floor((x - deg * 3600) / 60);
  let sec = toFixed(x - deg * 3600 - min * 60, decimals);

  if (sec >= 60) {
    sec = 0;
    min += 1;
  }

  if (min >= 60) {
    min = 0;
    deg += 1;
  }

  let hdms = `${deg}°`;
  if (min !== 0 || sec !== 0) {
    hdms += ` ${padNumber(min, 2)}′`;
  }
  if (sec !== 0) {
    hdms += ` ${padNumber(sec, 2, decimals)}″`;
  }
  if (normalizedDegrees !== 0) {
    hdms += ` ${hemispheres.charAt(normalizedDegrees < 0 ? 1 : 0)}`;
  }

  return hdms;
};

/**
 * Este método escribe una coordenada proyectada con punto de miles y coma decimal.
 * @param {String} coord Coordenada con punto decimal.
 * @returns {String} Coordenada formateada.
 */
export const formatUTMCoordinate = (coord) => {
  return coord.replace(/\d(?=(\d{3})+\.)/g, '$&*').split('.').join(',').split('*')
    .join('.');
};

/**
 * Este método crea los estilos de la cruceta de los puntos dibujados.
 * @returns {{selected: IDEE.style.Point, unselected: IDEE.style.Point}} Estilos.
 */
export const createCrosshairStyles = () => ({
  selected: new IDEE.style.Point({
    icon: {
      form: IDEE.style.form.NONE,
      class: '+',
      fontsize: 1.5,
      radius: 10,
      color: 'black',
      fill: 'white',
    },
  }),
  unselected: new IDEE.style.Point({
    radius: 5,
    icon: {
      form: 'none',
      class: '+',
      radius: 15,
      rotation: 0,
      rotate: false,
      offset: [0, 0],
      color: '#2690e7',
      opacity: 1,
      stroke: {
        width: 20,
      },
    },
  }),
});

/**
 * Este método crea una tabla con una línea de texto por fila.
 * @param {Array<String>} lines Líneas de texto.
 * @returns {HTMLElement} Tabla.
 */
export const createLinesTable = (lines) => {
  const table = document.createElement('table');
  const body = document.createElement('tbody');
  lines.forEach((line, index) => {
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.textContent = line;
    if (index === 0) {
      cell.style.fontWeight = 'var(--idee-font-weight-bold)';
    }
    row.appendChild(cell);
    body.appendChild(row);
  });
  table.appendChild(body);
  return table;
};

/**
 * Este método crea el panel con las coordenadas de un punto que se muestra sobre el mapa.
 * @param {Array<String>} lines Líneas de texto.
 * @returns {HTMLElement} Panel.
 */
export const createAnnotationElement = (lines) => {
  const element = document.createElement('div');
  element.className = 'm-popup m-collapsed m-infocoordinates-annotation';
  const content = document.createElement('div');
  content.className = 'contenedorCoordPunto';
  content.appendChild(createLinesTable(lines));
  element.appendChild(content);
  return element;
};

/**
 * Este método consulta la altitud de un punto en el servicio de elevación.
 * @param {Array<Number>} coordinates Coordenadas [x, y].
 * @param {String} crs Número del código EPSG de las coordenadas.
 * @returns {Promise<Number|undefined>} Altitud o undefined si no se ha podido consultar.
 */
export const readAltitudeFromElevationProcess = (coordinates, crs) => {
  const notifyError = () => {
    IDEE.toast.error(getValue('exception.query_profile'), undefined, 6000);
  };
  return fetch('https://api-processes.idee.es/processes/getElevation/execution', {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      'inputs': {
        'crs': parseInt(crs, 10),
        'geom': `{ "type": "Feature", "geometry": { "type": "Point", "coordinates": [${coordinates[0]}, ${coordinates[1]}] } }`,
      },
    }),
  })
    .then((response) => {
      let json;
      if (response.ok) {
        json = response.json();
      } else {
        notifyError();
      }
      return json;
    })
    .then((json) => (json === undefined ? undefined : json.values[0]))
    .catch(() => {
      notifyError();
      return undefined;
    });
};
