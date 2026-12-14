/**
 * Utilidades para notificar los problemas de las opciones de SelectionZoom que detecta
 * utils/options.
 */
import { getValue } from '../i18n/language';

/**
 * Esta función describe un error o aviso de una opción en el idioma de la API.
 *
 * @function
 * @param {Object} problem { index, id, code }.
 * @returns {String} Descripción en HTML, con el identificador escapado.
 */
export const describeProblem = ({ index, id, code }) => {
  let text = getValue(`exception.${code}`);
  if (index !== null) {
    const name = id === null ? '' : ` (${IDEE.utils.escapeXSS(id)})`;
    text = `${getValue('exception.option')} ${index + 1}${name}: ${text}`;
  }
  return text;
};

/**
 * Esta función construye una lista HTML con la descripción de varios problemas.
 *
 * @function
 * @param {Array<Object>} problems Problemas { index, id, code }.
 * @returns {String} Lista en HTML.
 */
const toList = (problems) => {
  const items = problems.map((problem) => `<li>${describeProblem(problem)}</li>`).join('');
  return `<ul class="m-selectionzoom-errors">${items}</ul>`;
};

/**
 * Esta función notifica los errores de configuración en un diálogo y los avisos de
 * presentación en un aviso emergente.
 *
 * @function
 * @param {Array<Object>} errors Errores { index, id, code }.
 * @param {Array<Object>} warnings Avisos { index, id, code }.
 */
export const reportProblems = (errors, warnings) => {
  if (errors.length > 0) {
    IDEE.dialog.error(toList(errors), getValue('exception.invalid_options_title'));
  }
  if (warnings.length > 0) {
    IDEE.toast.warning(toList(warnings), undefined, 6000);
  }
};
