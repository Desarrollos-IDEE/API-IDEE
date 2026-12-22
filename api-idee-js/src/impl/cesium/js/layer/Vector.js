/**
 * @module IDEE/impl/layer/Vector
 */
import ClusteredFeature from 'IDEE/feature/Clustered';
import {
  isNullOrEmpty,
  isFunction,
  includes,
  isString,
  isUndefined,
} from 'IDEE/util/Utils';
import { compileSync as compileTemplate } from 'IDEE/util/Template';
import Popup from 'IDEE/Popup';
import geojsonPopupTemplate from 'templates/geojson_popup';
import * as EventType from 'IDEE/event/eventtype';
import Style from 'IDEE/style/Style';
import StyleCluster from 'IDEE/style/Cluster';
import {
  BillboardGraphics,
  Color,
  CustomDataSource,
  ModelGraphics,
  PathGraphics,
  PointGraphics,
  PolylineGraphics,
  PolylineOutlineMaterialProperty,
} from 'cesium';
import { getValue } from 'IDEE/i18n/language';
import Layer from './Layer';
import ImplUtils from '../util/Utils';
import Feature from '../feature/Feature';
import { findStyleProperties } from '../style/builder';
import ItemExtentClipPolicy, { toExtentArray } from '../../../common/scene/ItemExtentClipPolicy';
import { createEntityItems } from '../scene/adapters';
import { placeEntity } from '../scene/elevation';
import { getParts } from '../feature/parts';

/**
 * @classdesc
 * Esta clase es la base de todas las capas de tipo vectorial,
 * de esta clase heredan todas las capas vectoriales del API-IDEE.
 *
 * @api
 * @extends {IDEE.impl.layer.Layer}
 */
/**
 * Valor actual de una propiedad de Cesium, o el propio valor si no lo es.
 * @param {Cesium.Property|*} property Propiedad.
 * @returns {*} Valor.
 */
const valueOf = (property) => {
  return property && typeof property.getValue === 'function' ? property.getValue() : property;
};

const UNSUPPORTED_STYLE_PROPERTIES = [
  { path: 'stroke.linecap' },
  { path: 'stroke.linedash' },
  { path: 'stroke.linejoin' },
  { path: 'stroke.miterlimit' },
  { path: 'stroke.pattern' },
  { path: 'label.overflow' },
  { path: 'label.rotate' },
  { path: 'label.rotation' },
  { path: 'label.path' },
  { path: 'label.smooth' },
  { path: 'label.stroke.linecap' },
  { path: 'label.stroke.linedash' },
  { path: 'label.stroke.linejoin' },
  { path: 'stroke', geometries: ['line'], when: (stroke, line) => !isNullOrEmpty(line.fill) },
];

class Vector extends Layer {
  /**
   * Constructor principal de la clase. Crea una capa vectorial
   * con parámetros especificados por el usuario.
   *
   * @constructor
   * @implements {IDEE.impl.Layer}
   * @param {Mx.parameters.LayerOptions} options Parámetros opcionales para la capa.
   * - style. Define el estilo de la capa.
   * - minZoom. Zoom mínimo aplicable a la capa.
   * - maxZoom. Zoom máximo aplicable a la capa.
   * - visibility. Define si la capa es visible o no. Verdadero por defecto.
   * - displayInLayerSwitcher. Indica si la capa se muestra en el selector de capas.
   * - opacity. Opacidad de capa, por defecto 1.
   * - maxExtent: La medida en que restringe la visualización a una región específica.
   * - height: Define la altura del objeto geográfico. Puede ser un número o una propiedad.
   *   Si se define la altura será constante para todos los puntos del objeto geográfico.
   *   Solo disponible para Cesium.
   * @param {Object} vendorOptions Opciones para la biblioteca base. Ejemplo vendorOptions:
   * <pre><code>
   * {}
   * </code></pre>
   * @api stable
   */
  constructor(options, vendorOptions) {
    super(options, vendorOptions);

    /**
     * Vector facadeVector_. Instancia de la fachada.
     */
    this.facadeVector_ = null;

    /**
    * Vector features_. Objetos geográficos de esta capa.
    */
    this.features_ = [];

    /**
     * Vector postComposeEvtKey_. "Key" tras el evento.
     */
    this.postComposeEvtKey_ = null;

    /**
      * Vector load_. Indica si la capa esta cargado o no.
      */
    this.load_ = false;

    /**
      * Vector loaded_. Indica si la capa esta cargado o no.
      */
    this.loaded_ = false;

    /**
     * Vector visibility. Define si la capa es visible o no.
     * Verdadero por defecto.
     */
    this.visibility = options.visibility !== false;

    this.maxExtent_ = options.maxExtent;

    /**
     * Vector height. Define la altitud del objeto geográfico.
     * Puede ser un número o una propiedad del feature.
     */
    this.height = !isUndefined(options.height) ? options.height : undefined;

    // [WARN]
    // applyOLLayerSetStyleHook();

    /**
     * Layer opacity_. Opacidad de capa, por defecto undefined.
    */
    this.opacity_ = this.options.opacity;

    /**
     * clampToGround. Define si el objeto geográfico se debe ajustar
     * al suelo, por defecto falso.
     */
    this.clampToGround = options.clampToGround;

    /**
     * elevation. Colocación en altura de los objetos geográficos
     * ({ mode, offset, heightSystem }); por defecto el modo "auto".
     */
    this.elevation = options.elevation;

    /**
     * countFeatures_. Define el número de objetos geográficos de la capa.
     */
    this.countFeatures_ = 0;

    /**
     * countPromise_. Define el número de promesas completadas.
     */
    this.countPromise_ = 0;

    /**
     * Objetos geográficos que se están añadiendo (las entidades de Cesium se crean de
     * forma asíncrona). Se registran al llamar a addFeatures.
     * @private
     * @type {Set<IDEE.Feature>}
     */
    this.pendingAdds_ = new Set();

    /**
     * Objetos geográficos eliminados antes de terminar de añadirse: no se añaden.
     * @private
     * @type {WeakSet<IDEE.Feature>}
     */
    this.cancelledAdds_ = new WeakSet();
  }

  /**
   * Este método añade la capa al mapa.
   *
   * @public
   * @function
   * @param {IDEE.impl.Map} map Implementación del mapa.
   * @api stable
   */
  addTo(map) {
    this.map = map;
    map.on(EventType.CHANGE_PROJ, this.setProjection_.bind(this), this);
    this.cesiumLayer = new CustomDataSource(this.name);
    this.setVisible(this.visibility);
    const cesiumMap = this.map.getMapImpl();
    cesiumMap.dataSources.add(this.cesiumLayer);
    this.completeLoad_();
    this.fireAddedToMap_();
  }

  /**
    * Este método devuelve la opacidad de esta capa.
    *
    * @function
    * @returns {Number} Opacidad (0, 1). Predeterminado 1.
    * @api stable
    * @expose
    */
  getOpacity() {
    if (isNullOrEmpty(this.opacity_)) {
      const [feature] = this.getFeatures(true);
      return feature?.getImpl().getFeatureOpacity() || 1;
    }
    return this.opacity_;
  }

  /**
   * Este método establece la opacidad de esta capa.
   *
   * @function
   * @param {Number} opacity Opacidad (0, 1). Predeterminado 1.
   * @param {Array<Cesium.Entity>} features Objetos geográficos
   * que cambiarán su opacidad. Opcional.
   * @api stable
   * @expose
   */
  setOpacity(opacity = 1, features = []) {
    let opacityParsed = opacity;
    if (!isNullOrEmpty(opacity) && isString(opacity)) {
      opacityParsed = Number(opacity);
    }
    this.opacity_ = opacityParsed;
    if (!isNullOrEmpty(this.getLayer())) {
      const f = !isNullOrEmpty(features) ? features : this.getLayer().entities.values;
      f.forEach((feature) => {
        const geometry = ImplUtils.getGeometryEntity(feature);
        if (isNullOrEmpty(geometry)) return;
        // Las entidades importadas (KML, GPX...) pueden no tener color, contorno o material
        if (geometry instanceof PointGraphics) {
          geometry.color = Color.fromAlpha(valueOf(geometry.color) || Color.WHITE, opacityParsed);
          geometry.outlineColor = Color.fromAlpha(
            valueOf(geometry.outlineColor) || Color.BLACK,
            opacityParsed,
          );
        } else if (geometry instanceof BillboardGraphics || geometry instanceof ModelGraphics) {
          geometry.color = new Color(1.0, 1.0, 1.0, opacityParsed);
        } else {
          if (!(geometry instanceof PolylineGraphics) && !(geometry instanceof PathGraphics)) {
            const outlineColor = valueOf(geometry.outlineColor);
            if (outlineColor) geometry.outlineColor = Color.fromAlpha(outlineColor, opacityParsed);
          }
          const { material } = geometry;
          const currentColor = valueOf(material)?.color || Color.WHITE;
          if (geometry === feature.polygon && feature.polyline) {
            const outline = valueOf(feature.polyline.material)?.color;
            if (outline) {
              // eslint-disable-next-line no-param-reassign
              feature.polyline.material = Color.fromAlpha(outline, opacityParsed);
            }
          }
          if (isNullOrEmpty(material)) {
            geometry.material = Color.fromAlpha(currentColor, opacityParsed);
          } else {
            material.color = Color.fromAlpha(currentColor, opacityParsed);
            if (material instanceof PolylineOutlineMaterialProperty) {
              const outlineColor = valueOf(material.outlineColor);
              if (outlineColor) {
                material.outlineColor = Color.fromAlpha(outlineColor, opacityParsed);
              }
            }
          }
        }
      });
    }
  }

  /**
   * Este método devuelve el índice z de esta capa.
   *
   * @function
   * @return {Number} Índice de la capa.
   * @api stable
   * @expose
   */
  getZIndex() {
    return this.zIndex_;
  }

  /**
   * Este método establece el índice z de esta capa. El índice es la clave de
   * orden de la capa en su colección del visor; el mapa reordena la colección.
   *
   * @function
   * @param {Number} zIndex Índice de la capa.
   * @api stable
   * @expose
   */
  setZIndex(zIndex) {
    this.zIndex_ = zIndex;
    if (!isNullOrEmpty(this.map) && !isNullOrEmpty(this.getLayer())) {
      // eslint-disable-next-line no-underscore-dangle
      this.map.getImpl().sortLayers_();
    }
  }

  /**
   * Este método establece la capa Cesium.
   *
   * @function
   * @param {CustomDataSource|KMLDataSource|GeoJsonDataSource} layer Capa de Cesium.
   * @api stable
   * @expose
   */
  setLayer(layer) {
    const cesiumMap = this.map.getMapImpl();
    if (this.cesiumLayer !== layer) {
      if (!(layer instanceof CustomDataSource && layer.clustering.enabled)) {
        this.facadeVector_.removeFeatures(this.facadeVector_.getFeatures());
      }
      const oldzIndex = cesiumMap.dataSources.indexOf(this.cesiumLayer);
      cesiumMap.dataSources.remove(this.cesiumLayer);
      this.cesiumLayer = layer;
      const promise = cesiumMap.dataSources.add(layer);
      promise.then((l) => {
        const newzIndex = cesiumMap.dataSources.indexOf(l);
        const difIndex = oldzIndex - newzIndex;
        for (let i = 0; i < Math.abs(difIndex); i += 1) {
          if (difIndex < 0) {
            cesiumMap.dataSources.lower(l);
          } else {
            cesiumMap.dataSources.raise(l);
          }
        }
      });
    }
    return this;
  }

  /**
   * Este método actualiza la fuente de la capa.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api stable
   */
  updateSource_() {
    this.redraw();
    this.completeLoad_();
  }

  /**
   * Este método devuelve si la capa es válida.
   *
   * @public
   * @function
   * @returns {Boolean} Verdadero si es válida, falso si no.
   * @api stable
   */
  isValidSource() {
    if (isNullOrEmpty(this.cesiumLayer)) {
      return false;
    }
    return true;
  }

  completeLoad_() {
    this.loaded_ = true;
    this.fire(EventType.LOAD, [this.features_]);
  }

  /**
   * Oculta los objetos geográficos que quedan fuera de la extensión máxima, sin
   * borrarlos, igual que OpenLayers deja de dibujarlos.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @function
   * @public
   * @param {Array<Number>|Object|null} extent Extensión máxima en grados.
   */
  syncExtentClip_(extent) {
    if (isNullOrEmpty(this.cesiumLayer)) return;
    if (!this.extentClip_) {
      if (toExtentArray(extent) === null) return;
      this.extentClip_ = new ItemExtentClipPolicy(createEntityItems(() => this.cesiumLayer));
    }
    this.extentClip_.setExtent(extent);
  }

  /**
   * Pasa los objetos geográficos a la plantilla.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @public
   * @function
   * @param {Cesium.EntityCollection} feature Objetos geográficos de Cesium.
   * @returns {Object} "FeaturesTemplate.features".
   * @api stable
   */
  parseFeaturesForTemplate_(features) {
    const featuresTemplate = {
      features: [],
    };

    features.forEach((feature) => {
      const featureTemplate = {
        id: feature.getId(),
        attributes: this.recursiveExtract_(feature.getAttributes()),
      };
      featuresTemplate.features.push(featureTemplate);
    });
    return featuresTemplate;
  }

  recursiveExtract_(properties, parentKey = '') {
    const attributes = [];

    const propertyKeys = Object.keys(properties);

    propertyKeys.forEach((key) => {
      let addAttribute = true;
      // adds the attribute just if it is not in
      // hiddenAttributes_ or it is in showAttributes_
      if (!isNullOrEmpty(this.showAttributes_)) {
        addAttribute = includes(this.showAttributes_, key);
      } else if (!isNullOrEmpty(this.hiddenAttributes_)) {
        addAttribute = !includes(this.hiddenAttributes_, key);
      }

      if ((typeof properties[key] === 'object' && properties[key]) && !Array.isArray(properties[key])) {
        const values = this.recursiveExtract_(properties[key], (parentKey) ? `${parentKey} | ${key}` : key);
        attributes.push(...values);
      } else if (addAttribute) { // No se añade si es null o undefined
        const fullKey = parentKey ? `${parentKey} | ${key}` : key;
        const filter = fullKey.split(' | ');
        attributes.push({
          key: (parentKey) ? `${filter[filter.length - 2]} | ${filter[filter.length - 1]}` : key,
          value: properties[key],
        });
      }
    });

    return attributes;
  }

  /**
   * Este método añade los objetos geográficos a la capa.
   *
   * @function
   * @public
   * @param {Array<IDEE.feature>} features Objetos geográficos.
   * @param {Boolean} update Actualiza la capa.
   * @api stable
   */
  addFeatures(features, update) {
    features.forEach((feature) => {
      this.pendingAdds_.add(feature);
      this.cancelledAdds_.delete(feature);
    });
    if (isNullOrEmpty(this.map)) {
      this.addFeatures_(features, update);
      return;
    }
    const cesiumMap = this.map.getMapImpl();
    const terrain = this.map.getTerrain();
    if (terrain.length === 0) {
      this.handlerAddFeatures_(features, update);
      return;
    }
    // eslint-disable-next-line no-underscore-dangle
    if (terrain[0].getImpl().isLoaded_ && cesiumMap.scene.globe.tilesLoaded) {
      this.handlerAddFeatures_(features, update);
      return;
    }
    // Se añaden cuando el globo termine de cargar, en el orden en que se pidieron y con
    // un único escuchador (antes cada llamada sustituía al anterior sin darlo de baja)
    this.pendingFeatures_ = (this.pendingFeatures_ || []).concat([[features, update]]);
    if (isNullOrEmpty(this.tileLoadHandler)) {
      this.tileLoadHandler = () => this.flushPendingFeatures_();
      cesiumMap.scene.globe.tileLoadProgressEvent.addEventListener(this.tileLoadHandler);
    }
  }

  /**
   * Añade los objetos geográficos pendientes cuando el globo ha cargado sus teselas.
   *
   * @private
   * @function
   */
  flushPendingFeatures_() {
    if (isNullOrEmpty(this.map) || !this.map.getMapImpl().scene.globe.tilesLoaded) return;
    const pending = this.pendingFeatures_ || [];
    this.pendingFeatures_ = [];
    this.removeTileLoadHandler_();
    pending.forEach(([features, update]) => this.handlerAddFeatures_(features, update));
  }

  /**
   * Da de baja el escuchador de carga de teselas.
   *
   * @private
   * @function
   */
  removeTileLoadHandler_() {
    if (!isNullOrEmpty(this.tileLoadHandler) && !isNullOrEmpty(this.map)) {
      this.map.getMapImpl().scene.globe.tileLoadProgressEvent
        .removeEventListener(this.tileLoadHandler);
    }
    this.tileLoadHandler = null;
  }

  /**
   * Este método añade los objetos geográficos cuando el mapa
   * y el terreno (si está añadido) estén cargados.
   *
   * @private
   * @function
   * @param {Array<M.feature>} features Objetos geográficos.
   * @param {Boolean} update Actualiza la capa.
   * @api
   */
  handlerAddFeatures_(features, update) {
    // Verificar que la capa sigue asociada al mapa (puede ser null si se destruyó)
    if (isNullOrEmpty(this.map)) {
      return;
    }
    this.addFeatures_(features, update);
  }

  /**
   * Completa los colores de puntos importados para las capas con autorefresco.
   * @private
   */
  prepareAutoRefreshFeature_(entity) {
    if (!this.facadeVector_.isAutoRefreshValid()) return;
    const geometry = ImplUtils.getGeometryEntity(entity);
    if (geometry instanceof PointGraphics) {
      if (!geometry.color) geometry.color = Color.WHITE;
      if (!geometry.outlineColor) geometry.outlineColor = Color.BLACK;
    }
  }

  /**
   * Este método añade los objetos geográficos a la capa.
   *
   * @function
   * @private
   * @param {Array<M.feature>} features Objetos geográficos.
   * @param {Boolean} update Actualiza la capa.
   * @param {Boolean} forRefresh Uso interno: devuelve la promesa solo para el autorefresco.
   * @api stable
   */
  addFeatures_(features, update, forRefresh = false) {
    this.countFeatures_ += features.length;

    const promises = [];
    features.forEach((newFeature) => {
      // eslint-disable-next-line no-underscore-dangle
      promises.push(newFeature.getImpl().isLoadCesiumFeature_);
    });

    const loading = Promise.all(promises).then(() => {
      const styleLayer = this.facadeVector_.getStyle();
      const othersEntities = [];
      features.forEach((newFeature) => {
        this.countPromise_ += 1;
        this.pendingAdds_.delete(newFeature);
        const cancelled = this.cancelledAdds_.delete(newFeature);
        const feature = this.features_.find((feature2) => feature2.equals(newFeature));
        if (!cancelled && isNullOrEmpty(feature)) {
          if (newFeature.getImpl().othersEntities) {
            othersEntities.push(...newFeature.getImpl().othersEntities);
          }
          this.features_.push(newFeature);
          const featureStyle = newFeature.getStyle();

          const implFeature = newFeature.getImpl();
          implFeature.referenceFacadeLayer = this.facadeVector_;

          // Modificar altura
          implFeature.setHeightGeometry(this.height);
          const entity = Feature.facade2Feature(newFeature);
          const parts = getParts(entity);
          parts.forEach((part) => placeEntity(part, this.elevation));
          parts.forEach((part) => this.prepareAutoRefreshFeature_(part));

          if (isNullOrEmpty(featureStyle)) {
            if (newFeature.getAttribute('vendor.api_idee.icon')) {
              // eslint-disable-next-line no-underscore-dangle, no-param-reassign
              newFeature.getImpl().hasPropertyIcon_ = true;
            }
            if (isNullOrEmpty(styleLayer)) {
              implFeature.clearStyle();
            } else {
              implFeature.applyLayerStyle(styleLayer);
            }
          } else if (!isNullOrEmpty(this.opacity_)) {
            this.setOpacity(this.opacity_, getParts(entity));
          }

          const addParts = () => getParts(entity)
            .filter((part) => !this.getLayer().entities.contains(part))
            .forEach((part) => this.getLayer().entities.add(part));
          const shown = this.matchesFilter_(newFeature);
          if (shown && isNullOrEmpty(this.getLayer())) {
            this.on(EventType.ADDED_TO_MAP, addParts);
          } else if (shown) {
            addParts();
          }

          newFeature.on(EventType.COMPLETED_CHANGE_STYLE_FEATURE, () => {
            if (!isNullOrEmpty(this.opacity_)) {
              // Modificar opacidad
              this.setOpacity(this.opacity_, getParts(entity));
            }
          });

          const othersFacadeEntities = [];
          othersEntities.forEach((e) => {
            othersFacadeEntities.push(Feature.feature2Facade(e));
          });
          this.facadeVector_.addFeatures(othersFacadeEntities);
        }
      });

      this.syncExtentClip_(this.facadeVector_.userMaxExtent);

      if (this.countFeatures_ === this.countPromise_) {
        this.facadeVector_.initializeAutoRefresh();
        this.facadeVector_.fire(EventType.LOAD);
        this.countFeatures_ = 0;
        this.countPromise_ = 0;
      }

      if (update) {
        this.updateLayer_();
      }
    });
    if (forRefresh) return loading;
    return undefined;
  }

  /**
   * Este método añade los objetos geográficos a la capa y modifica su estilo.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @function
   * @public
   * @api stable
   */
  updateLayer_() {
    const style = this.facadeVector_.getStyle();
    if (!isNullOrEmpty(style)) {
      if (style instanceof Style) {
        this.facadeVector_.setStyle(style);
      } else {
        style.apply(this.facadeVector_);
      }
    }
  }

  /**
   * Este método devuelve todos los objetos geográficos, se le puede pasar un filtro.
   *
   * @function
   * @public
   * @param {boolean} skipFilter Indica el filtro.
   * @param {IDEE.Filter} filter Filtro que se ejecuta.
   * @return {Array<IDEE.Feature>} Devuelve todos los objetos geográficos que coincidan.
   * @api stable
   */
  getFeatures(skipFilter, filter) {
    let features = this.features_;
    if (!skipFilter) features = filter.execute(features);
    return features;
  }

  /**
   * Indica si un objeto geográfico está en la capa o se está añadiendo a ella (las
   * entidades de Cesium se crean de forma asíncrona, así que justo después de
   * addFeatures todavía no aparecen en getFeatures).
   *
   * @function
   * @public
   * @param {IDEE.Feature} feature Objeto geográfico.
   * @return {Boolean} Verdadero si la capa lo tiene o lo va a tener.
   * @api
   */
  containsFeature(feature) {
    return this.features_.includes(feature) || this.pendingAdds_.has(feature);
  }

  /**
   * Este método devuelve un objeto geográfico por su id.
   *
   * @function
   * @public
   * @param {string|number} id Identificador del objeto geográfico..
   * @return {null|IDEE.feature} Objeto Geográfico - Devuelve el objeto geográfico con
   * ese id si se encuentra, en caso de que no se encuentre o no indique el id devuelve nulo.
   * @api stable
   */
  getFeatureById(id) {
    return this.features_.find((feature) => feature.getId() === id);
  }

  /**
   * Este método elimina todos los objetos geográficos indicado.
   *
   * @function
   * @public
   * @param {Array<IDEE.feature>} features Objetos geográficos que se eliminarán.
   * @api stable
   */
  removeFeatures(features) {
    features.forEach((feature) => {
      if (this.pendingAdds_.delete(feature)) this.cancelledAdds_.add(feature);
    });
    this.features_ = this.features_.filter((f) => !(features.includes(f)));
    this.redraw();
    const style = this.facadeVector_.getStyle();
    if (style instanceof StyleCluster) {
      style.refresh();
    }
  }

  /**
   * Este método vuelve a dibujar la capa.
   *
   * @function
   * @public
   * @api stable
   */
  redraw() {
    const cesiumLayer = this.getLayer();
    if (!isNullOrEmpty(cesiumLayer)) {
      const cesiumFeatures = cesiumLayer.entities;
      // remove all entities from CustomDataSource
      cesiumFeatures.removeAll();

      const features = this.facadeVector_.getFeatures();
      const entities = features.flatMap((feature) => getParts(Feature.facade2Feature(feature)));
      features.forEach((feature) => feature.getImpl().setHeightGeometry(this.height));
      entities.forEach((entity) => {
        placeEntity(entity, this.elevation);
        cesiumLayer.entities.add(entity);
      });
      this.map?.getMapImpl()?.scene?.requestRender();
    }
  }

  /**
   * Indica si una entidad cumple el filtro de la capa; sin filtro, todas lo cumplen.
   * Las entidades que se añaden con un filtro activo solo se muestran si lo cumplen,
   * como al redibujar.
   *
   * @function
   * @protected
   * @param {IDEE.Feature} feature Entidad.
   * @returns {Boolean} Verdadero si se muestra.
   */
  matchesFilter_(feature) {
    const filter = this.facadeVector_?.getFilter?.();
    return isNullOrEmpty(filter) || filter.execute([feature]).length > 0;
  }

  /**
   * Este método devuelve la extensión de todos los objetos geográficos
   * filtrados por un filtro determinado.
   *
   * @function
   * @param {boolean} skipFilter Indica si se filtrará por "skip".
   * @param {IDEE.Filter} filter Filtro que se ejecutará.
   * @return {Array<number>} Devuelve los objetos geográficos.
   * @api stable
   */
  getFeaturesExtent(skipFilter, filter) {
    const features = this.getFeatures(skipFilter, filter);
    let extent = ImplUtils.getFeaturesExtent(features, this.map.getProjection().code);
    if (extent === null) {
      extent = this.map.getProjection().getExtent();
    }
    return extent;
  }

  /**
   * Este método ejecuta un objeto geográfico seleccionado.
   *
   * @function
   * @param {Cesium.Entity} features Objeto geográfico de Cesium.
   * @param {Array} coord Coordenadas.
   * @param {Object} evt Eventos.
   * @api stable
   * @expose
   */
  selectFeatures(features, coord, evt) {
    const feature = features[0];
    if (!(feature instanceof ClusteredFeature) && (this.extract === true)) {
      if (!isNullOrEmpty(feature)) {
        const clickFn = feature.getAttribute('vendor.api_idee.click');
        if (isFunction(clickFn)) {
          clickFn(evt, feature);
        } else if (this.isGetFeatureInfoActive()) {
          const htmlAsText = compileTemplate(geojsonPopupTemplate, {
            vars: this.parseFeaturesForTemplate_(features),
            parseToHtml: false,
          });
          const featureTabOpts = {
            icon: 'g-cartografia-pin',
            title: this.name,
            content: htmlAsText,
          };
          let popup = this.map.getPopup();
          if (isNullOrEmpty(popup)) {
            popup = new Popup();
            popup.addTab(featureTabOpts);
            this.map.addPopup(popup, coord);
          } else {
            popup.addTab(featureTabOpts);
          }
        }
      }
    }
  }

  /**
   * Maneja funciones de deselección de eventos.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   * @api stable
   */
  unselectFeatures() {
    // this.map.removePopup();
  }

  /**
   * Este método establece la clase de la fachada.
   * La fachada se refiere a
   * un patrón estructural como una capa de abstracción con un patrón de diseño.
   *
   * @function
   * @param {object} obj Patrón diseño para capas Vector.
   * @api stable
   */
  setFacadeObj(obj) {
    this.facadeVector_ = obj;
  }

  /**
   * Este método estable la proyección de la capa.
   * No disponible para Cesium.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @public
   * @function
   * @param {Array<Number>} oldProj Proyecciones.
   * @param {Array<Number>} newProj Nueva proyección a aplicar.
   * @api stable
   */
  setProjection_(oldProj, newProj) {
    console.warn(getValue('exception').no_setprojection); // eslint-disable-line
  }

  /**
   * Este método comprueba si un objeto es igual
   * a esta capa.
   *
   * @function
   * @param {object} obj Objeto a comparar.
   * @returns {Boolean} Verdadero es igual, falso si no.
   * @api stable
   */
  equals(obj) {
    let equals = false;
    if (obj instanceof Vector && this.constructor === obj.constructor) {
      equals = true;
    }
    return equals;
  }

  /**
   * Este método devuelve la extensión de todos los objetos geográficos, se
   * le puede pasar un filtro. Asíncrono.
   *
   * @function
   * @param {boolean} skipFilter Indica si se filtra por el filtro "skip".
   * @param {IDEE.Filter} filter Filtro.
   * @return {Array<number>} Extensión de los objetos geográficos.
   * @api stable
   */
  getFeaturesExtentPromise(skipFilter, filter) {
    return new Promise((resolve) => {
      const codeProj = this.map.getProjection().code;
      if (this.isLoaded() === true) {
        const features = this.getFeatures(skipFilter, filter);
        const extent = ImplUtils.getFeaturesExtent(features, codeProj);
        resolve(extent);
      } else {
        this.requestFeatures_().then((features) => {
          this.once(EventType.LOAD, () => {
            const extent = ImplUtils.getFeaturesExtent(features, codeProj);
            resolve(extent);
          });
        });
      }
    });
  }

  /**
   * Recarga los datos con el cargador de cada formato, conservando las ediciones locales.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   */
  async refreshSource(isCurrent = () => true) {
    const layer = this.cesiumLayer;
    const facade = this.facadeVector_;
    if (!layer || !this.loaded_ || !facade || this.source || this.vendorOptions_.source
      || !this.loader_?.loadForRefresh || !this.isAutoRefreshRemoteURL(this.url)) return;
    if (facade.isAutoRefreshPaused()) return;
    const projection = this.map.getProjection();
    const response = await this.loader_.loadForRefresh(
      projection,
      this.scaleLabel,
      this.layers,
      this.removeFolderChildren,
      this.label_,
      this.clampToGround,
    );
    // Construccion de forma asíncrona en Cesium
    // eslint-disable-next-line no-underscore-dangle
    await Promise.all(response.features.map((feature) => feature.getImpl().isLoadCesiumFeature_));
    if (!isCurrent() || this.cesiumLayer !== layer || facade.isAutoRefreshPaused()) return;
    // Mantiene el filtro y estilo de la fachada
    facade.removeFeatures(facade.getFeatures(true));
    await this.addFeatures_(response.features, true, true);
    if (isCurrent()) facade.resumeAutoRefresh();
    this.map?.getMapImpl().scene.requestRender();
    if (response.screenOverlay) {
      const overlay = ImplUtils.addOverlayImage(response.screenOverlay, this.map, layer);
      this.setScreenOverlayImg(overlay);
    }
  }

  /**
   * Este método actualiza la capa.
   * @function
   * @api stable
   */
  refresh() {
    if (!isNullOrEmpty(this.getLayer())) {
      const cesiumMap = this.map.getMapImpl();
      const oldzIndex = cesiumMap.dataSources.indexOf(this.getLayer());
      cesiumMap.dataSources.remove(this.getLayer(), false);
      const promise = cesiumMap.dataSources.add(this.getLayer());
      promise.then((l) => {
        const newzIndex = cesiumMap.dataSources.indexOf(l);
        const difIndex = oldzIndex - newzIndex;
        for (let i = 0; i < Math.abs(difIndex); i += 1) {
          if (difIndex < 0) {
            cesiumMap.dataSources.lower(l);
          } else {
            cesiumMap.dataSources.raise(l);
          }
        }
      });
    }
  }

  /**
   * Devuelve si la capa esta cargada o no.
   *
   * @function
   * @returns {Boolean} Verdadero cargada, falso si no.
   * @api stable
   */
  isLoaded() {
    return this.loaded_;
  }

  /**
   * Devuelve las propiedades del estilo que no se pueden representar con las
   * entidades de Cesium.
   *
   * @function
   * @param {IDEE.Style} style Estilo.
   * @returns {Array<String>} Propiedades no representables.
   * @api stable
   */
  getUnsupportedStyleProperties(style) {
    return findStyleProperties(style, UNSUPPORTED_STYLE_PROPERTIES);
  }

  /**
   * Este método destruye esta capa, limpiando el HTML
   * y anulando el registro de todos los eventos.
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    this.facadeVector_?.stopAutoRefresh();
    const cesiumMap = this.map.getMapImpl();
    // Eliminar el listener de tileLoadProgressEvent y lo pendiente de añadir
    this.removeTileLoadHandler_();
    this.pendingFeatures_ = [];
    this.pendingAdds_.clear();
    if (!isNullOrEmpty(this.cesiumLayer)) {
      cesiumMap.dataSources.remove(this.cesiumLayer, true);
      this.cesiumLayer = null;
    }
    this.extentClip_ = null;
    this.map = null;
  }

  /**
   * Este método establece la extensión máxima de la capa: los objetos geográficos que
   * quedan fuera dejan de dibujarse.
   *
   * @function
   * @param {Array<Number>|Object} extent Extensión máxima en grados.
   * @api stable
   * @expose
   */
  setMaxExtent(extent) {
    this.syncExtentClip_(extent);
  }
}

export default Vector;
