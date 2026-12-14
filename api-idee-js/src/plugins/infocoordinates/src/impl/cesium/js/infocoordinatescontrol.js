/**
 * @module IDEE/impl/control/InfocoordinatesControl
 */
import { createAnnotationElement, createCrosshairStyles } from '../../../facade/js/utils';

/**
 * Indica si un código corresponde a un sistema de referencia geocéntrico (X, Y, Z
 * cartesianas), que no se ofrece en 3D.
 * @param {String} code Código registrado en proj4.
 * @returns {Boolean} Verdadero si es geocéntrico.
 */
const isGeocentric = (code) => {
  const definition = proj4.defs(code);
  return definition !== undefined && definition.projName === 'geocent';
};

/**
 * Normaliza un código EPSG añadiéndole el prefijo "EPSG:".
 * @param {String} code Código con o sin prefijo.
 * @returns {String} Código con prefijo.
 */
const normalizeCode = (code) => (code.startsWith('EPSG:') ? code : `EPSG:${code}`);

export default class InfocoordinatesControl extends IDEE.impl.Control {
  constructor() {
    super();

    /**
     * Imágenes de la cruceta del punto elegido y del resto, dibujadas con los mismos
     * estilos que en 2D.
     * @private
     * @type {{selected: String, unselected: String}|null}
     */
    this.crosshairs_ = null;

    /**
     * Conjunto de entidades con las crucetas y los números de los puntos.
     * @private
     * @type {Cesium.CustomDataSource|null}
     */
    this.dataSource_ = null;

    /**
     * Paneles HTML con las coordenadas de los puntos y su posición sobre el elipsoide.
     * @private
     * @type {Array<{element: HTMLElement, cartographic: Cesium.Cartographic}>}
     */
    this.annotations_ = [];

    /**
     * Quita el escuchador que recoloca los paneles en cada fotograma.
     * @private
     * @type {function()|null}
     */
    this.removePostRender_ = null;
  }

  /**
   * Este método añade el control al mapa y el conjunto de entidades al visor.
   *
   * @public
   * @function
   * @param {IDEE.Map} map Mapa.
   * @param {HTMLElement} html Vista del control.
   * @api
   */
  addTo(map, html) {
    super.addTo(map, html);
    const { selected, unselected } = createCrosshairStyles();
    this.crosshairs_ = { selected: selected.toImage(), unselected: unselected.toImage() };
    this.dataSource_ = new Cesium.CustomDataSource('infocoordinates');
    map.getMapImpl().dataSources.add(this.dataSource_);
  }

  /**
   * Este método devuelve las proyecciones que se pueden elegir: las del núcleo Cesium
   * salvo las geocéntricas.
   *
   * @public
   * @function
   * @returns {Array<Object>} Proyecciones soportadas.
   * @api
   */
  getSupportedProjections() {
    return IDEE.impl.cesium.js.projections.getSupportedProjs()
      .filter((projection) => !isGeocentric(projection.codes[0]));
  }

  /**
   * Este método comprueba que una proyección está registrada y, si no, la registra.
   * Las geocéntricas se rechazan.
   *
   * @public
   * @function
   * @param {String} code Código EPSG.
   * @returns {Promise<Boolean>} Verdadero si la proyección se puede usar.
   * @api
   */
  async ensureProjection(code) {
    const normalizedCode = normalizeCode(code);
    const available = await IDEE.impl.cesium.js.projections.ensureProjection(normalizedCode);
    return available && !isGeocentric(normalizedCode);
  }

  /**
   * Este método devuelve las unidades de una proyección registrada en proj4.
   *
   * @public
   * @function
   * @param {String} code Código EPSG.
   * @returns {String|undefined} 'degrees' para las geográficas y, si no, sus unidades.
   * @api
   */
  getProjectionUnits(code) {
    const definition = proj4.defs(code);
    let units;
    if (definition !== undefined) {
      units = definition.projName === 'longlat' ? 'degrees' : definition.units || 'm';
    }
    return units;
  }

  /**
   * Este método transforma unas coordenadas a otro sistema de referencia.
   *
   * @public
   * @function
   * @param {Array<Number>} coordinate Coordenadas [x, y].
   * @param {String} source Sistema de referencia de las coordenadas.
   * @param {String} target Sistema de referencia de destino.
   * @returns {Array<Number>} Coordenadas transformadas.
   * @api
   */
  transform(coordinate, source, target) {
    return proj4(source, target, [coordinate[0], coordinate[1]]);
  }

  /**
   * Este método devuelve la posición de un punto sobre el elipsoide.
   *
   * @private
   * @function
   * @param {Object} point Punto con coordinate y srs.
   * @returns {Cesium.Cartesian3} Posición.
   */
  toPosition_(point) {
    const [longitude, latitude] = this.transform(
      point.coordinate,
      point.srs,
      this.facadeMap_.getProjection().code,
    );
    return Cesium.Cartesian3.fromDegrees(longitude, latitude);
  }

  /**
   * Este método pide al visor un fotograma nuevo para que se vean los cambios aunque
   * solo se pinte cuando se pide.
   *
   * @private
   * @function
   */
  requestRender_() {
    this.facadeMap_.getMapImpl().scene.requestRender();
  }

  /**
   * Este método dibuja los puntos numerados y resalta el elegido.
   *
   * @public
   * @function
   * @param {Array<Object>} points Puntos con id, coordinate y srs.
   * @param {Number|null} selectedId Identificador del punto elegido.
   * @api
   */
  drawPoints(points, selectedId) {
    const { entities } = this.dataSource_;
    const color = Cesium.Color.fromCssColorString('#2690e7');
    entities.removeAll();
    points.forEach((point, index) => {
      const selected = point.id === selectedId;
      entities.add({
        id: `infocoordinates-${point.id}`,
        position: this.toPosition_(point),
        billboard: {
          image: selected ? this.crosshairs_.selected : this.crosshairs_.unselected,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: {
          text: String(index + 1),
          font: 'bold 18px sans-serif',
          fillColor: Cesium.Color.WHITE,
          outlineColor: selected ? Cesium.Color.BLACK : color,
          outlineWidth: 3,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          horizontalOrigin: Cesium.HorizontalOrigin.LEFT,
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
          pixelOffset: new Cesium.Cartesian2(8, -8),
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      });
    });
    this.requestRender_();
  }

  /**
   * Este método muestra junto a cada punto un panel HTML con sus líneas de texto.
   *
   * @public
   * @function
   * @param {Array<Object>} annotations Anotaciones con id, coordinate, srs y lines.
   * @api
   */
  showAnnotations(annotations) {
    this.removeAnnotations_();
    const { entities } = this.dataSource_;
    entities.values.forEach((entity) => {
      const { label } = entity;
      label.show = false;
    });
    const { scene } = this.facadeMap_.getMapImpl();
    this.annotations_ = annotations.map((annotation) => {
      const element = document.createElement('div');
      element.className = 'm-infocoordinates-overlay';
      element.appendChild(createAnnotationElement(annotation.lines));
      scene.canvas.parentElement.appendChild(element);
      return {
        element,
        cartographic: Cesium.Cartographic.fromCartesian(this.toPosition_(annotation)),
      };
    });
    this.removePostRender_ = scene.postRender.addEventListener(() => this.placeAnnotations_());
    this.placeAnnotations_();
    this.requestRender_();
  }

  /**
   * Este método coloca cada panel junto a su punto a la altura del terreno.
   *
   * @private
   * @function
   */
  placeAnnotations_() {
    const { camera, scene } = this.facadeMap_.getMapImpl();
    const { globe, canvas } = scene;
    const occluder = new Cesium.EllipsoidalOccluder(globe.ellipsoid, camera.positionWC);
    this.annotations_.forEach(({ element, cartographic }) => {
      const height = globe.getHeight(cartographic);
      const position = Cesium.Cartesian3.fromRadians(
        cartographic.longitude,
        cartographic.latitude,
        Cesium.defined(height) ? height : 0,
      );
      const pixel = occluder.isPointVisible(position)
        ? scene.cartesianToCanvasCoordinates(position)
        : undefined;
      const { style } = element;
      if (Cesium.defined(pixel)) {
        style.display = '';
        style.left = `${canvas.offsetLeft + pixel.x + 10}px`;
        style.top = `${canvas.offsetTop + pixel.y - 5}px`;
      } else {
        style.display = 'none';
      }
    });
  }

  /**
   * Este método quita los paneles con las coordenadas de los puntos.
   *
   * @private
   * @function
   */
  removeAnnotations_() {
    if (this.removePostRender_ !== null) {
      this.removePostRender_();
      this.removePostRender_ = null;
    }
    this.annotations_.forEach(({ element }) => element.remove());
    this.annotations_ = [];
  }

  /**
   * Este método quita las líneas de texto de los puntos y vuelve a mostrar los números.
   *
   * @public
   * @function
   * @api
   */
  hideAnnotations() {
    this.removeAnnotations_();
    this.dataSource_.entities.values.forEach((entity) => {
      const { label } = entity;
      label.show = true;
    });
    this.requestRender_();
  }

  /**
   * Este método quita del visor las crucetas, las etiquetas y los paneles.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    this.removeAnnotations_();
    const viewer = this.facadeMap_.getMapImpl();
    if (!viewer.isDestroyed()) {
      viewer.dataSources.remove(this.dataSource_, true);
      viewer.scene.requestRender();
    }
    this.dataSource_ = null;
    super.destroy();
  }
}
