/**
 * Utilidades para notificar los problemas de predefinedZoom que detecta utils/options.
 */
import { getValue } from '../i18n/language';

/**
 * Esta función describe un error o aviso de una vista.
 * La vista se identifica por su posición y, si lo tiene, por su nombre.
 *
 * @function
 * @param {Object} problem { index, label, code }.
 * @returns {String} Descripción en HTML, con el nombre escapado.
 */
export const describeProblem = ({ index, label, code }) => {
  let text = getValue(`exception.${code}`);
  if (index !== null) {
    const name = label === null || label === undefined ? '' : ` (${IDEE.utils.escapeXSS(label)})`;
    text = `${getValue('exception.option')} ${index + 1}${name}: ${text}`;
  }
  return text;
};

/**
 * Esta función construye una lista HTML con la descripción de varios problemas.
 *
 * @function
 * @param {Array<Object>} problems Problemas { index, label, code }.
 * @returns {String} Lista en HTML.
 */
const toList = (problems) => {
  const items = problems.map((problem) => `<li>${describeProblem(problem)}</li>`).join('');
  return `<ul class="m-viewmanagement-errors">${items}</ul>`;
};

/**
 * Esta función notifica los errores de configuración en un diálogo y los avisos en un
 * aviso emergente.
 *
 * @function
 * @param {Array<Object>} errors Errores { index, label, code }.
 * @param {Array<Object>} warnings Avisos { index, label, code }.
 */
export const reportProblems = (errors, warnings) => {
  if (errors.length > 0) {
    IDEE.dialog.error(toList(errors), getValue('exception.invalid_options_title'));
  }
  if (warnings.length > 0) {
    IDEE.toast.warning(toList(warnings), undefined, 6000);
  }
};
