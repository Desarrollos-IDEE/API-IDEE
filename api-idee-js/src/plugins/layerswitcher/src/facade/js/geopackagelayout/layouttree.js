/**
 * Árbol de la tabla de contenidos de un GeoPackage de visor: carpetas por grupo con sus
 * capas, en el orden de publicación. Sin dependencias de la API.
 */
import { byOrderThenId } from './values';

/**
 * Construye el árbol de carpetas y capas. Las carpetas y las capas se ordenan por su
 * columna order (y, si empatan, por id), de arriba abajo. Si un nombre de tabla se
 * repite vale la primera fila; las carpetas sin capas no se incluyen.
 * @param {Object} parts Partes leídas.
 * @param {Array<{id: Number, name: String, title: String, groupId: Number|null,
 * order: Number|null}>} parts.layers Capas publicadas.
 * @param {Array<{id: Number, title: String, order: Number|null}>} [parts.groups=[]]
 * Grupos.
 * @param {function(String): Boolean} [parts.hasLayer] Indica si el paquete tiene la tabla
 * vectorial; las capas que no la tienen se descartan.
 * @returns {{
 *   folders: Array<{group: Object, layers: Array<Object>}>,
 *   ungrouped: Array<Object>
 * }} Carpetas con sus capas y capas sin grupo válido, en orden.
 */
export const buildLayoutTree = ({ layers, groups = [], hasLayer = () => true }) => {
  const seenNames = new Set();
  const uniqueLayers = [...layers].sort(byOrderThenId).filter(({ name }) => {
    const isNew = !seenNames.has(name) && hasLayer(name);
    seenNames.add(name);
    return isNew;
  });
  const seenGroups = new Set();
  const uniqueGroups = [...groups].sort(byOrderThenId).filter(({ id }) => {
    const isNew = !seenGroups.has(id);
    seenGroups.add(id);
    return isNew;
  });
  const folders = uniqueGroups
    .map((group) => ({ group, layers: uniqueLayers.filter(({ groupId }) => groupId === group.id) }))
    .filter((folder) => folder.layers.length > 0);
  const ungrouped = uniqueLayers.filter(({ groupId }) => !seenGroups.has(groupId));
  return { folders, ungrouped };
};

/**
 * Capas del árbol de arriba abajo: primero las de las carpetas y después las que no
 * tienen grupo.
 * @param {{folders: Array<Object>, ungrouped: Array<Object>}} tree Árbol.
 * @returns {Array<Object>} Capas en orden de presentación.
 */
export const flattenLayoutTree = (tree) => tree.folders
  .flatMap((folder) => folder.layers).concat(tree.ungrouped);
