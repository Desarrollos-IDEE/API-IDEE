/* eslint-disable no-underscore-dangle */
/**
 * @module IDEE/impl/layer/MapLibre
 */
import {
  addParameters, isNull, isNullOrEmpty, isString, getResolutionFromScale, includes,
} from 'IDEE/util/Utils';

import geojsonPopupTemplate from 'templates/geojson_popup';
import { compileSync as compileTemplate } from 'IDEE/util/Template';
import Popup from 'IDEE/Popup';
import * as EventType from 'IDEE/event/eventtype';
import { MapLibreLayer } from '@geoblocks/ol-maplibre-layer';
import { setWorkerUrl } from 'maplibre-gl';
import LayerBase from './Layer';

// MapLibre carga su worker desde un fichero aparte: webpack lo publica junto al
// núcleo (dist/js) y esta URL se resuelve a partir del script del núcleo.
setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());

/**
 * @classdesc
 * MapLibre ofrecen la posibilidad de cargar styles (.json) de MapLibre.
 *
 * @api
 * @extends {IDEE.impl.layer.MapLibre}
 */

class MapLibre extends LayerBase {
  /**
   * Constructor principal de la clase. Crea una capa MapLibre
   * con parámetros especificados por el usuario.
   *
   * @constructor
   * @implements {IDEE.impl.layer.MapLibre}
   * @param {IDEE.layer.MapLibre.parameters} parameters Opciones de la fachada,
   * la fachada se refiere a
   * un patrón estructural como una capa de abstracción con un patrón de diseño.
   * @param {Mx.parameters.LayerOptions} options Parámetros opcionales para la capa.
   * - opacity: Opacidad de la capa (0-1), por defecto 1.
   * - minZoom. Zoom mínimo aplicable a la capa.
   * - maxZoom. Zoom máximo aplicable a la capa.
   * - minScale. Escala mínima aplicable a la capa.
   * - maxScale. Escala máxima aplicable a la capa.
   * - minResolution. Resolución mínima aplicable a la capa.
   * - maxResolution. Resolución máxima aplicable a la capa.
   * - disableBackgroundColor: Desactiva el color de fondo de la capa.
   * - displayInLayerSwitcher. Indica si la capa se muestra en el selector de capas.
   * @param {Object} vendorOptions Opciones para la biblioteca base.
   * @api
   */
  constructor(parameters, options, vendorOptions) {
    super(options, vendorOptions);
    /**
     * MapLibre formater_. Formato del objeto "MapLibre".
     */
    this.formater_ = null;

    /**
     * MapLibre popup_. Muestra el "popup".
     */
    this.popup_ = null;

    /**
     * MapLibre lastZoom_. Zoom anterior.
     */
    this.lastZoom_ = -1;

    /**
     * MapLibre projection_. Proyección de la capa.
     */
    this.projection_ = parameters.projection || 'EPSG:3857';

    /**
     * MapLibre features_. Objetos geográficos de la fuente de openlayers.
     */
    this.features_ = [];

    /**
     * MapLibre mode_. Modos de renderizado posible ("render" o "feature").
     */
    this.mode_ = parameters.mode;

    /**
     * MapLibre loaded_. Muestra si esta cargada la capa o no.
     */
    this.loaded_ = false;

    /**
     * MapLibre opacity_. Opacidad entre 0 y 1. Por defecto 1.
     */
    this.opacity_ = options.opacity || 1;

    /**
     * MapLibre visibility_. Indica si la capa es visible.
     */
    this.visibility_ = parameters.visibility !== false;

    /**
     * MapLibre layers_. Otras capas.
     */
    this.layers_ = parameters.layers;

    /**
     * MapLibre extract_.
     * Activa la consulta cuando se hace clic en un objeto geográfico,
     * por defecto falso.
     */
    this.extract = parameters.extract;

    this.url = parameters.url;

    this.maplibrestyle = parameters.maplibrestyle;

    this.options = options;

    this.vendorOptions = vendorOptions;

    this.disableBackgroundColor = options.disableBackgroundColor;

    if (isString(parameters.style)) {
      this.deserializedStyle = JSON.parse(decodeURIComponent(escape(window.atob(parameters.style.replace(' ', '+')))));
    }
  }

  /**
   * Este metodo añade la capa al mapa.
   *
   * @public
   * @function
   * @param {IDEE.impl.Map} map Mapa de la implementación.
   * @api
   */
  addTo(map, addLayer = true) {
    this.map = map;
    this.fire(EventType.ADDED_TO_MAP);

    const params = Object.keys(this.vendorOptions).length !== 0
      ? this.vendorOptions
      : {
        mapLibreOptions: {
          style: this.url || this.maplibrestyle,
        },
      };

    this.olLayer = new MapLibreLayer(params);

    this.setZooms_();
    this.setResolutions_();
    this.setVisible(this.visibility_);

    if (!isNullOrEmpty(this.options.minScale)) this.setMinScale(this.options.minScale);
    if (!isNullOrEmpty(this.options.maxScale)) this.setMaxScale(this.options.maxScale);

    if (addLayer) {
      this.map.getMapImpl().addLayer(this.olLayer);
    }

    if (this.disableBackgroundColor !== undefined) {
      this.changeDisableBackgroundColor_();
    }

    this.setOpacity(this.opacity_);
    if (this.url && this.maplibrestyle === undefined) {
      this.setMapLibreStyleByUrl_();
    }

    if (this.deserializedStyle) {
      this.facade.setMapLibreStyleFromId(this.deserializedStyle);
    }
  }

  handlerLoadMapLibre_() {
    return new Promise((resolve) => {
      if (this.olLayer.mapLibreMap !== undefined && this.olLayer.mapLibreMap.loaded()) {
        resolve();
      } else {
        const handlerMapLibreMap = () => {
          if (this.olLayer.mapLibreMap && this.olLayer.mapLibreMap.loaded()) {
            this.olLayer.un('change:visible', handlerMapLibreMap);
            this.olLayer.mapLibreMap.off('load', handlerMapLibreMap);
            resolve();
          }
        };
        if (this.olLayer.mapLibreMap === undefined) {
          this.olLayer.on('change:visible', handlerMapLibreMap);
        } else {
          this.olLayer.mapLibreMap.on('load', handlerMapLibreMap);
        }
      }
    });
  }

  handlerStyleLoad_() {
    return new Promise((resolve) => {
      this.handlerLoadMapLibre_().then(() => {
        if (this.olLayer.mapLibreMap.isStyleLoaded()) {
          resolve();
        } else {
          this.olLayer.mapLibreMap.once('style.load', () => {
            resolve();
          });
        }
      });
    });
  }

  changeDisableBackgroundColor_() {
    this.handlerStyleLoad_().then(() => {
      const mapLibreMap = this.olLayer.mapLibreMap;

      const background = mapLibreMap.getStyle().layers.find(({ type }) => type === 'background');
      if (!background) return;
      const idBackground = background.id;

      if (this.disableBackgroundColor === true) {
        mapLibreMap.setPaintProperty(idBackground, 'background-color', 'transparent');
      }

      if (this.disableBackgroundColor === false) {
        mapLibreMap.setPaintProperty(idBackground, 'background-color', '#f2f2f2');
        mapLibreMap.setLayoutProperty(idBackground, 'visibility', 'visible');
      }
    });
  }

  async setMapLibreStyleByUrl_() {
    const json = await fetch(this.url).then((response) => response.json());
    this.maplibrestyle = json;
  }

  getMapLibreStyleFromId(ids = []) {
    if (this.olLayer) {
      if (ids.length === 0) {
        return this.olLayer.mapLibreMap.getStyle().layers;
      }
      return this.olLayer.mapLibreMap.getStyle().layers.filter(({ id }) => ids.includes(id));
    }
  }

  /**
   * Este método establece la visibilidad de la capa.
   * @public
   * @function
   * @param {Boolean} visible Visibilidad de la capa.
   * @api stable
   */
  setStyleMap(style) {
    this.handlerStyleLoad_().then(() => {
      // eslint-disable-next-line no-underscore-dangle
      this.olLayer.mapLibreMap.style._loaded = false;
      this.olLayer.mapLibreMap.setStyle(style);
    });
  }

  setResolutions_() {
    if (!isNull(this.options)
      && !isNull(this.options.minScale) && !isNull(this.options.maxScale)) {
      const units = this.map.getProjection().units;
      this.options.minResolution = getResolutionFromScale(this.options.minScale, units);
      this.options.maxResolution = getResolutionFromScale(this.options.maxScale, units);

      this.olLayer.setMinResolution(this.options.minResolution);
      this.olLayer.setMaxResolution(this.options.maxResolution);
    }

    if (!isNull(this.options)
      && !isNull(this.options.minResolution) && !isNull(this.options.maxResolution)) {
      this.olLayer.setMinResolution(this.options.minResolution);
      this.olLayer.setMaxResolution(this.options.maxResolution);
    }
  }

  setZooms_() {
    this.olLayer.setMaxZoom(this.maxZoom);
    this.olLayer.setMinZoom(this.minZoom);
  }

  /**
   * Este método establece el valor de una propiedad de pintura.
   * @function
   * @public
   * @param {String} layerId Id de la capa.
   * @param {String} property Propiedad de pintura.
   * @param {*} value Valor de la propiedad.
   * @api
   */
  setPaintProperty(layer, property, value) {
    this.handlerStyleLoad_().then(() => {
      if (this.olLayer.mapLibreMap.isStyleLoaded()) {
        this.olLayer.mapLibreMap.setPaintProperty(layer, property, value);
      } else {
        this.olLayer.mapLibreMap.once('style.load', () => {
          this.olLayer.mapLibreMap.setPaintProperty(layer, property, value);
        });
      }
    });
  }

  /**
   * Este método establece el valor de una propiedad de diseño.
   * @function
   * @public
   * @param {String} layerId Id de la capa.
   * @param {String} property Propiedad de diseño.
   * @param {*} value Valor de la propiedad.
   * @api
   */
  setLayoutProperty(layer, property, value) {
    this.handlerStyleLoad_().then(() => {
      if (this.olLayer.mapLibreMap.isStyleLoaded()) {
        this.olLayer.mapLibreMap.setLayoutProperty(layer, property, value);
      } else {
        this.olLayer.mapLibreMap.once('style.load', () => {
          this.olLayer.mapLibreMap.setLayoutProperty(layer, property, value);
        });
      }
    });
  }

  // ! TODO
  getFeaturesExtentPromise() {}

  /**
   * Pasa los objetos geográficos a la plantilla.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   *
   * @public
   * @function
   * @param {ol.Feature} feature Objetos geográficos de Openlayers.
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

      if (key === 'vectorTileFeature') return;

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
   * Este método se ejecuta cuando se selecciona un objeto geográfico.
   * @public
   * @function
   * @param {ol.Feature} features Objetos geográficos de Openlayers.
   * @param {Array} coord Coordenadas.
   * @param {Object} evt Eventos.
   * @api stable
   */
  selectFeatures(features, coord, evt) {
    if (this.extract === true && this.isGetFeatureInfoActive()) {
      const feature = features[0];
      this.unselectFeatures();
      if (!isNullOrEmpty(feature)) {
        const popupTemplate = !isNullOrEmpty(this.template)
          ? this.template : geojsonPopupTemplate;
        let htmlAsText = compileTemplate(popupTemplate, {
          vars: this.parseFeaturesForTemplate_(features),
          parseToHtml: false,
        });
        if (this.legend) {
          const layerLegendHTML = `<div class="m-legend">${this.legend}</div>`;
          htmlAsText = layerLegendHTML + htmlAsText;
        }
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

  /**
   * Evento que se activa cuando se termina de hacer clic sobre
   * un objeto geográfico.
   *
   * @public
   * @function
   * @api stable
   */
  unselectFeatures() {
    if (!isNullOrEmpty(this.popup_)) {
      this.popup_.hide();
      this.popup_ = null;
    }
  }

  /**
   * Este método destruye el "popup" MapLibre.
   *
   * @public
   * @function
   * @api stable
   */
  removePopup() {
    if (!isNullOrEmpty(this.popup_)) {
      if (this.popup_.getTabs().length > 1) {
        this.popup_.removeTab(this.tabPopup_);
      } else {
        this.map.removePopup();
      }
    }
  }

  getFeatures(skipFilter, filter) {
    return [];
  }

  getStyle() {}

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
   * Devuelve la proyeccion de la capa.
   *
   * @public
   * @function
   * @returns {String} SRS de la capa.
   * @api stable
   */
  getProjection() {
    return this.projection_;
  }

  /**
   * Devuelve verdadero si la capa esta cargada.
   *
   * @function
   * @returns {Boolean} Verdadero.
   * @api stable
   */
  isLoaded() {
    return true;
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
    this.facade?.stopAutoRefresh();
    const olMap = this.map.getMapImpl();
    if (!isNullOrEmpty(this.olLayer)) {
      olMap.removeLayer(this.olLayer);
      this.olLayer = null;
    }
    if (!isNullOrEmpty(this.layers)) {
      this.layers.map(this.map.removeLayers, this.map);
      this.layers.length = 0;
    }
    this.map = null;
  }

  /**
   * Este método comprueba si un objeto es igual
   * a esta capa.
   *
   * @public
   * @function
   * @param {Object} obj Objeto a comparar.
   * @returns {Boolean} Verdadero es igual, falso si no.
   * @api
   */
  equals(obj) {
    return false;
  }

  /**
   * Recarga la fuente manteniendo la capa y sus opciones de representación.
   * - ⚠️ Advertencia: Este método no debe ser llamado por el usuario.
   * @public
   * @function
   */
  refreshSource() {
    const map = this.olLayer?.mapLibreMap;
    if (!map || !map.isStyleLoaded() || !map.areTilesLoaded()) return;
    const revision = Date.now();
    const remote = (value) => this.isAutoRefreshRemoteURL(value);
    const url = (value) => addParameters(value, { _ideeRefresh: revision });
    let updated = false;
    Object.entries(map.getStyle().sources).forEach(([id, options]) => {
      const source = map.getSource(id);
      if (options.tiles?.length && options.tiles.every(remote) && source.setTiles) {
        source.setTiles(options.tiles.map(url));
      } else if (remote(options.url) && source.setUrl) {
        source.setUrl(url(options.url));
      } else if (remote(options.data) && source.setData) {
        source.setData(url(options.data));
      } else if (remote(options.url) && source.updateImage) {
        source.updateImage({ url: url(options.url) });
      } else return;
      updated = true;
    });
    if (updated) map.triggerRepaint();
  }
}

export default MapLibre;
