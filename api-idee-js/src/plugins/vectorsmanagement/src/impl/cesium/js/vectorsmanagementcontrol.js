/**
 * @module IDEE/impl/control/VectorsManagementControl
 */
import {
  Color,
  CustomDataSource,
  Math as CesiumMath,
  PolylineDashMaterialProperty,
} from 'cesium';
import {
  createFeature,
  extentOf,
  flatCoordinates,
  toCartesian,
} from './cesiumutils';

/**
 * Color del contorno de la zona de edición (el mismo que en OpenLayers).
 * @const
 * @type {String}
 */
const EDITING_BOUNDARY_COLOR = '#e67e22';

/**
 * @classdesc
 * Implementación Cesium del control principal de VectorsManagement: realce de los objetos
 * seleccionados (FEATURE_EMPHASIS) y zona de edición fija de las sesiones de DataIDEE
 * (EDITING_AREA).
 *
 * @extends {IDEE.impl.Control}
 */
export default class VectorsManagementControl extends IDEE.impl.Control {
  /**
   * Extensión de la vista actual.
   *
   * @public
   * @function
   * @returns {Array<Number>|null} [minX, minY, maxX, maxY] en EPSG:4326, o null si el globo
   * no ocupa la vista.
   * @api
   */
  getViewExtent() {
    const viewer = this.facadeMap_.getMapImpl();
    const rectangle = viewer.camera.computeViewRectangle(viewer.scene.globe.ellipsoid);
    let extent = null;
    if (rectangle) {
      extent = [rectangle.west, rectangle.south, rectangle.east, rectangle.north]
        .map((angle) => CesiumMath.toDegrees(angle));
    }
    return extent;
  }

  /**
   * Muestra el contorno de la zona de edición fija.
   *
   * @public
   * @function
   * @param {Array<Number>} bbox Zona de edición en EPSG:4326.
   * @api
   */
  addEditingBoundary(bbox) {
    this.removeEditingBoundary();
    const [minX, minY, maxX, maxY] = bbox;
    const viewer = this.facadeMap_.getMapImpl();
    const color = Color.fromCssColorString(EDITING_BOUNDARY_COLOR);
    this.editingBoundary_ = new CustomDataSource('vectorsmanagement-editing-area');
    this.editingBoundary_.entities.add({
      polyline: {
        positions: [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]]
          .map(toCartesian),
        width: 2,
        clampToGround: true,
        material: new PolylineDashMaterialProperty({ color, dashLength: 16 }),
      },
    });
    viewer.dataSources.add(this.editingBoundary_);
    viewer.scene.requestRender();
  }

  /**
   * Quita el contorno de la zona de edición fija.
   *
   * @public
   * @function
   * @api
   */
  removeEditingBoundary() {
    const viewer = this.facadeMap_?.getMapImpl();
    if (this.editingBoundary_ && viewer && !viewer.isDestroyed()
      && viewer.dataSources.contains(this.editingBoundary_)) {
      viewer.dataSources.remove(this.editingBoundary_, true);
    }
    this.editingBoundary_ = null;
  }

  /**
   * Crea una copia de un objeto geográfico para realzarlo en la selección compartida.
   *
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {IDEE.Feature} Copia (solo la geometría).
   * @api
   */
  getApiIdeeFeatureClone(feature) {
    return createFeature(feature.getGeometry());
  }

  /**
   * Crea el contorno de la extensión de un objeto geográfico para realzarlo en la
   * selección compartida. Es una línea cerrada pegada al terreno, a la que se aplica el
   * estilo de línea del realce.
   *
   * @public
   * @function
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @returns {IDEE.Feature} Contorno de la extensión.
   * @api
   */
  getExtentFeature(feature) {
    const [minX, minY, maxX, maxY] = extentOf(flatCoordinates(feature.getGeometry().coordinates));
    const outline = createFeature({
      type: 'LineString',
      coordinates: [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]],
    });
    outline.getImpl().getFeature().polyline.clampToGround = true;
    return outline;
  }
}
