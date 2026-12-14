/* eslint-disable no-underscore-dangle,no-param-reassign */
/**
 * @module IDEE/control/LayerswitcherControl
 */

import LayerswitcherImplControl from 'impl/layerswitchercontrol';
import addServicesTemplate from '../../templates/addservices';
import resultstemplate from '../../templates/addservicesresults';
import customQueryFiltersTemplate from '../../templates/customqueryfilters';
import templateEmpty from '../../templates/emptycontent';
import infoTemplate from '../../templates/information';
import infoTemplateOGC from '../../templates/informationogc';
import infoTemplateOthers from '../../templates/informationothers';
import layerGroupTemplate from '../../templates/layergroup';
import layerGroupChildTemplate from '../../templates/layergroupchild';
import layerModalTemplate from '../../templates/layermodal';
import template from '../../templates/layerswitcher';
import templateAux from '../../templates/layerswitchercontent';
import ogcModalTemplate from '../../templates/ogcmodal';
import {
  createSelectGroup,
  displayLayers,
  fiendLayerInGroup,
  filterGroups,
  getAllLayersGroup, getAllLayersSection,
  getLayerSelectGroup,
} from './groupLayers';
import { getValue } from './i18n/language';
import ogcModeTemplate from '../../templates/ogcmode';
import generateSortable from './sortable';
import LayerStyles from './layerStyles';
import SLDFileLoader from './sldFileLoader';
import StyleDialog from './styleDialog';
import {
  parseOGCAPIUrl, isCollectionsPath, isSameService, isDataFileUrl,
} from './ogcapi/ogcapiurl';
import detectOGCAPIFeatures from './ogcapi/ogcapidetector';
import DataIDEEService, {
  DATAIDEE_FOUND, DATAIDEE_PROTECTED, DATAIDEE_NOT_FOUND, DATAIDEE_UNREACHABLE,
  DATAIDEE_COLLECTIONS_ERROR, DATAIDEE_URL_BASE, DATAIDEE_URL_OGC, getDataIDEEPathKind,
} from './ogcapi/dataideeservice';
import {
  createOGCAPIModes, getModeByLayerType, MODE_STANDARD, MODE_DATAIDEE,
} from './ogcapi/ogcapimodes';
import TokenStore from './auth/tokenstore';
import DataIDEEAuthManager, { AUTH_LOCKED, AUTH_UNLOCKED } from './auth/authmanager';
import AuthButton from './auth/authbutton';
import createLayoutManager from './geopackagelayout/createlayoutmanager';
import {
  TRANSLATIONS_INFO_LAYER,
  TRANSLATIONS_OGCAPIFEATURES_WMS_WMTS,
  eventIconTarget,
  legendInfo,
  selectDefaultRange,
  showHideLayersEye,
  showHideLayersRadio,
  showModalChangeName,
  styleLayers,
} from './toolsLayers';
import {
  addAttributions, focusModal,
  removeLayersInLayerSwitcher,
  reorderLayers,
} from './utils';

const CATASTRO = '//ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx';
const CODSI_CATALOG = 'https://www.idee.es/csw-inspire-idee/srv/spa/q?_content_type=json&bucket=s101&facet.q=type%2Fservice&fast=index&from=*1&keyword=WMS%20or%20Web%20Map%20Service%20or%20WMTS%20or%20Web%20Map%20Tile%20Service%20or%20TMS%20or%20MVT%20or%20Features%20WFS&resultType=details&sortBy=title&sortOrder=asc&to=*2';
const CODSI_PAGESIZE = 9;

// IDs HTML
// - CODSI
const LAYER_GROUP = '#m-layerswitcher-layerGroup';
const CODSI = '#m-layerswitcher-addservices-codsi';
const CODSI_BTN = '#m-layerswitcher-addservices-codsi-btn';
const CODSI_FILTER = '#m-layerswitcher-addservices-codsi-filter-btn';
const CODSI_SEARCH = '#m-layerswitcher-addservices-codsi-search-input';
const CODSI_CLEAN = '#m-layerswitcher-addservices-codsi-clean-btn';
const SEARCH_INPUT = '#m-layerswitcher-addservices-search-input';

const OGC_CONTAINER = '#m-layerswitcher-ogcCContainer';
const OGC_MODE = '#m-layerswitcher-ogc-mode';
const OGC_MODE_SELECT = '#m-layerswitcher-ogc-mode-select';
const OGC_AUTH = '#m-layerswitcher-ogc-auth';
const ADDSERVICES = '.m-layerswitcher-addservices';
const ADDSERVICES_RESULTS = '#m-layerswitcher-addservices-results';
const LAYERS_CONTAINER = '#m-layerswitcher-layerContainer';

// - Suggestions
const LIST_BTN = '#m-layerswitcher-addservices-list-btn';
const ADDSERVICES_SUGGESTIONS = '#m-layerswitcher-addservices-suggestions';

// - Search
const SEARCH_BTN = '#m-layerswitcher-addservices-search-btn';

// - Modal
// Diálogo de información en el que se muestran los modales del plugin
const INFO_DIALOG = 'div.m-dialog.info';

const SPINER_FATHER = '.m-layerswitcher-search-panel';

const SHOW_BUTTON = [1, 2, 3]; // Añadir más numeros para mostrar más botones

export default class LayerswitcherControl extends IDEE.Control {
  constructor(options = {}) {
    if (IDEE.utils.isUndefined(LayerswitcherImplControl)
      || (IDEE.utils.isObject(LayerswitcherImplControl)
        && IDEE.utils.isNullOrEmpty(Object.keys(LayerswitcherImplControl)))) {
      IDEE.exception(getValue('exception.impl'));
    }

    const impl = new LayerswitcherImplControl();
    super('Layerswitcher', impl);

    // Fachada del control
    impl.facadeControl = this;

    // Paginacion
    this.pages_ = {
      total: 0,
      actual: 1,
      element: 0,
    };
    this.numPages_ = 5;

    // Mapa
    this.map_ = undefined;

    // Plantilla del control
    this.template_ = undefined;

    // Determina el modo de selección de las capas
    this.modeSelectLayers = options.modeSelectLayers;

    // Determina si se ha seleccionado una capa mediante radio
    this.isCheckedLayerRadio = false;

    //  Listado de capas overlays
    this.overlayLayers = [];

    // Determina si se van a mostrar o si se van a ocultar todas las capas
    this.statusShowHideAllLayers = true;

    // Añadir control añadir capas
    this.isAddLayers = IDEE.utils.isNullOrEmpty(options.addLayers) ? true : options.addLayers;

    // Añadir control mostrar/ocultar capas
    this.isStatusLayers = IDEE.utils.isNullOrEmpty(options.statusLayers)
      ? true : options.statusLayers;

    // Herramientas para mostrar en las capas
    this.tools = options.tools;

    // Añadir control transparencia
    this.isTransparency = false;

    // Añadir control leyenda
    this.isLegend = false;

    // Añadir control zoom
    this.isZoom = false;

    // Añadir control informacion
    this.isInformation = false;

    // Añadir control de estilos
    this.isStyle = false;

    this.isSLD = false;

    // Añadir control eliminar
    this.isDelete = false;

    // Permite saber si se permite movimiento de capas
    this.isMoveLayers = options.isMoveLayers;

    // Permite saber si el plugin está colapsado o no
    this.collapsed = options.collapsed;

    // Listado de capas precargadas/
    this.precharged = options.precharged;

    // Determina si permite o no servicios http
    this.http = options.http;

    // Determina si permite o no servicios https
    this.https = options.https;

    // Filtro
    this.filterName = undefined;

    // active codsi
    this.codsiActive = options.showCatalog;

    // Determina si se desea usar proxy en las peticiones
    this.useProxy = options.useProxy;

    // Estado inicial del proxy
    this.statusProxy = options.statusProxy;

    this.select_codsi = 1; // Seleccionado por defecto

    // Mostrar tipo
    this.displayLabel = options.displayLabel;

    // order
    this.order = options.order;

    // Attribution
    this.useAttributions_ = options.useAttributions;

    // Sesiones y último modo de carga de los servicios OGC API Features
    this.tokenStore_ = new TokenStore();

    // Gestor de sesiones DataIDEE y modos de carga OGC API (se crean con el mapa)
    this.authManager_ = undefined;
    this.ogcModes_ = undefined;

    // Estado del servicio OGC API Features abierto en el diálogo
    this.ogcState_ = undefined;

    // Botón de sesión del servicio OGC API abierto
    this.authButton_ = undefined;

    // Servicios OGC API identificados como DataIDEE al abrirlos: sus colecciones
    // exigen autenticación o publican la API de autenticación de DataIDEE
    this.dataIDEEServices_ = new Set();
    // Colecciones leídas al detectar el último servicio OGC API: { root, json }
    this.ogcPrefetch_ = null;

    // Capas DataIDEE con aviso de no autorizado registrado
    this.watchedDataIDEELayers_ = new WeakSet();

    // Identificador de la última petición de colecciones
    this.ogcRequestId_ = 0;

    this.renderRevision_ = 0;

    this.layerStyles_ = new LayerStyles({
      getServices: () => this.getPrechargedServices(),
      matchesUrl: (serviceUrl, layerUrl) => this.checkUrls(serviceUrl, layerUrl),
      getToolsSupport: (layer) => this.getImpl().getLayerToolsSupport(layer),
    });

    this.styleDialog_ = new StyleDialog({
      layerStyles: this.layerStyles_,
      loader: new SLDFileLoader({ layerStyles: this.layerStyles_ }),
    });
  }

  // Esta función crea la vista
  createView(map) {
    this.map_ = map;
    if (IDEE.utils.isString(this.tools)) {
      this.tools = this.tools.split(',');
    }
    this.tools.forEach((tool) => {
      if (tool === 'transparency') {
        this.isTransparency = true;
      }
      if (tool === 'legend') {
        this.isLegend = true;
      }
      if (tool === 'zoom') {
        this.isZoom = true;
      }
      if (tool === 'information') {
        this.isInformation = true;
      }
      if (tool === 'style') {
        this.isStyle = true;
      }
      if (tool === 'sld') {
        this.isSLD = true;
      }
      if (tool === 'delete') {
        this.isDelete = true;
      }
    });

    this.authManager_ = new DataIDEEAuthManager(map, this.tokenStore_);
    this.ogcModes_ = createOGCAPIModes(this.authManager_);
    this.authManager_.onSessionChange((root, token) => this.onOGCSessionChange_(root, token));

    map.on(IDEE.evt.ADDED_LAYER, (layers) => {
      [].concat(layers).filter((layer) => layer?.type === 'DataIDEE')
        .forEach((layer) => this.watchDataIDEELayer_(layer));

      if (this.modeSelectLayers === 'radio'
        && this.isCheckedLayerRadio === true) {
        layers.forEach((layer) => {
          if (layer.isBase === false && layer.displayInLayerSwitcher) {
            if (layer instanceof IDEE.layer.LayerGroup) {
              this.recursiveVisibleHide_(layer, false);
            } else {
              layer.setVisible(false);
            }
          }
        });
      }
      this.refreshPanel_();
    });

    map.on(IDEE.evt.REMOVED_LAYER, () => {
      this.refreshPanel_();
    });

    map.on(IDEE.evt.CHANGE_WMC, () => {
      this.refreshPanel_();
    });

    map.on(IDEE.evt.CHANGE_PROJ, () => {
      this.refreshPanel_();
    });

    map.on(IDEE.evt.COMPLETED, () => {
      this.refreshPanel_();
    });

    this.geopackageLayout_ = createLayoutManager(map, {
      onChange: () => this.refreshPanel_(),
      order: this.order,
    });
    this.geopackageLayout_.start();

    return new Promise((success) => {
      this.getTemplateVariables(map).then((templateVars) => {
        const html = IDEE.template.compileSync(template, {
          vars: templateVars,
        });

        this.template_ = html;
        this.template_.addEventListener('click', this.clickLayer.bind(this), false);
        this.template_.addEventListener('input', this.inputLayer.bind(this), false);

        this.syncRenderEvent_();
        this.template_.querySelector('#layerswitcher-add-layer').addEventListener('click', this.openAddServices.bind(this), false);
        this.template_.querySelector('#layerswitcher-add-layer').addEventListener('touchstart', this.openAddServices.bind(this), false);
        this.accessibilityTab(this.template_);

        success(this.template_);
      });
    });
  }

  recursiveVisibleHide_(layerGroup, visible) {
    layerGroup.getLayers().forEach((subLayer) => {
      if (subLayer instanceof IDEE.layer.LayerGroup) {
        this.recursiveVisibleHide_(subLayer, visible);
      } else {
        subLayer.setVisible(visible);
      }
    });
  }

  /**
   * Repinta el panel cuando el mapa cambia (WMC, proyección, capas…).
   * Solo actúa si el plugin está abierto (rendercomplete activo).
   *
   * @private
   */
  refreshPanel_() {
    if (IDEE.utils.isNullOrEmpty(this.template_)
      || !this.getImpl().isRenderEventRegistered()) {
      return;
    }
    // this.statusShowHideAllLayers = undefined;
    this.render();
  }

  addEventPanel(panel) {
    this.panel_ = panel;
    panel.on(IDEE.evt.SHOW, () => this.collapsedPlugin());
    panel.on(IDEE.evt.HIDE, () => this.collapsedPlugin());
    this.syncRenderEvent_();
  }

  /**
   * El control solo se repinta con los cambios del mapa mientras el panel está
   * abierto (sin panel conocido, siempre).
   *
   * @private
   */
  syncRenderEvent_() {
    this.getImpl().removeRenderComplete();
    if (IDEE.utils.isNullOrEmpty(this.panel_) || !this.panel_.isCollapsed()) {
      this.getImpl().registerEvent(this.map_);
    }
  }

  // Esta función devuelve las variables para la plantilla
  getTemplateVariables(map) {
    return new Promise((success, fail) => {
      if (!IDEE.utils.isNullOrEmpty(map)) {
        this.overlayLayers = map.getRootLayers().filter((layer) => {
          const isTransparent = (layer.transparent === true);
          const displayInLayerSwitcher = (layer.displayInLayerSwitcher === true);
          const isLayerGroup = (layer instanceof IDEE.layer.LayerGroup);
          const isNotWMC = (layer.type !== IDEE.layer.type.WMC);
          return isTransparent && displayInLayerSwitcher && !isLayerGroup && isNotWMC;
        });

        const overlayLayersPromise = Promise
          .all(this.overlayLayers.map(this.parseLayerForTemplate_.bind(this)));
        overlayLayersPromise.then((parsedOverlayLayers) => {
          success({
            someLayerGroup: map.getLayerGroup().length > 0,
            overlayLayers: parsedOverlayLayers,
            ...this.getTemplateVariablesValues(),
          });
        });
      }
    });
  }

  getTemplateVariablesValues() {
    return {
      translations: {
        layers: getValue('layers'),
        show_hide: getValue('show_hide'),
        hide_service: getValue('hide_service'),
        show_service: getValue('show_service'),
        changeName: getValue('change_name'),
        show_all_services: getValue('show_all_services'),
        hide_all_services: getValue('hide_all_services'),
        zoom: getValue('zoom'),
        info_metadata: getValue('info_metadata'),
        remove_layer: getValue('remove_layer'),
        change_style: getValue('change_style'),
        add: getValue('add'),
        add_service: getValue('add_service'),
        load_layers: getValue('load_layers'),
        load_ext_services_empty: getValue('load_ext_services_empty'),
      },
      allVisible: !this.statusShowHideAllLayers,
      isRadio: this.modeSelectLayers === 'radio',
      isEyes: this.modeSelectLayers === 'eyes',
      isTransparency: this.isTransparency,
      isLegend: this.isLegend,
      isZoom: this.isZoom,
      isInformation: this.isInformation,
      isStyle: this.isStyle,
      isSLD: this.isSLD,
      isDelete: this.isDelete,
      displayLabel: !this.displayLabel,
      isAddLayers: !this.isAddLayers,
      isStatusLayers: !this.isStatusLayers,
    };
  }

  // Indica si el diálogo de estilos de la capa ofrece la carga de estilos SLD
  canUploadSLD_(layer) {
    return this.isSLD && this.layerStyles_.supportsClientStyles(layer);
  }

  // Esta función monta objeto con propiedades de la capa para la plantilla
  parseLayerForTemplate_(layer) {
    const layerTitle = layer.legend || layer.name;
    const hasMetadata = !IDEE.utils.isNullOrEmpty(layer.capabilitiesMetadata)
      && !IDEE.utils.isNullOrEmpty(layer.capabilitiesMetadata?.abstract);

    return new Promise((success) => {
      const styleTool = (this.isStyle && this.layerStyles_.hasAlternatives(layer))
        || this.canUploadSLD_(layer);
      // Herramientas que la implementación no admite para esta capa
      const toolsSupport = this.getImpl().getLayerToolsSupport(layer) || {};
      const layerVarTemplate = {
        transparencySupported: toolsSupport.transparency !== false,
        zoomSupported: toolsSupport.zoom !== false,
        title: layerTitle,
        type: layer.type,
        dataOrder: layer.getZIndex(),
        visible: (layer.isVisible() === true),
        idLayer: layer.idLayer,
        id: layer.name,
        url: layer.url,
        outOfRange: !layer.inRange(),
        checkedLayer: layer.checkedLayer || 'false',
        opacity: layer.getOpacity(),
        metadata: hasMetadata,
        styleTool,
      };
      success(layerVarTemplate);
    });
  }

  parseSectionForTemplate_(section) {
    const sectionLayers = section.getAllLayers();
    let visible = false;
    if (sectionLayers.length > 0) {
      visible = sectionLayers.some((l) => l.isVisible() === true);
    }

    return Promise.resolve({
      title: section.title,
      type: 'Section',
      dataOrder: section.getZIndex() || section.order || 0,
      visible,
      idLayer: section.idSection,
      id: section.idSection,
      url: '',
      outOfRange: false,
      checkedLayer: visible ? 'true' : 'false',
      opacity: 1,
      metadata: false,
      styleTool: false,
    });
  }

  async generateTemplateLayerGroup(root = this.template_) {
    const layersFilter = filterGroups(this.map_.getLayers());

    if (layersFilter.length === 0) {
      return;
    }

    // eslint-disable-next-line no-restricted-syntax
    for (const layer of layersFilter) {
      if (layer instanceof IDEE.layer.LayerGroup) {
        // eslint-disable-next-line no-await-in-loop
        const layerGroupHTML = await this.recursiveLayerGroupTemplate_(layer);

        [...layerGroupHTML.querySelectorAll('.layerswitcher-ul-layersGroup')].forEach((group) => {
          this.orderLayers(group);
        });

        root.querySelector('.layerswitcher-ul-layers').appendChild(layerGroupHTML);
      }
    }
  }

  async generateTemplateSection(root = this.template_) {
    const sections = this.map_.getSections();

    if (sections.length === 0) {
      return;
    }

    // eslint-disable-next-line no-restricted-syntax
    for (const section of sections) {
      // eslint-disable-next-line no-await-in-loop
      const sectionHTML = await this.recursiveSectionTemplate_(section);

      [...sectionHTML.querySelectorAll('.layerswitcher-ul-layersGroup')].forEach((group) => {
        this.orderLayers(group);
      });

      root.querySelector('.layerswitcher-ul-layers').appendChild(sectionHTML);
    }
  }

  recursiveSectionTemplate_(section, parentSection = null) {
    return new Promise((resolve, reject) => {
      this.parseSectionForTemplate_(section)
        .then((varsSection) => {
          const html = IDEE.template.compileSync(layerGroupTemplate, {
            vars: {
              changeName: getValue('change_name'),
              displayGroup: !section.collapsed,
              show_group: getValue('show_group'),
              hide_group: getValue('hide_group'),
              nameRadio: parentSection === null
                ? 'm-layerswitcher-radioLayers'
                : parentSection.idSection,
              ...varsSection,
              ...this.getTemplateVariablesValues(),
            },
          });

          const layerPromises = reorderLayers(filterGroups(section.getChildren(), false))
            .map((child) => {
              if (child instanceof IDEE.layer.Section) {
                return this.recursiveSectionTemplate_(child, section).then((subSectionHTML) => {
                  html.querySelector('.layerswitcher-ul-layersGroup').appendChild(subSectionHTML);
                });
              }
              return this.parseLayerForTemplate_(child).then((varsSubLayer) => {
                const li = IDEE.template.compileSync(layerGroupChildTemplate, {
                  vars: {
                    nameRadio: section.idSection,
                    ...varsSubLayer,
                    ...this.getTemplateVariablesValues(),
                  },
                });

                html.querySelector('.layerswitcher-ul-layersGroup').appendChild(li);
              });
            });

          Promise.all(layerPromises)
            .then(() => resolve(html))
            .catch(reject);
        })
        .catch(reject);
    });
  }

  recursiveLayerGroupTemplate_(layer) {
    return new Promise((resolve, reject) => {
      this.parseLayerForTemplate_(layer)
        .then((varsGroup) => {
          const html = IDEE.template.compileSync(layerGroupTemplate, {
            vars: {
              changeName: getValue('change_name'),
              displayGroup: layer.display === undefined ? true : layer.display,
              show_group: getValue('show_group'),
              hide_group: getValue('hide_group'),
              nameRadio: fiendLayerInGroup(layer, this.map_)?.idLayer || 'm-layerswitcher-radioLayers',
              ...varsGroup,
              ...this.getTemplateVariablesValues(),
            },
          });

          const layerPromises = reorderLayers(filterGroups(layer.getLayers(), false))
            .map((sublayer) => {
              if (sublayer instanceof IDEE.layer.LayerGroup) {
                return this.recursiveLayerGroupTemplate_(sublayer).then((subLayerGroupHTML) => {
                  html.querySelector('.layerswitcher-ul-layersGroup').appendChild(subLayerGroupHTML);
                });
              }
              return this.parseLayerForTemplate_(sublayer).then((varsSubLayer) => {
                const li = IDEE.template.compileSync(layerGroupChildTemplate, {
                  vars: {
                    nameRadio: layer.idLayer,
                    ...varsSubLayer,
                    ...this.getTemplateVariablesValues(),
                  },
                });

                html.querySelector('.layerswitcher-ul-layersGroup').appendChild(li);
              });
            });

          Promise.all(layerPromises)
            .then(() => resolve(html))
            .catch(reject);
        })
        .catch(reject);
    });
  }

  // Esta función renderiza la plantilla
  async render() {
    this.renderRevision_ += 1;
    const revision = this.renderRevision_;
    const isLatest = () => revision === this.renderRevision_;
    const showLayers = this.map_.getLayers().findIndex((layer) => {
      return layer.isBase === false && layer.displayInLayerSwitcher;
    }) > -1 || this.map_.getSections().length > 0;

    if (showLayers) {
      const templateVars = await this.getTemplateVariables(this.map_);
      if (!isLatest()) return;

      const html = IDEE.template.compileSync(templateAux, {
        vars: templateVars,
      });

      // La lista se construye fuera del documento y solo se sustituye si ha cambiado:
      // repintar sin cambios rehacía las filas bajo el puntero y se perdían clics
      const content = document.createElement('div');
      content.innerHTML = html.innerHTML;
      await this.generateTemplateLayerGroup(content);
      await this.generateTemplateSection(content);
      if (!isLatest()) return;
      const ulContainer = content.querySelector('.layerswitcher-ul-layers');
      if (ulContainer !== null) this.orderLayers(ulContainer);

      const empty = this.template_.querySelector('#layerswitcher-layers-empty');
      const layers = this.template_.querySelector('#layerswitcher-layers');
      if (empty.innerHTML !== '' || layers.innerHTML !== content.innerHTML) {
        empty.innerHTML = '';
        layers.replaceChildren(...content.childNodes);

        const layerList = this.template_.querySelector('.layerswitcher-ul-layers');
        if (layerList !== null && this.isMoveLayers) {
          generateSortable(this.map_, this.overlayLayers);
        }
      }

      this.defaultRangeSelect_();
    } else {
      const html = IDEE.template.compileSync(templateEmpty, {
        vars: {
          text: this.getTemplateVariablesValues().translations.load_ext_services_empty,
        },
      });
      this.template_.querySelector('#layerswitcher-layers').innerHTML = '';
      this.template_.querySelector('#layerswitcher-layers-empty').innerHTML = html.outerHTML;
    }
  }

  defaultRangeSelect_() {
    if (this.modeSelectLayers === 'radio' && this.isCheckedLayerRadio === false) {
      const radioButtons = this.template_.querySelectorAll('input[type=radio]');
      if (radioButtons.length > 0) {
        this.isCheckedLayerRadio = true;

        selectDefaultRange(radioButtons, this.map_);
      }
    }
  }

  orderLayers(ulContainer) {
    const items = [...ulContainer.children];

    items.sort((a, b) => b.dataset.order - a.dataset.order);

    ulContainer.innerHTML = '';

    items.forEach((item) => ulContainer.appendChild(item));
  }

  // Al abrir o cerrar el panel: repinta al abrirlo y activa o quita el repintado automático
  collapsedPlugin() {
    if (!IDEE.utils.isNullOrEmpty(this.template_) && !this.panel_?.isCollapsed()) {
      this.render();
    }
    this.syncRenderEvent_();
  }

  // Esta función detecta cuando se hace click en la plantilla y efectúa la acción correspondiente
  clickLayer(evtParameter) {
    const evt = (evtParameter || window.event);

    if (evt.target.id === 'layerswitcher-hide-show-all-layers') {
      this.showHideAllLayers();
    } else {
      const layer = this.findLayer(evt)[0];

      if (layer) {
        // ? Cambiar nombre de la capa
        showModalChangeName(layer, evt.target, this.order, () => this.render());
        // ? Mostrar/Ocultar capa (modo eye)
        showHideLayersEye(evt, layer, this);
        // ? Mostrar/Ocultar capa (modo radio)
        showHideLayersRadio(layer, this.map_, evt.target);
        // ? Leyenda de la capa
        legendInfo(evt, layer, this.useProxy, this.statusProxy);
        // ? Zoom a la capa
        eventIconTarget(layer, this.map_, this.order, evt, this.getImpl());
        // ? Cambiar estilo de la capa
        styleLayers(layer, evt, this.styleDialog_, {
          order: this.order,
          canUpload: this.canUploadSLD_(layer),
        });

        // ? Información de la capa
        if (evt.target.className.indexOf('g-cartografia-btn-layerswitcher-info') > -1) {
          const ogcMode = getModeByLayerType(this.ogcModes_, layer.type);
          if (ogcMode) {
            const { url: metadataURL, htmlUrl, options } = ogcMode.getLayerInfoRequest(layer);
            let jsonResponseOgc;
            // IDEE.proxy(this.useProxy);
            IDEE.remote.get(metadataURL, null, options).then((response) => {
              jsonResponseOgc = JSON.parse(response.text);
              const vars = {
                title: jsonResponseOgc.title,
                abstract: jsonResponseOgc.description,
                hasMetadata: !IDEE.utils.isNullOrEmpty(htmlUrl),
                metadata: htmlUrl,
                isOgc: true,
                translations: TRANSLATIONS_OGCAPIFEATURES_WMS_WMTS,
              };
              const nFeatures = layer.getFeatures().length;
              if (nFeatures > 0) {
                this.pages_ = {
                  total: 0,
                  actual: 1,
                  element: 0,
                };
                const attributes = [];
                const features = layer.getFeatures();
                const headerAtt = Object.keys(features[0].getAttributes());
                features.forEach((feature) => {
                  const properties = Object.values(feature.getAttributes());
                  if (!IDEE.utils.isNullOrEmpty(properties)) {
                    attributes.push({
                      properties,
                    });
                  }
                });
                if (!IDEE.utils.isUndefined(headerAtt)) {
                  vars.pages = this.pageResults_(attributes);
                  vars.allAttributes = attributes;
                  vars.attributes = (IDEE.utils.isNullOrEmpty(attributes)) ? false : attributes
                    .slice(this.pages_.element, this.pages_.element + this.numPages_);
                } else {
                  vars.attributes = attributes;
                }
                vars.headerAtt = headerAtt;
              }
              this.renderInfo(vars, 'OGCAPIFeatures');
              this.latestVars_ = vars;
              if (layer instanceof IDEE.layer.Vector) {
                if (document.querySelector('#m-layerswitcher-next')) {
                  const next = document.querySelector('#m-layerswitcher-next');
                  next.addEventListener('click', this.nextPage_.bind(this));
                  next.addEventListener('keyup', (event) => {
                    event.preventDefault();
                    if (event.keyCode === 13) {
                      next.click();
                    }
                  });

                  const previous = document.querySelector('#m-layerswitcher-previous');
                  previous.addEventListener('click', this.previousPage_.bind(this));
                  previous.addEventListener('keyup', (event) => {
                    event.preventDefault();
                    if (event.keyCode === 13) {
                      previous.click();
                    }
                  });
                  this.hasNext_();
                  this.hasPrevious_();
                }
              }
            }).catch(() => {
              IDEE.dialog.error(getValue('exception.error_ogc'), undefined, this.order);
            });
            // IDEE.proxy(this.statusProxy);
          } else if (layer.type === 'WMS' || layer.type === 'WMTS') {
            const vars = {
              name: layer.name, // nombre
              title: layer.legend, // titulo
              abstract: layer.capabilitiesMetadata?.abstract, // resumen
              translations: TRANSLATIONS_OGCAPIFEATURES_WMS_WMTS,
            };

            vars.capabilities = this.addCapabilitiesInformation(layer);
            if (layer.capabilitiesMetadata?.metadataURL) {
              vars.metadata = layer.capabilitiesMetadata.metadataURL[0].OnlineResource;
            }
            vars.provider = this.informationProvider(layer);
            // IDEE.proxy(this.useProxy);
            IDEE.remote.get(vars.capabilities).then((response) => {
              const inspireUrl = response.text.split('<inspire_common:URL>')[1];
              const urlService = inspireUrl ? inspireUrl.split('<')[0].split('&amp;').join('&') : undefined;
              if (!IDEE.utils.isNullOrEmpty(urlService) && IDEE.utils.isUrl(urlService)) {
                vars.metadata_service = urlService;
                vars.hasMetadata = true;
              }

              if (IDEE.utils.isNullOrEmpty(vars.metadata) || !IDEE.utils.isUrl(vars.metadata)) {
                if (vars.metadata_service !== undefined) {
                  this.infoDownloadCenter(vars.metadata_service, vars);
                } else {
                  this.renderInfo(vars);
                }
              } else {
                vars.hasMetadata = true;
                this.infoDownloadCenter(vars.metadata, vars);
              }
            }).catch((err) => {
              this.renderInfo(vars);
            });
            // IDEE.proxy(this.statusProxy);
          } else {
            let rendInfo = true;
            const vars = {
              name: layer.name, // nombre
              title: layer.legend, // titulo
              translations: TRANSLATIONS_INFO_LAYER,
            };
            if (layer instanceof IDEE.layer.Vector) {
              const nFeatures = layer.getFeatures().length;
              vars.numberFeatures = nFeatures;
              const ext = layer.getMaxExtent();
              vars.extension = IDEE.utils.isNullOrEmpty(ext) ? ext : ext.toString().replaceAll(',', ', ');
              if (nFeatures > 0) {
                this.pages_ = {
                  total: 0,
                  actual: 1,
                  element: 0,
                };
                const attributes = [];
                const features = layer.getFeatures();
                const headerAtt = Object.keys(features[0].getAttributes());
                features.forEach((feature) => {
                  const properties = Object.values(feature.getAttributes());
                  if (!IDEE.utils.isNullOrEmpty(properties)) {
                    attributes.push({
                      properties,
                    });
                  }
                });
                if (!IDEE.utils.isUndefined(headerAtt)) {
                  vars.pages = this.pageResults_(attributes);
                  vars.allAttributes = attributes;
                  vars.attributes = (IDEE.utils.isNullOrEmpty(attributes)) ? false : attributes
                    .slice(this.pages_.element, this.pages_.element + this.numPages_);
                } else {
                  vars.attributes = attributes;
                }
                vars.headerAtt = headerAtt;
              }
            }

            const type = layer.type;
            if (type === 'MVT' || type === 'TMS' || type === 'XYZ') {
              rendInfo = false;
              let url = layer.url;
              const regex = /\{z\}\/\{x\}\/\{(-?)y\}\/?.*$/;
              url = url.replace(regex, 'metadata.json');
              const ext = layer.getMaxExtent();
              vars.extension = IDEE.utils.isNullOrEmpty(ext) ? ext : ext.toString().replaceAll(',', ', ');
              // IDEE.proxy(this.useProxy);
              IDEE.remote.get(url).then((response) => {
                if (response.code === 200) {
                  const res = JSON.parse(response.text);
                  const others = {};
                  if (res.id) {
                    others.id = res.id;
                  }
                  if (res.attribution) {
                    others.attribution = res.attribution;
                  }
                  if (res.description) {
                    others.description = res.description;
                  }
                  if (res.minzoom !== undefined) {
                    others.minzoom = res.minzoom.toString();
                  }
                  if (res.maxzoom !== undefined) {
                    others.maxzoom = res.maxzoom.toString();
                  }
                  if (res.center) {
                    others.center = res.center.toString().replaceAll(',', ', ');
                  }
                  if (Object.keys(others).length > 0) {
                    vars.others = others;
                  }
                }
                this.renderInfo(vars, 'Others');
              });
              // IDEE.proxy(this.statusProxy);
            } else if (type === 'OSM' || type === 'MBTiles') {
              const ext = layer.getMaxExtent();
              vars.extension = IDEE.utils.isNullOrEmpty(ext) ? ext : ext.toString().replaceAll(',', ', ');
            }
            if (rendInfo) {
              this.renderInfo(vars, 'Others');
              this.latestVars_ = vars;
            }
            if (layer instanceof IDEE.layer.Vector) {
              // Esperar que se muestre el modal
              const loadFeatures = () => {
                setTimeout(() => {
                  const loaded = document.querySelector('#m-layerswitcher-next');
                  if (loaded) {
                    if (document.querySelector('#m-layerswitcher-next')) {
                      this.latestVars_ = vars;
                      document.querySelector('#m-layerswitcher-next').addEventListener('click', this.nextPage_.bind(this));
                      document.querySelector('#m-layerswitcher-previous').addEventListener('click', this.previousPage_.bind(this));
                      this.hasNext_();
                      this.hasPrevious_();
                    }
                  } else {
                    loadFeatures();
                  }
                }, 1000);
              };
              loadFeatures();
            }
          }
        }

        // ? Eliminar capa
        removeLayersInLayerSwitcher(evt, layer, this.map_);
        // ? Colapsar/Expandir grupo de capas
        displayLayers(evt, layer, this.map_);
      }
    }

    evt.stopPropagation();
  }

  /**
   * This function returns the number of pages based on the number of attributes indicated
   *
   * @private
   * @function
   * @param {array<string>} attributes - attributes to page
   * @retrun {number} Returns the number of pages
   */
  pageResults_(attributes) {
    this.pages_.total = Math.ceil(attributes.length / this.numPages_);
    return this.pages_;
  }

  /**
   * This function sets a next page if possible
   *
   * @private
   * @function
   */
  nextPage_() {
    if (this.pages_.total > this.pages_.actual) {
      this.pages_.actual += 1;
      this.pages_.element += this.numPages_;

      this.updateTablePage_();
    }
  }

  /**
   * This function sets a previous page if possible
   *
   * @private
   * @function
   */
  previousPage_() {
    if (this.pages_.actual > 1) {
      this.pages_.actual -= 1;
      this.pages_.element -= this.numPages_;

      this.updateTablePage_();
    }
  }

  /**
   * This function updates the current page on the table
   *
   * @private
   * @function
   */
  updateTablePage_() {
    const tableBody = document.querySelector('#m-layerswitcher-table tbody');
    tableBody.innerHTML = '';

    this.latestVars_.attributes = (IDEE.utils.isNullOrEmpty(this.latestVars_.allAttributes))
      ? false
      // eslint-disable-next-line max-len
      : this.latestVars_.allAttributes.slice(this.pages_.element, this.pages_.element + this.numPages_);

    if (this.latestVars_.attributes) {
      this.latestVars_.attributes.forEach((att) => {
        const tableRow = document.createElement('tr');
        att.properties.forEach((proper) => {
          const tableElement = document.createElement('td');
          tableElement.textContent = proper;
          tableRow.appendChild(tableElement);
        });
        tableBody.appendChild(tableRow);
      });
    }

    document.querySelector('#m-layerswitcher-pageinfo').innerText = `Página ${this.pages_.actual} de ${this.pages_.total}`;

    this.hasNext_();
    this.hasPrevious_();
  }

  /**
   * This function adds / deletes classes if you have next results
   *
   * @private
   * @function
   */
  hasNext_(html) {
    let element;
    if (!IDEE.utils.isNullOrEmpty(html)) element = html;
    if (IDEE.utils.isNullOrEmpty(element)) element = document;
    if (this.pages_.actual < this.pages_.total) {
      element.querySelector('#m-layerswitcher-next').classList.remove('m-layerswitcher-hidden');
    } else {
      element.querySelector('#m-layerswitcher-next').classList.add('m-layerswitcher-hidden');
    }
  }

  /**
   * This function adds / deletes classes if you have previous results
   *
   * @private
   * @function
   */
  hasPrevious_(html) {
    let element;
    if (!IDEE.utils.isNullOrEmpty(html)) element = html;
    if (IDEE.utils.isNullOrEmpty(element)) element = document;
    if (this.pages_.actual <= this.pages_.total && this.pages_.actual !== 1) {
      element.querySelector('#m-layerswitcher-previous').classList.remove('m-layerswitcher-hidden');
    } else {
      element.querySelector('#m-layerswitcher-previous').classList.add('m-layerswitcher-hidden');
    }
  }

  // Esta función gestiona el control de la opacidad de las capas
  inputLayer(evtParameter) {
    if (evtParameter.target.type === 'radio') {
      return;
    }

    clearTimeout(this.inputLayerTimeID);
    this.getImpl().removeRenderComplete();

    const evt = (evtParameter || window.event);
    if (!IDEE.utils.isNullOrEmpty(evt.target)) {
      const layer = this.findLayer(evt);
      if (layer.length > 0) {
        evt.stopPropagation();
        layer[0].setOpacity(evt.target.value);
      }
    }

    this.inputLayerTimeID = setTimeout(() => {
      this.syncRenderEvent_();
    }, 500);
  }

  //  Función para buscar la capa por nombre, url y tipo
  findLayer(evt) {
    const idLayers = evt.target.getAttribute('data-layer-id');

    let result = [];
    if (!IDEE.utils.isNullOrEmpty(idLayers)) {
      const allLayers = getAllLayersGroup(this.map_)
        .concat(getAllLayersSection(this.map_))
        .concat(this.overlayLayers);
      result = allLayers.filter((l) => {
        const layerId = l.idLayer || l.idSection;
        return layerId === idLayers;
      });
    }

    return result;
  }

  // Muestra la información de la capa
  renderInfo(v, type) {
    let info;
    const vars = v;
    vars.translations.previous = getValue('previous');
    vars.translations.next = getValue('next');
    if (type === 'OGCAPIFeatures') {
      info = IDEE.template.compileSync(infoTemplateOGC, {
        jsonp: false,
        parseToHtml: false,
        vars,
      });
      focusModal('.m-layerswitcher-info-cap p');
    } else if (type === 'Others') {
      info = IDEE.template.compileSync(infoTemplateOthers, {
        jsonp: false,
        parseToHtml: false,
        vars,
      });
      focusModal('.m-layerswitcher-info-cap p');
    } else {
      info = IDEE.template.compileSync(infoTemplate, {
        jsonp: false,
        parseToHtml: false,
        vars,
      });
      focusModal('.m-layerswitcher-info-cap p');
    }

    IDEE.dialog.info(info, getValue('layer_info'), this.order);
    setTimeout(() => {
      const button = IDEE.dialog.getCloseButton(INFO_DIALOG);
      button.innerHTML = getValue('close');
    }, 10);
  }

  // Obtiene la información de la capa del GetCapabilities
  addCapabilitiesInformation(layer) {
    if (layer.type === 'WMS') {
      return IDEE.utils.getWMSGetCapabilitiesUrl(layer.url, layer.version);
    }

    if (layer.type === 'WMTS') {
      return IDEE.utils.getWMTSGetCapabilitiesUrl(layer.url);
    }
    return false;
  }

  // Obtiene información del provider
  informationProvider(layer) {
    if (IDEE.utils.isNullOrEmpty(layer.capabilitiesMetadata?.attribution)) {
      return false;
    }
    let provider = '';

    if (layer.type === 'WMS') {
      provider = `${layer.capabilitiesMetadata.attribution.Title}`;
      if (layer.capabilitiesMetadata.attribution.OnlineResource !== undefined) {
        provider += `<p><a class="m-layerswitcher-provider-link" href="${layer.capabilitiesMetadata.attribution.OnlineResource}" target="_blank">${layer.capabilitiesMetadata.attribution.OnlineResource}</a></p>`;
      }
    }
    if (layer.type === 'WMTS') {
      provider = `${layer.capabilitiesMetadata.attribution.ProviderName}`
        + `<p><a class="m-layerswitcher-provider-link" href="${layer.capabilitiesMetadata.attribution.ProviderSite}" target="_blank">${layer.capabilitiesMetadata.attribution.ProviderSite}</a></p>`;
      const sc = layer.capabilitiesMetadata.attribution.ServiceContact;
      if (!IDEE.utils.isNullOrEmpty(sc) && !IDEE.utils.isNullOrEmpty(sc.ContactInfo)) {
        const mail = sc.ContactInfo.Address.ElectronicMailAddress;
        provider += `<p><a class="m-layerswitcher-provider-link" href="mailto:${mail}">${mail}</a></p>`;
      }
    }

    return provider;
  }

  // Centro de descarga
  infoDownloadCenter(url, vars) {
    // IDEE.proxy(this.useProxy);
    IDEE.remote.get(url).then((response) => {
      const metadataText = response.text;
      const unfiltered = metadataText.split('<gmd:MD_DigitalTransferOptions>')[1].split('<gmd:URL>').filter((elem) => {
        return elem.indexOf('centrodedescargas') > -1 && elem.indexOf('atom') === -1;
      });

      if (unfiltered.length > 0) {
        const downloadCenter = unfiltered[0].split('</gmd:URL>')[0].trim();
        vars.downloadCenter = downloadCenter;
      }

      this.renderInfo(vars);
    }).catch((err) => {
      this.renderInfo(vars);
    });
    // IDEE.proxy(this.statusProxy);
  }

  // Esta función muestra/oculta todas las capas
  showHideAllLayers() {
    this.statusShowHideAllLayers = !this.statusShowHideAllLayers;
    const allLayers = getAllLayersGroup(this.map_)
      .concat(getAllLayersSection(this.map_))
      .concat(this.overlayLayers);
    allLayers.forEach((layer) => {
      layer.setVisible(this.statusShowHideAllLayers);
    });
  }

  // Muestra cargando
  showLoading() {
    // Crear un nuevo elemento
    const newElement = document.createElement('p');
    newElement.id = 'm-layerswitcher-loading';
    newElement.setAttribute('role', 'status');
    newElement.setAttribute('aria-label', getValue('loading'));
    newElement.innerHTML = '<span class="g-cartografia-btn-layerswitcher-spinner"></span>';

    // Obtener el elemento padre
    const parentElement = document.querySelector(SPINER_FATHER);

    // Agregar el nuevo elemento al padre
    parentElement.appendChild(newElement);

    document.querySelector(SEARCH_BTN).style.display = 'none';

    if (document.querySelector(CODSI_BTN)) {
      document.querySelector(CODSI_BTN).style.display = 'none';
    }

    if (document.querySelector(LAYER_GROUP)) {
      document.querySelector(LAYER_GROUP).style.display = 'none';
    }

    if (document.getElementById('m-layerswitcher-addservices-file-input')) {
      document.getElementById('labelFileInput').style.display = 'none';
    }

    if (document.querySelector(LIST_BTN)) {
      document.querySelector(LIST_BTN).style.display = 'none';
    }

    this.loadingActive = true;
  }

  // Elimina cargando
  removeLoading() {
    if (document.querySelector('#m-layerswitcher-loading') && document.querySelector(SEARCH_BTN)) {
      document.querySelector('#m-layerswitcher-loading').remove();
      document.querySelector(SEARCH_BTN).style.display = 'inline';

      if (document.querySelector(CODSI_BTN)) {
        document.querySelector(CODSI_BTN).style.display = 'inline';
      }

      if (document.querySelector(LAYER_GROUP)) {
        document.querySelector(LAYER_GROUP).style.display = ' inline-block';
      }

      if (document.getElementById('m-layerswitcher-addservices-file-input')) {
        document.getElementById('labelFileInput').style.display = 'inline';
      }

      if (document.querySelector(LIST_BTN)) {
        document.querySelector(LIST_BTN).style.display = 'inline';
      }

      this.loadingActive = false;
    }
  }

  // Esta función lee las capas de un servicio
  readCapabilities(evt) {
    evt.preventDefault();
    // Elements
    const addSuggestions = document.querySelector(ADDSERVICES_SUGGESTIONS);
    const searchInput = document.querySelector(SEARCH_INPUT);
    if (searchInput.disabled) return;

    let HTTPeval = false;
    let HTTPSeval = false;
    addSuggestions.style.display = 'none';
    const url = searchInput.value.trim().split('?')[0];
    this.removeContains(evt);
    this.capabilities = undefined;
    this.serviceCapabilities = undefined;
    if (!IDEE.utils.isNullOrEmpty(url)) {
      if (IDEE.utils.isUrl(url)) {
        if (this.http && !this.https) {
          const expReg = /^(http:)/;
          HTTPeval = expReg.test(url);
        } else if (this.https && !this.http) {
          const expReg = /^(https:)/;
          HTTPSeval = expReg.test(url);
        } else if (this.http && this.https) {
          HTTPeval = true;
          HTTPSeval = true;
        }

        if (HTTPeval === true || HTTPSeval === true) {
          const fileUrl = searchInput.value.trim();
          if (new URL(fileUrl).pathname.toLowerCase().endsWith('.gpkg')) {
            return this.openFileFromUrl(fileUrl, 'gpkg');
          }
          this.showLoading();
          const dataIDEEKind = this.getDataIDEEUrlKind_(url);
          if (isCollectionsPath(url) || dataIDEEKind === DATAIDEE_URL_OGC) {
            this.openOGCAPIService_(url).then((isOGC) => {
              if (!isOGC) {
                IDEE.dialog.error(getValue('exception.ogcfeatures'), undefined, this.order);
                this.removeLoading();
              }
            }).catch(() => {
              // Sin respuesta del servicio (red o CORS)
              IDEE.dialog.error(getValue('exception.unreachable'), undefined, this.order);
              this.removeLoading();
            });
            return undefined;
          }
          if (dataIDEEKind === DATAIDEE_URL_BASE) {
            this.openDataIDEEService_(url, { checkConformance: false }).then((isDataIDEE) => {
              if (!isDataIDEE) {
                IDEE.dialog.error(getValue('exception.ogcfeatures'), undefined, this.order);
                this.removeLoading();
              }
            });
            return undefined;
          }
          // Teselas 3D y terreno de Cesium (solo en 3D)
          if (/\/tileset\.json$/i.test(url)) {
            this.printLayerModal(searchInput.value.trim(), 'tiles3d');
            return undefined;
          }
          if (/\/layer\.json$/i.test(url)) {
            this.printLayerModal(url.replace(/layer\.json$/i, ''), 'terrain');
            return undefined;
          }
          // MVT
          const pbf = url.indexOf('.pbf') >= 0;
          const json = url.indexOf('.json') >= 0;
          if (pbf || json) {
            let metadata = url;
            let orderxyz = '{z}/{x}/{y}.pbf';
            if (pbf) {
              if (url.indexOf('{z}/{x}/{y}') === -1) {
                orderxyz = '{z}/{y}/{x}.pbf';
              }
              metadata = url.replace(orderxyz, 'metadata.json');
            }

            if (url.indexOf('{z}/{x}/{-y}') >= 0) {
              this.printLayerModal(url, 'tms');
            } else if (url.indexOf('{z}/{x}/{y}') >= 0 && url.indexOf('.pbf') === -1) {
              this.printLayerModal(url, 'xyz');
            } else {
              // IDEE.proxy(this.useProxy);
              IDEE.remote.get(metadata).then((meta) => {
                if (json && meta.text.indexOf('sources') !== -1 && meta.text.indexOf('version') !== -1 && meta.text.indexOf('layers') !== -1) {
                  this.printLayerModal(url, 'maplibre');
                } else if (json && meta.text.replaceAll('\r\n', '').replaceAll(' ', '').indexOf('"type":"FeatureCollection"') >= 0) {
                  this.printLayerModal(url, 'geojson');
                } else {
                  let parse = JSON.parse(meta.text);
                  let url2;
                  if (!IDEE.utils.isNullOrEmpty(parse)) {
                    if (!IDEE.utils.isNullOrEmpty(parse.json)) {
                      parse = JSON.parse(parse.json);
                    }
                    url2 = metadata.substring(0, metadata.lastIndexOf('/') + 1).concat(orderxyz);
                  } else {
                    parse = {};
                  }
                  let layers = parse.vector_layers || [];
                  let urlLayer = parse.tileurl || parse.tiles || url2 || url;
                  if (IDEE.utils.isString(urlLayer)) {
                    urlLayer = [urlLayer];
                  }
                  layers = layers.map((layer) => {
                    return { name: layer.id };
                  });

                  if (urlLayer[0].indexOf('{z}/{x}/{-y}') >= 0) {
                    this.printLayerModal(urlLayer[0], 'tms');
                  } else if (urlLayer[0].indexOf('{z}/{x}/{y}') >= 0 && urlLayer[0].indexOf('.pbf') === -1) {
                    this.printLayerModal(urlLayer[0], 'xyz');
                  } else {
                    this.printLayerModal(urlLayer[0], 'mvt', layers);
                  }
                }
              });
              // IDEE.proxy(this.statusProxy);
            }
            // KMZ
          } else if (/\.kmz(?:[?#]|$)/i.test(url)) {
            const kmzURL = searchInput.value.trim();
            IDEE.util.KMZ.load(kmzURL).then((text) => {
              const xml = new DOMParser().parseFromString(text, 'application/xml');
              const names = Array.from(xml.getElementsByTagName('Folder')).map((folder, index) => ({
                name: folder.querySelector(':scope > name')?.textContent.trim() || `Layer__${index}`,
              }));
              this.printLayerModal(kmzURL, 'kmz', names);
            }).catch(() => {
              IDEE.dialog.error(getValue('exception.capabilities'), undefined, this.order);
              this.removeLoading();
            });
            // GeoTIFF
          } else if (url.indexOf('.tif') >= 0) {
            this.printLayerModal(url, 'geotiff');
            // TMS
          } else if (url.indexOf('{z}/{x}/{-y}') >= 0) {
            this.printLayerModal(url, 'tms');
            // OSM
          } else if (url.indexOf('{z}/{x}/{y}') >= 0 && url.indexOf('openstreetmap') >= 0) {
            this.printLayerModal(url, 'osm');
            // XYZ
          } else if (url.indexOf('{z}/{x}/{y}') >= 0) {
            this.printLayerModal(url, 'xyz');
          } else {
            const urlLower = url.toLowerCase();
            const fullUrlLower = searchInput.value.trim().toLowerCase();
            const isWFSPath = urlLower.endsWith('/wfs') || urlLower.endsWith('/wfsserver') || fullUrlLower.includes('service=wfs');
            const isWMSPath = urlLower.endsWith('/wms') || urlLower.endsWith('/wmsserver') || fullUrlLower.includes('service=wms');

            const promise = (isWFSPath || isWMSPath) ? Promise.resolve({ text: '' }) : new Promise((success, reject) => {
              const id = setTimeout(() => reject(), 15000);
              // IDEE.proxy(this.useProxy);
              IDEE.remote.get(IDEE.utils.getWMTSGetCapabilitiesUrl(url)).then((response) => {
                clearTimeout(id);
                success(response);
              });
              // IDEE.proxy(this.statusProxy);
            });

            promise.then((response) => {
              if (response.text && !IDEE.utils.isNullOrEmpty(response.text) && response.text.indexOf('<TileMatrixSetLink>') >= 0 && response.text.indexOf('Operation name="GetTile"') >= 0) {
                // El lector deja las capacidades en "capabilities" en todas las implementaciones
                const getCapabilitiesParser = new IDEE.impl.format.WMTSCapabilities();
                getCapabilitiesParser.read(response.xml);
                const { capabilities } = getCapabilitiesParser;
                this.serviceCapabilities = capabilities || {};
                const layers = IDEE.impl.util.wmtscapabilities.getLayers(
                  capabilities,
                  url,
                  this.getImpl().getCapabilitiesProjectionCode(this.map_),
                );
                this.capabilities = this.filterResults(layers);
                this.showResults();
              } else {
                const promise2 = (isWFSPath) ? Promise.resolve({ text: '' }) : new Promise((success, reject) => {
                  const id = setTimeout(() => reject(), 15000);
                  IDEE.remote.get(IDEE.utils.getWMSGetCapabilitiesUrl(url, '1.3.0')).then((response2) => {
                    clearTimeout(id);
                    success(response2);
                  });
                });
                const promisewfs = (isWMSPath) ? Promise.resolve({ text: '' }) : new Promise((success, reject) => {
                  const id = setTimeout(() => reject(), 15000);
                  let urlAux = url;
                  urlAux = IDEE.utils.addParameters(url, 'request=GetCapabilities');
                  urlAux = IDEE.utils.addParameters(urlAux, 'service=WFS');
                  urlAux = IDEE.utils.addParameters(urlAux, { versión: '1.3.0' });
                  IDEE.remote.get(urlAux).then((responsewfs) => {
                    clearTimeout(id);
                    success(responsewfs);
                  });
                });
                Promise.all([promise2, promisewfs]).then((response2) => {
                  let wms = false;
                  let wfs = false;

                  if (!IDEE.utils.isNullOrEmpty(response2[0].text) && response2[0].text.indexOf('<TileMatrixSetLink>') === -1 && response2[0].text.indexOf('<GetMap>') >= 0) {
                    wms = true;
                  }

                  if (!IDEE.utils.isNullOrEmpty(response2[1].text) && response2[1].text.indexOf('<TileMatrixSetLink>') === -1 && response2[1].text.indexOf('Operation name="GetFeature"') >= 0) {
                    wfs = true;
                  }

                  if (wms || wfs) {
                    try {
                      // WMS
                      if (wms) {
                        const getCapabilitiesParser = new IDEE.impl.format.WMSCapabilities();
                        const getCapabilities = getCapabilitiesParser.read(response2[0].xml || new DOMParser().parseFromString(response2[0].text, 'text/xml'));
                        this.serviceCapabilities = getCapabilities.Service || {};
                        const getCapabilitiesUtils = new IDEE.impl.GetCapabilities(
                          getCapabilities,
                          url,
                          this.getImpl().getCapabilitiesProjectionCode(this.map_),
                        );
                        this.capabilities = this.filterResults(getCapabilitiesUtils.getLayers());
                      }
                      // WFS
                      let wfsDatas;
                      if (wfs) {
                        wfsDatas = this.readWFSCapabilities(response2[1]);
                      }
                      this.showResults(wfsDatas);
                    } catch (error) {
                      IDEE.dialog.error(getValue('exception.capabilities'), undefined, this.order);
                      this.removeLoading();
                    }
                  } else {
                    const ogcProbe = isDataFileUrl(url)
                      ? Promise.resolve(false)
                      : this.openOGCAPIService_(url).catch(() => false);
                    ogcProbe.then((isOGC) => {
                      if (!isOGC) {
                        // IDEE.proxy(this.useProxy);
                        const extension = url.includes('.') ? url.substring(url.lastIndexOf('.') + 1, url.length) : '';
                        if (['zip', 'gpx', 'gml'].includes(extension)) {
                          this.openFileFromUrl(url, extension);
                        } else {
                          IDEE.remote.get(url).then((response3) => {
                            // GEOJSON
                            if (IDEE.utils.isNullOrEmpty(response3.text)) {
                              IDEE.remote.get(searchInput.value.trim()).then((response4) => {
                                if (!IDEE.utils.isNullOrEmpty(response4.text) && response4.text.replaceAll('\r\n', '').replaceAll(' ', '').indexOf('"type":"FeatureCollection"') >= 0) {
                                  this.printLayerModal(searchInput.value.trim(), 'geojson');
                                } else {
                                  const errorKey = response4.code === 0
                                    ? 'exception.unreachable' : 'exception.capabilities';
                                  IDEE.dialog.error(getValue(errorKey), undefined, this.order);
                                  this.removeLoading();
                                }
                              });
                            } else if (response3.text.replaceAll('\r\n', '').replaceAll(' ', '').indexOf('"type":"FeatureCollection"') >= 0) {
                              this.printLayerModal(url, 'geojson');
                            } else if (response3.text.indexOf('<kml ') >= 0) {
                              const parser = new DOMParser();
                              const xmlDoc = parser.parseFromString(response3.text, 'text/xml');
                              const folders = xmlDoc.getElementsByTagName('Folder');
                              let cont = -1;
                              const names = Array.from(folders).map((folder) => {
                                cont += 1;
                                const name = folder.querySelector(':scope > name') ? folder.querySelector(':scope > name').textContent.trim() : `Layer__${cont}`;
                                return { name };
                              });
                              this.printLayerModal(url, 'kml', names);
                            } else {
                              IDEE.dialog.error(getValue('exception.capabilities'), undefined, this.order);
                              this.removeLoading();
                            }
                          }).catch(() => {
                            IDEE.dialog.error(getValue('exception.unreachable'), undefined, this.order);
                            this.removeLoading();
                          });
                        }
                        // IDEE.proxy(this.statusProxy);
                      }
                    });
                    // IDEE.proxy(this.statusProxy);
                  }
                }).catch((eerror) => {
                  IDEE.dialog.error(getValue('exception.capabilities'), undefined, this.order);
                  this.removeLoading();
                });
              }
            }).catch((err) => {
              IDEE.dialog.error(getValue('exception.capabilities'), undefined, this.order);
              this.removeLoading();
            });
          }
        } else {
          let errorMsg;
          if (this.http) {
            errorMsg = getValue('exception.only_http');
          } else if (this.https) {
            errorMsg = getValue('exception.only_https');
          } else if (!this.http && !this.https) {
            errorMsg = getValue('exception.no_http_https');
          }
          IDEE.dialog.error(errorMsg, undefined, this.order);
        }
      } else {
        IDEE.dialog.error(getValue('exception.valid_url'), undefined, this.order);
      }
    } else {
      IDEE.dialog.error(getValue('exception.empty'), undefined, this.order);
    }
  }

  // Permite añadir servicios
  openAddServices() {
    let precharged = this.precharged;

    if (
      precharged
      && precharged.groups
      && !(
        Array.isArray(precharged.groups)
        && precharged.groups.every((group) => group && Array.isArray(group.services))
      )
    ) {
      precharged = this.normalizePrecharged(precharged);
      this.precharged = precharged;
    }

    const hasPrecharged = (precharged.groups !== undefined && precharged.groups.length > 0)
      || (precharged.services !== undefined && precharged.services.length > 0);
    const codsiActive = this.codsiActive;
    const accept = ['.kmz', '.kml', '.zip', '.gpx', '.geojson', '.gml', '.json', '.gpkg', '.tif', '.tiff', '.dxf', '.dgn'];
    const addServices = IDEE.template.compileSync(addServicesTemplate, {
      jsonp: true,
      parseToHtml: false,
      vars: {
        precharged,
        hasPrecharged,
        codsiActive,
        accept,
        translations: {
          url_service: getValue('url_service'),
          query: getValue('query'),
          group: getValue('group'),
          loaded_services: getValue('loaded_services'),
          clean: getValue('clean'),
          availables: getValue('availables'),
          codsi_services: getValue('codsi_services'),
          filter_results: getValue('filter_results'),
          clean_filter: getValue('clean_filter'),
          filter_text: getValue('filter_text'),
          upload_file: getValue('upload_file'),
        },
      },
    });
    IDEE.dialog.info(addServices, getValue('load_ext_services'), this.order);

    // Se modifica texto bt cerrar modal
    this.changeClodeButtonModal();

    // Eventos lista sugerencias
    this.addEventSuggestions();

    // Eventos Servicios CODSI
    this.addEventCODSI();

    // Eventos Buscador
    this.addEventSearch();

    // Eventos carga de ficheros
    this.addEventFileUpload();

    // Evento para añadir capas de grupo
    this.addGroupLayersEvent();

    focusModal('#m-layerswitcher-addservices-search-input');
  }

  normalizePrecharged(obj) {
    const finalGroups = [];

    if (Array.isArray(obj.groups) && obj.groups.every((group) => group && group.name
      && group.services && typeof group.services === 'object')) {
      obj.groups.forEach((group) => {
        const services = Array.isArray(group.services) ? group.services : [group.services];
        finalGroups.push({ ...group, services });
      });
      return {
        services: obj.services || [],
        groups: finalGroups,
      };
    }

    const rawGroups = (Array.isArray(obj.groups) && obj.groups.length > 0)
      ? obj.groups[0] : obj.groups;
    Object.keys(rawGroups).forEach((categoryName) => {
      const categoryContent = rawGroups[categoryName];
      const servicesList = [];

      const processNode = (node) => {
        Object.keys(node).forEach((key) => {
          const item = node[key];
          if (item && typeof item === 'object' && item.url) {
            servicesList.push({
              name: key,
              type: item.type,
              url: item.url,
              white_list: item.white_list,
              styles: item.styles,
              layers: item.layers,
            });
          } else if (item && typeof item === 'object') {
            processNode(item);
          }
        });
      };

      processNode(categoryContent);
      if (servicesList.length > 0) {
        finalGroups.push({ name: categoryName, services: servicesList });
      }
    });

    return {
      services: obj.services || [],
      groups: finalGroups,
    };
  }

  changeClodeButtonModal() {
    // Elements
    const button = IDEE.dialog.getCloseButton(INFO_DIALOG);
    button.innerHTML = getValue('close');
  }

  addGroupLayersEvent() {
    const button = document.querySelector(LAYER_GROUP);
    const suggestions = document.querySelector(ADDSERVICES_SUGGESTIONS);
    const codsi = document.querySelector(CODSI);
    const results = document.querySelector(ADDSERVICES_RESULTS);
    const navBarModal = document.querySelector('.m-layerswitcher-input-container');

    button.addEventListener('click', (evt) => {
      this.hideOGCModeSelector_();
      if (document.querySelector(OGC_CONTAINER) !== null) {
        document.querySelector(OGC_CONTAINER).style.display = 'none';
      }
      this.printLayerModal('', 'layerGroup');
      suggestions.style.display = 'none';
      codsi.style.display = 'none';
      results.style.display = 'none';
      navBarModal.style.display = 'none';
    });
  }

  addEventSearch() {
    // Elements
    const searchBtn = document.querySelector(SEARCH_BTN);
    // const fileUrlBtn = document.querySelector('#m-layerswitcher-addservices-fileurl-btn');
    const searchInput = document.querySelector(SEARCH_INPUT);

    searchBtn.addEventListener('click', (e) => {
      this.filterName = undefined;
      this.readCapabilities(e);
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.keyCode === 13) {
        this.filterName = undefined;
        this.readCapabilities(e);
      }
    });
  }

  addEventFileUpload() {
    const inputFile = document.querySelector('#m-layerswitcher-addservices-file-input');
    inputFile.addEventListener('change', () => this.changeFile(inputFile));
  }

  changeFile(inputFile) {
    /** @type {File} */
    const file = inputFile.files[0];
    if (!file || inputFile.disabled) return;
    if (/\.gpkg$/i.test(file.name)) {
      const maxSize = IDEE.loadFiles.getMaxFileSize?.() ?? Number.POSITIVE_INFINITY;
      if (file.size <= maxSize) {
        return this.loadGeoPackage_({ source: file, name: file.name.slice(0, -5) });
      }
      inputFile.value = '';
      IDEE.dialog.info(IDEE.loadFiles.getFileSizeMessage(), undefined, this.order);
      return undefined;
    }
    const added = IDEE.loadFiles.addFileToMap(this.map_, file);
    inputFile.value = '';
    if (added !== false) {
      const buttonClose = IDEE.dialog.getCloseButton(INFO_DIALOG);
      buttonClose?.click();
    }
  }

  openFileFromUrl(url, extension) {
    if (IDEE.utils.isUrl(url)) {
      if (extension.toLowerCase() === 'gpkg') {
        const parsed = new URL(url);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          IDEE.dialog.error(getValue('exception.url_not_valid'));
          return;
        }
        const name = parsed.pathname.substring(parsed.pathname.lastIndexOf('/') + 1).slice(0, -5);
        return this.loadGeoPackage_({ url, name });
      }
      const fileName = url.substring(url.lastIndexOf('/') + 1, url.lastIndexOf('.'));
      if (extension === 'kmz') {
        this.map_.addLayers(new IDEE.layer.KMZ({ name: fileName, url, extract: true }));
      } else if (['tif', 'tiff'].includes(extension)) {
        IDEE.loadFiles.loadGeotiffLayer(
          this.map_,
          url,
          fileName,
        );
      } else if (['zip', 'kml', 'gpx', 'geojson', 'gml', 'json', 'dxf', 'dgn'].includes(extension)) {
        if (extension === 'zip') {
          this.downloadShp(url, fileName);
        } else {
          IDEE.remote.get(url).then((response) => {
            const source = response.text;
            IDEE.loadFiles.loadFeaturesFromSource(this.map_, source, fileName, extension);
            const buttonClose = IDEE.dialog.getCloseButton(INFO_DIALOG);
            buttonClose.click();
          });
        }
      } else {
        IDEE.dialog.error(getValue('exception.url_not_valid'));
      }
    }
  }

  /**
   * Carga el paquete completo con el constructor común, sin convertirlo en texto.
   * Mantiene el diálogo abierto durante la inicialización y permite reintentar los errores.
   * @param {Object} parameters Origen y nombre del GeoPackage.
   * @private
   */
  async loadGeoPackage_(parameters) {
    if (this.loadingActive) return;
    const searchInput = document.querySelector(SEARCH_INPUT);
    const fileInput = document.querySelector('#m-layerswitcher-addservices-file-input');
    const closeButton = IDEE.dialog.getCloseButton(INFO_DIALOG);
    this.showLoading();
    searchInput.disabled = true;
    fileInput.disabled = true;
    try {
      const gpkg = new IDEE.layer.GeoPackage(parameters);
      await gpkg.whenReady();
      gpkg.once(IDEE.evt.LOAD_LAYERS, () => this.render());
      this.map_.addGeoPackage(gpkg);
      this.removeLoading();
      if (closeButton.isConnected) closeButton.click();
    } catch (error) {
      IDEE.dialog.error(IDEE.utils.escapeXSS(String(error)), undefined, this.order);
    } finally {
      this.removeLoading();
      this.loadingActive = false;
      searchInput.disabled = false;
      fileInput.disabled = false;
      if (parameters.source) fileInput.value = '';
    }
  }

  downloadShp(url, fileName) {
    window.fetch(url)
      .then((response) => {
        if (!response.ok) {
          IDEE.dialog.error(getValue('exception.url_not_valid'));
          return null;
        }
        return response.blob();
      }).then((blob) => {
        if (blob) {
          blob.arrayBuffer().then((buffer) => {
            IDEE.loadFiles.loadFeaturesFromSource(this.map_, buffer, fileName, 'zip');
            const buttonClose = IDEE.dialog.getCloseButton(INFO_DIALOG);
            buttonClose.click();
          });
        } else {
          IDEE.dialog.error(getValue('exception.url_not_valid'));
        }
      })
      .catch((error) => {
        IDEE.dialog.error(getValue('exception.url_not_valid'));
      });
  }

  addEventSuggestions() {
    // Elements
    const listSuggestBtn = document.querySelector(LIST_BTN);

    if (listSuggestBtn !== null) {
      listSuggestBtn.addEventListener('click', (e) => this.showSuggestions(e));
      listSuggestBtn.addEventListener('keydown', (e) => (e.keyCode === 13) && this.showSuggestions(e));
    }

    // evento para desplegar capas predefinidas
    document.querySelectorAll('.m-layerswitcher-suggestion-caret').forEach((elem) => {
      elem.addEventListener('click', () => {
        elem.parentElement.querySelector('.m-layerswitcher-suggestion-group').classList.toggle('active');
        elem.classList.toggle('g-cartografia-btn-layerswitcher-caret-close');
      });
    });

    // evento para mostrar listado de capas predefinidas
    document.querySelectorAll('#m-layerswitcher-addservices-suggestions .m-layerswitcher-suggestion').forEach((elem) => {
      elem.addEventListener('click', (e) => this.loadSuggestion(e));
    });
  }

  showSuggestions() {
    // Elements
    const codsi = document.querySelector(CODSI);
    const ogcContainer = document.querySelector(OGC_CONTAINER);
    const addServicesResults = document.querySelector(ADDSERVICES_RESULTS);
    const addServicesSuggestions = document.querySelector(ADDSERVICES_SUGGESTIONS);
    document.querySelector(LAYERS_CONTAINER).innerHTML = '';
    this.hideOGCModeSelector_();
    IDEE.dialog.removeActions(INFO_DIALOG);

    if (codsi !== null) {
      codsi.style.display = 'none';
    }
    if (ogcContainer !== null) {
      ogcContainer.style.display = 'none';
    }

    addServicesResults.innerHTML = '';
    addServicesSuggestions.style.display = 'block';
  }

  // Lee el capabilities de un WFS
  readWFSCapabilities(response) {
    const services = [];
    const formatDefault = [];

    const text = this.normalizeWFSNamespace_(response.text);

    const operation = text.split('<ows:Operation name="GetFeature">')[1].split('</ows:Operation>')[0];
    const outputFormat = operation.split('<ows:Parameter name="outputFormat">')[1].split('</ows:Parameter>')[0];
    let allowedValues = '';
    if (outputFormat.indexOf('<ows:AllowedValues>') > -1) {
      allowedValues = outputFormat.split('<ows:AllowedValues>')[1].split('</ows:AllowedValues>')[0];
    } else {
      allowedValues = outputFormat;
    }

    if (allowedValues.indexOf('<ows:Value>') > -1) {
      const values = allowedValues.split('<ows:Value>');
      values.forEach((value) => {
        if (value.indexOf('</ows:Value>') > -1) {
          formatDefault.push(value.split('</ows:Value>')[0].trim());
        }
      });
    }

    const jsonFormat = formatDefault.find((f) => /json/i.test(f) && !/^esri/i.test(f));
    const defaultFormatGetFeature = jsonFormat || formatDefault[0];

    const prenode = text.split('<FeatureTypeList>')[1].split('</FeatureTypeList>')[0];
    if (prenode.indexOf('<FeatureType>') > -1) {
      const nodes = prenode.split('<FeatureType>');
      nodes.forEach((node) => {
        if (node.indexOf('</Name>') > -1) {
          // Extraer los formatos disponibles para cada FeatureType
          let formats = [];
          if (node.indexOf('<OutputFormats>') > -1) {
            const formatNode = node.split('<OutputFormats>')[1].split('</OutputFormats>')[0];
            formats = formatNode.split('<Format>').slice(1).map((format) => format.split('</Format>')[0].trim());
          }

          const finalFormats = formats.length === 0 ? [defaultFormatGetFeature] : formats;
          services.push({
            name: node.split('</Name>')[0].split('>')[1].trim(),
            title: node.split('</Title>')[0].split('<Title>')[1].trim(),
            formats: finalFormats,
            format: finalFormats[0],
          });
        }
      });
    } else if (prenode.indexOf('<FeatureType') > -1) {
      const nodes = prenode.split('<FeatureType');
      nodes.forEach((node) => {
        if (node.indexOf('</Name>') > -1) {
          // Extraer los formatos disponibles para cada FeatureType
          let formats = [];
          if (node.indexOf('<OutputFormats>') > -1) {
            const formatNode = node.split('<OutputFormats>')[1].split('</OutputFormats>')[0];
            formats = formatNode.split('<Format>').slice(1).map((format) => format.split('</Format>')[0].trim());
          }

          const finalFormats = formats.length === 0 ? [defaultFormatGetFeature] : formats;
          services.push({
            name: node.split('</Name>')[0].split('>')[1].trim(),
            title: node.split('</Title>')[0].split('<Title>')[1].trim(),
            formats: finalFormats,
            format: finalFormats[0],
          });
        }
      });
    }

    const capabilities = {};
    let hasCapabilities = false;
    try {
      capabilities.title = text.split('<ows:Title>')[1].split('</ows:Title>')[0];
      hasCapabilities = true;
    } catch (err) {
      hasCapabilities = hasCapabilities || false;
    }

    try {
      capabilities.abstract = text.split('<ows:Abstract>')[1].split('</ows:Abstract>')[0];
      hasCapabilities = true;
    } catch (err) {
      hasCapabilities = hasCapabilities || false;
    }

    try {
      capabilities.accessConstraints = text.split('<ows:AccessConstraints>')[1].split('</ows:AccessConstraints>')[0];
      hasCapabilities = true;
    } catch (err) {
      hasCapabilities = hasCapabilities || false;
    }
    return { services, capabilities, hasCapabilities };
  }

  // Elimina contenido
  removeContains(evt) {
    evt.preventDefault();

    // Elements
    const codsi = document.querySelector(CODSI);
    const ogcContainer = document.querySelector(OGC_CONTAINER);

    if (ogcContainer !== null) {
      ogcContainer.style.display = 'none';
    }

    this.hideOGCModeSelector_();
    IDEE.dialog.removeActions(INFO_DIALOG);

    if (document.querySelector(LAYERS_CONTAINER) !== null) {
      document.querySelector(LAYERS_CONTAINER).style.display = 'none';
    }

    if (codsi !== null) {
      codsi.style.display = 'none';
    }

    document.querySelector(ADDSERVICES_RESULTS).innerHTML = '';
  }

  // Filtra los resultados
  filterResults(allLayers) {
    const layers = [];
    const layerNames = [];
    if (this.filterName === undefined) {
      allLayers.forEach((layer) => {
        layers.push(layer);
        layerNames.push(layer.name);
      });
    } else if (this.filterName === 'none') {
      const allServices = this.getPrechargedServices();
      allLayers.forEach((layer) => {
        let insideService = false;
        allServices.forEach((service) => {
          if (service.type === layer.type && this.checkUrls(service.url, layer.url)) {
            if (service.white_list !== undefined && service.white_list.length > 0
              && service.white_list.indexOf(layer.name) > -1
              && layerNames.indexOf(layer.name) === -1) {
              layers.push(layer);
              layerNames.push(layer.name);
            } else if (service.white_list === undefined && layerNames.indexOf(layer.name) === -1) {
              layers.push(layer);
              layerNames.push(layer.name);
            }

            insideService = true;
          }
        });

        if (!insideService) {
          layers.push(layer);
          layerNames.push(layer.name);
        }
      });
    } else if (this.precharged.groups !== undefined && this.precharged.groups.length > 0) {
      this.precharged.groups.forEach((group) => {
        if (group.services !== undefined && group.services.length > 0
          && group.name === this.filterName) {
          allLayers.forEach((layer) => {
            let insideService = false;
            group.services.forEach((service) => {
              if (service.type === layer.type && this.checkUrls(service.url, layer.url)) {
                if (service.white_list !== undefined && service.white_list.length > 0
                  && service.white_list.indexOf(layer.name) > -1
                  && layerNames.indexOf(layer.name) === -1) {
                  layers.push(layer);
                  layerNames.push(layer.name);
                } else if (service.white_list === undefined
                  && layerNames.indexOf(layer.name) === -1) {
                  layers.push(layer);
                  layerNames.push(layer.name);
                }

                insideService = true;
              }
            });

            if (!insideService) {
              layers.push(layer);
              layerNames.push(layer.name);
            }
          });
        }
      });
    }

    return layers;
  }

  getPrechargedServices() {
    const precharged = this.precharged || {};
    const groupsReady = !precharged.groups || (Array.isArray(precharged.groups)
      && precharged.groups.every((group) => group && Array.isArray(group.services)));
    const { services = [], groups = [] } = groupsReady
      ? precharged : this.normalizePrecharged(precharged);
    return [].concat(services, ...groups.map((group) => group.services || []));
  }

  // Muesta el resueltado de las capas encontradas
  showResults(wfsDatas) {
    this.removeLoading();
    const result = [];
    let serviceType = 'WMS';
    if (!IDEE.utils.isUndefined(this.capabilities)) {
      this.capabilities.forEach((capability) => {
        serviceType = capability.type;
        result.push({
          name: capability.name,
          legend: capability.legend,
          abstract: (capability.capabilitiesMetadata?.abstract || '').trim(),
        });
      });
    }

    const container = document.querySelector(ADDSERVICES_RESULTS);
    if (result.length > 0 || !IDEE.utils.isUndefined(wfsDatas)) {
      const serviceCapabilities = {};
      let showgeneral = true;
      if (serviceType === 'WMTS') {
        const si = this.serviceCapabilities.ServiceIdentification;
        const sp = this.serviceCapabilities.ServiceProvider;
        if (si !== undefined && si.Title !== undefined) {
          serviceCapabilities.title = si.Title.trim();
        }

        if (si !== undefined && si.Abstract !== undefined) {
          serviceCapabilities.abstract = si.Abstract.trim();
        }

        if (si !== undefined && si.AccessConstraints !== undefined) {
          serviceCapabilities.accessConstraints = si.AccessConstraints.trim();
        }

        if (sp !== undefined) {
          let contact = `${sp.ProviderName}<p><a class="m-layerswitcher-provider-link" href="${sp.ProviderSite}" target="_blank">${sp.ProviderSite}</a></p>`;
          const ci = sp.ServiceContact.ContactInfo;
          if (!IDEE.utils.isNullOrEmpty(sp.ServiceContact) && !IDEE.utils.isNullOrEmpty(ci)) {
            const mail = ci.Address.ElectronicMailAddress;
            contact += `<p><a class="m-layerswitcher-provider-link" href="mailto:${mail}">${mail}</a></p>`;
          }

          serviceCapabilities.contact = contact;
        }
      } else if (!IDEE.utils.isUndefined(this.serviceCapabilities)) {
        const ci = this.serviceCapabilities.ContactInformation;
        if (this.serviceCapabilities.Title !== undefined) {
          serviceCapabilities.title = this.serviceCapabilities.Title.trim();
        }

        if (this.serviceCapabilities.Abstract !== undefined) {
          serviceCapabilities.abstract = this.serviceCapabilities.Abstract.trim();
        }

        if (this.serviceCapabilities.AccessConstraints !== undefined) {
          serviceCapabilities.accessConstraints = this.serviceCapabilities.AccessConstraints.trim();
        }

        if (ci !== undefined && ci.ContactPersonPrimary !== undefined) {
          if (ci.ContactPersonPrimary.ContactOrganization !== undefined) {
            serviceCapabilities.contact = ci.ContactPersonPrimary.ContactOrganization.trim();
          }
        }
      } else {
        showgeneral = false;
      }

      const vars = {
        result,
        serviceCapabilities,
        type: serviceType,
        isWFS: false,
        showgeneral,
        translations: {
          layers: getValue('layers'),
          add: getValue('add'),
          title: getValue('title'),
          abstract: getValue('abstract'),
          responsible: getValue('responsible'),
          access_constraints: getValue('access_constraints'),
          show_service_info: getValue('show_service_info'),
          addAllLayers: getValue('addAllLayers'),
          add_service: getValue('add_service'),
          load_layers: getValue('load_layers'),
        },
      };

      if (!IDEE.utils.isUndefined(wfsDatas)) {
        vars.layersWFS = wfsDatas.services;
        vars.serviceCapabilitieswfs = wfsDatas.capabilities;
        vars.isWFS = true;
      }

      const html = IDEE.template.compileSync(resultstemplate, {
        vars,
      });

      container.innerHTML = html.innerHTML;
      createSelectGroup(this.map_);

      const results = container.querySelectorAll('input.m-check-layerswitcher-addservices');
      for (let i = 0; i < results.length; i += 1) {
        results[i].addEventListener('click', (evt) => this.registerCheck(evt));
      }

      const resultsWFS = container.querySelectorAll('input.m-check-layerswitcher-addservices-wfs');
      for (let i = 0; i < resultsWFS.length; i += 1) {
        resultsWFS[i].addEventListener('click', (evt) => this.registerCheckWFS(evt));
      }

      const resultsNames = container.querySelectorAll('#m-layerswitcher-all tbody tr td.m-layerswitcher-table-layer-name');
      for (let i = 0; i < resultsNames.length; i += 1) {
        resultsNames[i].addEventListener('click', (evt) => this.registerCheckFromName(evt));
      }

      const resultsNamesWFS = container.querySelectorAll('#m-layerswitcher-wfs tbody tr td.m-layerswitcher-table-layer-name');
      for (let i = 0; i < resultsNamesWFS.length; i += 1) {
        resultsNamesWFS[i].addEventListener('click', (evt) => this.registerCheckFromNameWFS(evt));
      }

      const checkboxResults = container.querySelectorAll('.m-layerswitcher-table-results .m-layerswitcher-table-container table tbody tr td span');
      checkboxResults.forEach((l) => l.addEventListener('keydown', (e) => (e.keyCode === 13) && this.registerCheckFromName(e)));

      const sAll = container.querySelector('#m-layerswitcher-addservices-selectall');
      if (!IDEE.utils.isNull(sAll)) {
        sAll.addEventListener('click', (evt) => this.registerCheck(evt));
      }
      const selAllWFS = container.querySelector('#m-layerswitcher-addservices-selectall-wfs');
      if (!IDEE.utils.isNull(selAllWFS)) {
        selAllWFS.addEventListener('click', (evt) => this.registerCheckWFS(evt));
      }
      IDEE.dialog.removeActions(INFO_DIALOG);
      IDEE.dialog.addAction({
        id: 'm-layerswitcher-addservices-add-btn',
        label: getValue('add'),
        onClick: (evt) => this.addSelected_WMS_WMTS_WFS(evt),
        order: this.order,
      }, INFO_DIALOG);
      const elem = container.querySelector('.m-layerswitcher-show-capabilities');
      if (!IDEE.utils.isNull(elem)) {
        elem.addEventListener('click', () => {
          const block = container.querySelector('.m-layerswitcher-capabilities-container');
          if (block.style.display !== 'block') {
            block.style.display = 'block';
            elem.innerHTML = `<span class="m-layerswitcher-icons-colapsar g-cartografia-btn-layerswitcher-colapsar"></span>&nbsp;${getValue('hide_service_info')}`;
          } else {
            block.style.display = 'none';
            elem.innerHTML = `<span class="m-layerswitcher-icons-desplegar g-cartografia-btn-layerswitcher-desplegar"></span>&nbsp;${getValue('show_service_info')}`;
          }
        });
      }
      const elem2 = container.querySelector('.m-layerswitcher-show-capabilities-wfs');
      if (!IDEE.utils.isNull(elem2)) {
        elem2.addEventListener('click', () => {
          const block = container.querySelector('.m-layerswitcher-capabilities-container-wfs');
          if (block.style.display !== 'block') {
            block.style.display = 'block';
            elem2.innerHTML = `<span class="m-layerswitcher-icons-colapsar g-cartografia-btn-layerswitcher-colapsar"></span>&nbsp;${getValue('hide_service_info')}`;
          } else {
            block.style.display = 'none';
            elem2.innerHTML = `<span class="m-layerswitcher-icons-desplegar g-cartografia-btn-layerswitcher-desplegar"></span>&nbsp;${getValue('show_service_info')}`;
          }
        });
      }
    } else {
      container.innerHTML = `<p class="m-layerswitcher-noresults">${getValue('exception.no_results')}</p>`;
    }
    const addServicesResults = document.querySelector(ADDSERVICES_RESULTS);
    addServicesResults.style.display = 'block';
  }

  /**
   * Detecta si la URL es un servicio OGC API Features (raíz, /collections o
   * /collections/{id}) y, si lo es, muestra el selector de modo y sus capas. Si no lo es,
   * la busca como URL base de un servicio DataIDEE (openDataIDEEService_).
   * @param {String} url URL introducida.
   * @returns {Promise<Boolean>} Verdadero si es un servicio OGC API Features o DataIDEE.
   * Se rechaza con ServiceUnreachableError si /collections no responde y la URL tampoco
   * es la base de un servicio DataIDEE.
   */
  openOGCAPIService_(url) {
    // Si el servicio se abre en modo DataIDEE con una sesión vigente, la detección ya pide
    // las colecciones con su token: así sirve también como lista del usuario autenticado
    const { root } = parseOGCAPIUrl(url);
    const token = this.getKnownOGCMode_(root) === MODE_DATAIDEE
      ? this.authManager_.getValidToken(root) : undefined;
    const authorization = token ? `Bearer ${token}` : undefined;
    const requestOptions = authorization
      ? { headers: { Authorization: authorization } } : undefined;
    return detectOGCAPIFeatures(url, requestOptions).then(async (service) => {
      if (!service) return this.openDataIDEEService_(url);
      // Detectar el login de DataIDEE solo sirve para elegir el modo inicial: si ya se
      // conoce, se omite (y con él sus peticiones de prueba)
      if (service.isProtected || (!this.getKnownOGCMode_(service.root)
        && await this.authManager_.isDataIDEEService(service.root))) {
        this.dataIDEEServices_.add(service.root);
      }
      // Las colecciones leídas al detectar el servicio evitan pedirlas otra vez, si la
      // carga las pediría con las mismas credenciales
      this.ogcPrefetch_ = service.collectionsJson
        ? { root: service.root, json: service.collectionsJson, authorization } : null;
      this.printOGCModal(url);
      return true;
    }, (error) => this.openDataIDEEService_(url).then((isDataIDEE) => {
      if (!isDataIDEE) throw error;
      return true;
    }));
  }

  /**
   * Reconoce, sin pedir nada al servicio, una URL de DataIDEE: por su ruta
   * (getDataIDEEPathKind) o porque ese servicio ya se abrió en modo DataIDEE en esta
   * sesión, se guardó en ese modo o está precargado como DataIDEE. Así no se prueban con
   * ella WMTS, WMS ni WFS, ni se lee {base}/collections, que en DataIDEE es su API de
   * gestión.
   * @private
   * @param {String} url URL introducida.
   * @returns {String|null} DATAIDEE_URL_BASE si es la base del servicio, DATAIDEE_URL_OGC
   * si es la raíz de su API OGC, o null si no se reconoce.
   */
  getDataIDEEUrlKind_(url) {
    const { root } = parseOGCAPIUrl(url);
    const isKnown = (candidate) => this.dataIDEEServices_.has(candidate)
      || this.getKnownOGCMode_(candidate) === MODE_DATAIDEE;
    let kind = getDataIDEEPathKind(url);
    if (!kind && isKnown(root)) kind = DATAIDEE_URL_OGC;
    else if (!kind && isKnown(`${root}/ogc`)) kind = DATAIDEE_URL_BASE;
    return kind;
  }

  /**
   * Busca un servicio DataIDEE a partir de su URL base (DataIDEEService: su API OGC en
   * {base}/ogc). Si lo encuentra, abre sus capas en modo DataIDEE con el listado ya leído
   * e informa al usuario de las colecciones encontradas; si el listado exige sesión, lo
   * avisa la carga del servicio (auth_required); si no se puede leer, muestra el error.
   * @private
   * @param {String} url URL introducida.
   * @param {Object} [discoverOptions] Opciones de DataIDEEService#discover
   * (checkConformance).
   * @returns {Promise<Boolean>} Verdadero si la URL es la base de un servicio DataIDEE,
   * aunque no se hayan podido leer sus colecciones.
   */
  async openDataIDEEService_(url, discoverOptions = {}) {
    const service = new DataIDEEService(url);
    const { root } = service;
    const knownMode = this.getKnownOGCMode_(root);
    const token = !knownMode || knownMode === MODE_DATAIDEE
      ? this.authManager_.getValidToken(root) : undefined;
    const authorization = token ? `Bearer ${token}` : undefined;
    const result = await service.discover(authorization
      ? { headers: { Authorization: authorization } } : undefined, discoverOptions);
    if (result.status === DATAIDEE_NOT_FOUND) return false;
    if ([DATAIDEE_COLLECTIONS_ERROR, DATAIDEE_UNREACHABLE].includes(result.status)) {
      const message = result.status === DATAIDEE_UNREACHABLE
        ? getValue('exception.unreachable')
        : getValue('exception.dataidee_collections').replace('{root}', () => IDEE.utils.escapeXSS(root));
      IDEE.dialog.error(message, undefined, this.order);
      this.removeLoading();
      return true;
    }
    this.dataIDEEServices_.add(root);
    this.ogcPrefetch_ = result.collectionsJson
      ? { root, json: result.collectionsJson, authorization } : null;
    this.printOGCModal(root);
    if (result.status !== DATAIDEE_PROTECTED) {
      IDEE.toast.info(await this.getDataIDEEMessage_(result), this.order, 6000);
    }
    return true;
  }

  /**
   * Mensaje con las colecciones que se han encontrado en un servicio DataIDEE: cuántas o,
   * si no hay ninguna visible, que se inicie sesión (o que no publica colecciones si el
   * servicio no tiene login).
   * @private
   * @param {Object} result Resultado de DataIDEEService#discover (DATAIDEE_FOUND o
   * DATAIDEE_EMPTY).
   * @returns {Promise<String>} Mensaje.
   */
  async getDataIDEEMessage_({ status, root, count }) {
    if (status === DATAIDEE_FOUND) {
      return count === 1 ? getValue('dataidee_collection_found')
        : getValue('dataidee_collections_found').replace('{count}', String(count));
    }
    return getValue(await this.authManager_.isLoginAvailable(root)
      ? 'dataidee_collections_login' : 'dataidee_no_collections');
  }

  // Registra los checks de las capas
  registerCheck(evt) {
    const e = (evt || window.event);
    e.stopPropagation();
    if (!IDEE.utils.isNullOrEmpty(e.target) && e.target.id === 'm-layerswitcher-addservices-selectall') {
      const selectAll = e.target.checked;
      if (selectAll) {
        this.select();
      } else {
        this.unselect();
      }
    }
  }

  // Registra los checks de las WFS
  registerCheckWFS(evt) {
    const e = (evt || window.event);
    e.stopPropagation();
    if (!IDEE.utils.isNullOrEmpty(e.target) && e.target.id === 'm-layerswitcher-addservices-selectall-wfs') {
      const selectAll = e.target.checked;
      if (selectAll) {
        this.selectWFS();
      } else {
        this.unselectWFS();
      }
    }
  }

  // Registra los checks por nombre
  registerCheckFromName(evt) {
    const e = (evt || window.event);
    e.target.parentElement.querySelector('span.m-check-layerswitcher-addservices').click();
  }

  // Registra los checks por nombre para WFS
  registerCheckFromNameWFS(evt) {
    const e = (evt || window.event);
    e.target.parentElement.querySelector('span.m-check-layerswitcher-addservices-wfs').click();
  }

  addLayersWFS(elmSelWFS) {
    const rawInput = document.querySelector(SEARCH_INPUT).value.trim();
    const url = rawInput.split('?')[0];
    const vendor = this.getWFSExtraParams_(rawInput);
    elmSelWFS.forEach((elm) => {
      const id = elm.id.split(':');
      const format = elm.getAttribute('format');
      if (id[0] !== 'm-layerswitcher-addservices-selectall-wfs') {
        const namespace = id[0];
        const name = id[1];
        const obj = {
          type: 'WFS',
          url,
          legend: name,
          extact: true,
          format: format || 'application/json',
          vendor,
        };
        if (IDEE.utils.isUndefined(name)) {
          obj.name = namespace;
        } else {
          obj.name = name;
          obj.namespace = namespace;
        }
        this.addLayer(obj);
      }
    });
  }

  getWFSExtraParams_(rawInput) {
    const RESERVED_WFS_PARAMS = [
      'service',
      'version',
      'request',
      'typename',
      'typenames',
      'outputformat',
      'srsname',
      'bbox',
      'featureid',
      'cql_filter',
    ];
    const vendor = {};
    const queryString = rawInput.split('?')[1];
    if (!IDEE.utils.isNullOrEmpty(queryString)) {
      queryString.split('&').forEach((pair) => {
        if (IDEE.utils.isNullOrEmpty(pair)) return;
        const [rawKey, rawValue = ''] = pair.split('=');
        const key = decodeURIComponent(rawKey);
        if (!IDEE.utils.isNullOrEmpty(key) && !RESERVED_WFS_PARAMS.includes(key.toLowerCase())) {
          vendor[key] = decodeURIComponent(rawValue);
        }
      });
    }
    return vendor;
  }

  // Añade capas
  addSelected_WMS_WMTS_WFS(evt) {
    evt.preventDefault();
    const layers = [];

    const checksWMSchecked = [];
    const checksWMS = document.querySelectorAll('#m-layerswitcher-addservices-results #m-layerswitcher-all tr td input');
    if (checksWMS.length > 1) {
      for (let i = 1; i < checksWMS.length; i += 1) {
        if (checksWMS[i].checked) {
          checksWMSchecked.push(checksWMS[i]);
        }
      }
    }

    const checksWFSchecked = [];
    const checksWFS = document.querySelectorAll('#m-layerswitcher-addservices-results #m-layerswitcher-wfs tr td input');
    if (checksWFS.length > 1) {
      for (let i = 1; i < checksWFS.length; i += 1) {
        if (checksWFS[i].checked) {
          checksWFSchecked.push(checksWFS[i]);
        }
      }
    }

    if (checksWMSchecked.length === 0 && checksWFSchecked.length === 0) {
      IDEE.dialog.error(getValue('exception.select_layer'), undefined, this.order);
    } else {
      for (let i = 0; i < checksWMSchecked.length; i += 1) {
        for (let j = 0; j < this.capabilities.length; j += 1) {
          const name = this.capabilities[j].name;
          if (checksWMSchecked[i].id === name || checksWMSchecked[i].name === name) {
            const limit = parseInt(this.serviceCapabilities.MaxWidth, 10);
            const hasLimit = !Number.isNaN(limit) && limit < 4096;
            const isIDECanarias = this.serviceCapabilities.Title !== undefined && this.serviceCapabilities.Title.toLowerCase().indexOf('idecanarias') > -1;
            if (this.capabilities[j].url.indexOf(CATASTRO) > -1 || isIDECanarias) {
              this.capabilities[j].version = '1.1.1';
            }

            this.capabilities[j].tiled = this.capabilities[j].type === 'WMTS' || hasLimit || isIDECanarias;
            this.capabilities[j].options.origen = this.capabilities[j].type;
            const legendUrl = this.capabilities[j].getLegendURL();
            const meta = this.capabilities[j].capabilitiesMetadata;
            if ((legendUrl.indexOf('GetLegendGraphic') > -1 || legendUrl.indexOf(`${IDEE.config.STATIC_RESOURCES_URL}/imagenes/leyenda/legend-default.png`) > -1) && meta !== undefined && meta.style !== undefined && meta.style.length > 0) {
              if (meta.style[0].LegendURL !== undefined && meta.style[0].LegendURL.length > 0) {
                const style = meta.style[0].LegendURL[0].OnlineResource;
                if (style !== undefined && style !== null) {
                  this.capabilities[j].setLegendURL(style);
                }
              }

              if (this.capabilities[j].type === 'WMTS') {
                if (meta.style !== undefined && meta.style.length > 0) {
                  meta.style.forEach((s) => {
                    if (s.isDefault === true && s.LegendURL !== undefined
                      && s.LegendURL.length > 0) {
                      const urlDefaultStyle = s.LegendURL[0].href;
                      this.capabilities[j].setLegendURL(urlDefaultStyle);
                    }
                  });
                }
              }
            }

            layers.push(this.capabilities[j]);
          }
        }
      }
      if (checksWFSchecked.length > 0) {
        this.addLayersWFS(checksWFSchecked);
      }

      layers.reverse();
      const useAttributions = (this.useAttributions_) ? addAttributions(layers) : layers;
      useAttributions.forEach((layer) => this.addLayer({ existingLayer: layer }));

      const buttonClose = IDEE.dialog.getCloseButton(INFO_DIALOG);
      buttonClose.click();
    }
  }

  // Pone selección a capa
  select() {
    const checks = document.querySelectorAll('#m-layerswitcher-all tbody tr td input');
    checks.forEach((check) => {
      check.checked = true;
    });
  }

  // Quita selección a capa
  unselect() {
    const checks = document.querySelectorAll('#m-layerswitcher-all tbody tr td input');
    checks.forEach((check) => {
      check.checked = false;
    });
  }

  // Pone selección a capa WFS
  selectWFS() {
    const checks = document.querySelectorAll('#m-layerswitcher-wfs tbody tr td input');
    checks.forEach((check) => {
      check.checked = true;
    });
  }

  // Quita selección a capa WFS
  unselectWFS() {
    const checks = document.querySelectorAll('#m-layerswitcher-wfs tbody tr td input');
    checks.forEach((check) => {
      check.checked = false;
    });
  }

  loadSuggestion(evt) {
    const url = evt.target.getAttribute('data-link');
    const groupList = evt.target.closest('.m-layerswitcher-suggestion-group');
    const caret = groupList?.parentElement?.querySelector('.m-layerswitcher-suggestion-caret');
    this.filterName = caret ? caret.innerText : 'none';
    document.querySelector(SEARCH_INPUT).value = url;

    this.readCapabilities(evt);
  }

  // Compara 2 URLS
  checkUrls(url1, url2) {
    return url1 === url2 || (url1.indexOf(url2) > -1) || (url2.indexOf(url1) > -1);
  }

  // Plantilla para añadir capas (Generales)
  printLayerModal(url, type, layers) {
    if (!this.getImpl().isLayerTypeSupported(type)) {
      this.removeLoading();
      const only3D = ['tiles3d', 'terrain'].includes(type);
      IDEE.dialog.info(
        getValue(only3D ? 'exception.only_3d' : 'exception.not_available_3d'),
        getValue('info'),
        this.order,
      );
      return;
    }
    const modal = IDEE.template.compileSync(layerModalTemplate, {
      jsonp: true,
      parseToHtml: false,
      vars: {
        type,
        isMVT: type === 'mvt',
        isKML: type === 'kml' || type === 'kmz',
        kmlType: type.toUpperCase(),
        layers,
        translations: {
          legend: getValue('legend'),
          name: getValue('name'),
          data_layer: getValue('data_layer'),
          layers: getValue('layers'),
          addAllLayers: getValue('addAllLayers'),
          add_service: getValue('add_service'),
          separatedby: getValue('separatedby'),
          placeHolderLegend: getValue('placeHolderLegend'),
        },
      },
    });

    document.querySelector(LAYERS_CONTAINER).outerHTML = modal;

    if (type === 'mvt' || type === 'kml' || type === 'kmz') {
      const selAll = document.querySelector('#m-layerswitcher-addservices-selectall');
      if (!IDEE.utils.isNullOrEmpty(selAll)) {
        selAll.addEventListener('click', (evt) => this.registerCheck(evt));
      }
    }

    createSelectGroup(this.map_);

    const addLayerFromModal = () => {
      const randomNumber = Math.floor(Math.random() * 9000) + 1000;
      const nameModal = document.querySelector('#m-layerswitcher-layer-name');
      let name = null;
      if (IDEE.utils.isNullOrEmpty(name)) {
        name = `layer_${randomNumber}`;
      } else {
        name = name.value || `layer_${randomNumber}`;
      }
      const legend = document.querySelector('#m-layerswitcher-layer-legend').value || name || `layer_${randomNumber}`;
      let matrixSet = document.querySelector('#m-layerswitcher-layer-matrixset');
      if (!IDEE.utils.isNullOrEmpty(matrixSet)) {
        matrixSet = matrixSet.value || 'EPSG:3857';
      }

      this.addLayer({
        name: nameModal === null ? legend : name,
        type,
        legend,
        url,
        matrixSet,
      });

      document.querySelector('div.m-dialog.info').parentNode.removeChild(document.querySelector('div.m-dialog.info'));
    };
    IDEE.dialog.removeActions(INFO_DIALOG);
    IDEE.dialog.addAction({
      id: 'm-layerswitcher-layer-button',
      label: getValue('add_btn'),
      onClick: addLayerFromModal,
      order: this.order,
    }, INFO_DIALOG);
    this.removeLoading();
  }

  addLayer({
    name,
    type,
    legend,
    url,
    format,
    matrixSet,
    ogcapiLayer,
    namespace,
    existingLayer,
    vendor,
  }) {
    let layer = null;

    if (type === 'osm') {
      layer = new IDEE.layer.OSM({
        name,
        legend,
        isBase: false,
        url,
        matrixSet,
      });
    } else if (type === 'geojson') {
      layer = new IDEE.layer.GeoJSON({
        extract: true,
        name,
        legend,
        url,
      });
    } else if (type === 'tms') {
      layer = new IDEE.layer.TMS({
        name,
        legend,
        url,
        // projection: matrixSet,
      });
    } else if (type === 'xyz') {
      layer = new IDEE.layer.XYZ({
        name,
        legend,
        url,
        // projection: matrixSet,
      });
    } else if (type === 'mvt') {
      const elmSel = document.querySelectorAll('#m-layerswitcher-addservices-results #m-layerswitcher-all tbody input:checked');
      let layersSelected = [];
      elmSel.forEach((elm) => {
        layersSelected.push(elm.id);
      });
      const nameLayers = document.querySelector('#m-layerswitcher-layer-name');
      if (!IDEE.utils.isNullOrEmpty(nameLayers) && nameLayers.value.indexOf('layer_') === -1) {
        layersSelected = nameLayers.value.split(',');
      }
      const obj = {
        name,
        legend,
        url,
        projection: matrixSet,
        extract: true,
      };
      if (!IDEE.utils.isNullOrEmpty(layersSelected)) {
        obj.layers = layersSelected;
      }
      layer = new IDEE.layer.MVT(obj);
    } else if (type === 'kml' || type === 'kmz') {
      const elmSel = document.querySelectorAll('#m-layerswitcher-addservices-results #m-layerswitcher-all tbody input:checked');
      const layersSelected = [];
      elmSel.forEach((elm) => {
        layersSelected.push(elm.id);
      });
      const obj = {
        name,
        legend,
        url,
        extract: true,
      };
      if (!IDEE.utils.isNullOrEmpty(layersSelected)) {
        obj.layers = layersSelected;
      }
      // Si el servicio precargado define estilos, no se usan los propios del KML/KMZ
      const kmlOptions = this.layerStyles_.hasConfiguredStyles(type, url)
        ? { extractStyles: false } : {};
      layer = type === 'kmz' ? new IDEE.layer.KMZ(obj, kmlOptions) : new IDEE.layer.KML(obj, kmlOptions);
    } else if (type === 'geotiff') {
      layer = new IDEE.layer.GeoTIFF({
        name,
        legend,
        url,
      });
    } else if (type === 'maplibre') {
      layer = new IDEE.layer.MapLibre({
        name,
        legend,
        url,
        extract: true,
      });
    } else if (type === 'tiles3d') {
      layer = new IDEE.layer.Tiles3D({
        name,
        legend,
        url,
      });
    } else if (type === 'terrain') {
      layer = new IDEE.layer.Terrain({
        name,
        legend,
        url,
      });
    } else if (type === 'layerGroup') {
      layer = new IDEE.layer.LayerGroup({
        name,
        legend,
      });
    } else if (type === 'OGCAPIFeatures' || type === 'DataIDEE') {
      layer = ogcapiLayer;
      layer.setZIndex(layer.getZIndex() + 8);
    } else if (type === 'WFS') {
      layer = new IDEE.layer.WFS({
        name,
        namespace,
        legend,
        url,
        extract: true,
      }, {
        describeFeatureTypeOutputFormat: 'geojson',
        getFeatureOutputFormat: format,
        vendor: IDEE.utils.isNullOrEmpty(vendor) ? undefined : {
          getFeature: vendor,
          describeFeatureType: vendor,
        },
      });
    } else if (existingLayer) {
      layer = existingLayer;
    }

    this.layerStyles_.applyInitial(layer);
    const inGroup = getLayerSelectGroup(this.map_);

    if (inGroup) {
      inGroup.addLayers(layer);
      layer.setZIndex(inGroup.getZIndex());
    } else {
      this.map_.addLayers(layer);
    }
  }

  // Plantilla para OGCAPI
  printOGCModal(
    url,
    selectedLayer,
    limitVal,
    onlyBbox,
    summary,
    filterByID,
    filterByOtherFilters,
  ) {
    const { root, collectionId } = parseOGCAPIUrl(url);
    if (!IDEE.utils.isUrl(root)) return;
    document.querySelector(SEARCH_INPUT).value = url;

    const hasSummary = !IDEE.utils.isNullOrEmpty(summary);
    this.ogcState_ = {
      url,
      root,
      collectionId,
      mode: this.getInitialOGCMode_(root),
      selectedLayer,
      limitVal,
      onlyBbox,
      summary: hasSummary ? summary : undefined,
      filterByID: hasSummary ? filterByID : undefined,
      filterByOtherFilters: hasSummary ? filterByOtherFilters : undefined,
    };
    this.renderOGCModeSelector_();
    this.loadOGCService_();
  }

  // Modo de carga inicial de un servicio OGC API: el último usado con el servicio,
  // DataIDEE si está precargado así o se ha identificado como tal al abrirlo,
  // o el estándar.
  getInitialOGCMode_(root) {
    return this.getKnownOGCMode_(root)
      || (this.dataIDEEServices_.has(root) ? MODE_DATAIDEE : MODE_STANDARD);
  }

  // Modo del servicio que no depende de detectarlo: el último usado o DataIDEE si está
  // precargado así. Undefined si no se conoce.
  getKnownOGCMode_(root) {
    const storedMode = this.tokenStore_.getMode(root);
    if (this.ogcModes_[storedMode]) return storedMode;
    const isPrechargedDataIDEE = this.getPrechargedServices()
      .some((service) => service.type === 'DataIDEE' && isSameService(service.url, root));
    return isPrechargedDataIDEE ? MODE_DATAIDEE : undefined;
  }

  // Muestra, debajo del buscador, el selector del modo de carga del servicio OGC API
  renderOGCModeSelector_() {
    const container = document.querySelector(OGC_MODE);
    if (container === null) return;
    const { root, mode: selectedMode } = this.ogcState_;
    container.innerHTML = IDEE.template.compileSync(ogcModeTemplate, {
      parseToHtml: false,
      vars: {
        modes: Object.values(this.ogcModes_).map((mode) => ({
          key: mode.key,
          label: getValue(`ogc_mode_${mode.key}`),
          selected: mode.key === selectedMode,
        })),
        translations: {
          ogc_mode: getValue('ogc_mode'),
        },
      },
    });
    container.style.display = '';
    container.querySelector(OGC_MODE_SELECT).addEventListener('change', ({ target }) => {
      this.ogcState_.mode = target.value;
      this.ogcState_.selectedLayer = undefined;
      this.tokenStore_.setMode(root, target.value);
      this.loadOGCService_();
    });
  }

  // Oculta el selector de modo y el botón de sesión
  hideOGCModeSelector_() {
    const container = document.querySelector(OGC_MODE);
    if (container !== null) {
      container.style.display = 'none';
      container.innerHTML = '';
    }
    this.authButton_ = undefined;
  }

  // Prepara la sesión del servicio (solo en modo DataIDEE) y carga sus colecciones
  loadOGCService_() {
    const authContainer = document.querySelector(OGC_AUTH);
    this.authButton_ = undefined;
    if (authContainer === null) return;

    if (this.ogcState_.mode !== MODE_DATAIDEE) {
      authContainer.innerHTML = '';
      authContainer.style.display = 'none';
      this.loadOGCCollections_();
      return;
    }

    const authButton = new AuthButton({
      container: authContainer,
      formParent: document.querySelector(ADDSERVICES),
      manager: this.authManager_,
      root: this.ogcState_.root,
      order: this.order,
    });
    this.authButton_ = authButton;
    authButton.render();
    this.showOGCLoading_();
    authButton.refresh().catch(() => undefined).then(() => {
      if (this.authButton_ === authButton) this.loadOGCCollections_();
    });
  }

  // Muestra el indicador de carga si no está visible
  showOGCLoading_() {
    if (document.querySelector('#m-layerswitcher-loading') === null) {
      this.showLoading();
    }
  }

  // Pide las colecciones con el modo activo y pinta el formulario de la capa
  // Con keepForm se conserva lo que el usuario tenía en el formulario (colección elegida,
  // número de elementos, bbox, tipo de filtro, ID y filtros personalizados).
  // Resuelve verdadero si se ha pintado la lista del servicio.
  loadOGCCollections_({ keepForm = false } = {}) {
    this.ogcRequestId_ += 1;
    const requestId = this.ogcRequestId_;
    const { root, mode } = this.ogcState_;
    const form = keepForm ? this.readOGCForm_() : null;
    // De un solo uso: las colecciones leídas al detectar este servicio
    const prefetch = this.ogcPrefetch_?.root === root ? this.ogcPrefetch_ : undefined;
    this.ogcPrefetch_ = null;
    IDEE.dialog.removeActions(INFO_DIALOG);
    this.showOGCLoading_();
    return this.ogcModes_[mode].getCollections(root, prefetch)
      .then(({ collections, unauthorized }) => {
        if (requestId !== this.ogcRequestId_) return false;
        this.removeLoading();
        if (unauthorized) this.onOGCUnauthorized_(root);
        if (form) this.keepOGCForm_(form, collections);
        this.renderOGCCollections_(collections);
        const select = document.querySelector('#m-layerswitcher-ogc-vectors-select');
        if (form && select !== null) {
          // La plantilla no marca la colección de índice 0: se elige aquí. Si ya no está
          // en la lista, el selector queda sin elegir.
          const kept = collections.some((collection) => collection.id === form.collectionId);
          select.value = kept ? form.collectionId : '';
        }
        return !unauthorized;
      }).catch(() => {
        if (requestId !== this.ogcRequestId_) return false;
        this.removeLoading();
        IDEE.dialog.error(getValue('exception.error_ogc'), undefined, this.order);
        return false;
      });
  }

  // Lo que el usuario tiene en el formulario OGC, para conservarlo al volver a pintarlo
  // eslint-disable-next-line class-methods-use-this
  readOGCForm_() {
    const select = document.querySelector('#m-layerswitcher-ogc-vectors-select');
    if (select === null) return null;
    const others = document.querySelector('input[name="m-layerswitcher-ogc-filter"][value="others"]');
    return {
      collectionId: select.value,
      limitVal: document.querySelector('#m-layerswitcher-ogc-limit-items')?.value,
      onlyBbox: document.querySelector('#m-layerswitcher-ogc-search-bbox')?.checked === true,
      filterByOtherFilters: others?.checked === true,
      prevID: document.querySelector('#m-layerswitcher-ogc-search-form-ID')?.value,
      // Los filtros personalizados se quitan del formulario al cambiar de colección
      hasSummary: document.querySelector('#m-layerswitcher-ogc-summary') !== null,
    };
  }

  // Guarda en el estado del modal el formulario leído, que renderOGCCollections_ vuelve a
  // pintar con la lista nueva. Los filtros personalizados solo se conservan si la
  // colección sigue en la lista.
  keepOGCForm_(form, collections) {
    const index = collections.findIndex((collection) => collection.id === form.collectionId);
    Object.assign(this.ogcState_, {
      selectedLayer: index >= 0 ? index : undefined,
      limitVal: form.limitVal,
      onlyBbox: form.onlyBbox,
      summary: form.hasSummary && index >= 0 ? this.ogcState_.summary : undefined,
      filterByID: !form.filterByOtherFilters,
      filterByOtherFilters: form.filterByOtherFilters,
      prevID: form.prevID,
    });
  }

  // Colección elegida en el formulario OGC. Sin colecciones (p. ej. un servicio DataIDEE
  // sin sesión) o sin elegir ninguna se avisa y devuelve null.
  getSelectedOGCCollection_() {
    const select = document.querySelector('#m-layerswitcher-ogc-vectors-select');
    const hasCollections = Array.from(select.options).some((option) => option.value !== '');
    if (!hasCollections) {
      IDEE.dialog.error(getValue('exception.no_results'), undefined, this.order);
      return null;
    }
    if (select.value === '') {
      IDEE.dialog.error(getValue('select_service'), undefined, this.order);
      return null;
    }
    return select.value;
  }

  // Cuenta los objetos geográficos de la colección elegida con los filtros del
  // formulario y muestra el número en el formulario
  showOGCResultsCount_(summary) {
    // getProperties lee la colección elegida del selector
    const properties = this.getProperties(undefined, summary);
    return this.countOGCAPIFeatures_(properties).then((numberFeatures) => {
      const singular = numberFeatures === 1;
      const results1 = getValue(singular ? 'results_1_singular' : 'results_1_plural');
      const results2 = getValue(singular ? 'results_2_singular' : 'results_2_plural');
      const result = document.querySelector('#m-layerswitcher-ogc-check-results');
      result.style.display = 'block';
      result.innerHTML = `${results1}${numberFeatures}${results2}`;
      result.focus();
    }).catch(() => {
      IDEE.dialog.error(getValue('no_results'), undefined, this.order);
    });
  }

  // El servicio ha rechazado el listado de colecciones (HTTP 401/403)
  onOGCUnauthorized_(root) {
    this.authManager_.handleUnauthorized(root).then((refreshed) => {
      if (!refreshed) {
        IDEE.dialog.error(getValue('exception.auth_required'), undefined, this.order);
      }
    });
  }

  // Pinta el formulario OGC con las colecciones del servicio
  renderOGCCollections_(layers) {
    const {
      url, root, collectionId, limitVal, onlyBbox, summary, filterByID, filterByOtherFilters,
      prevID,
    } = this.ogcState_;
    let { selectedLayer } = this.ogcState_;
    if (IDEE.utils.isNullOrEmpty(selectedLayer) && !IDEE.utils.isNullOrEmpty(collectionId)) {
      const index = layers.findIndex((layer) => layer.id === collectionId);
      selectedLayer = index >= 0 ? index : undefined;
    }
    this.ogcCollections_ = layers;

    const container = document.querySelector(OGC_CONTAINER);
    if (container === null) return;
    container.outerHTML = IDEE.template.compileSync(ogcModalTemplate, {
      jsonp: true,
      parseToHtml: false,
      vars: {
        layers,
        selectedLayer,
        limit: limitVal,
        bbox: onlyBbox,
        summary,
        filterByID,
        filterByOtherFilters,
        prevID,
        translations: {
          select_service: getValue('select_service'),
          amount_results: getValue('amount_results'),
          amount_results_2: getValue('amount_results_2'),
          bbox_select: getValue('bbox-select'),
          other_filters: getValue('other_filters'),
          id_filter: getValue('id_filter'),
          warning: getValue('warning'),
          custom_query_btn: getValue('custom_query_btn'),
          filters: getValue('filters'),
          check_results: getValue('check_results'),
        },
      },
    });

    createSelectGroup(this.map_);

    const radioBtnFilterByID = document.querySelector('input[name="m-layerswitcher-ogc-filter"][value="id"]');
    const radioBtnFilterByOther = document.querySelector('input[name="m-layerswitcher-ogc-filter"][value="others"]');

    this.setOnClickRadioBtn(radioBtnFilterByID, radioBtnFilterByOther);
    this.setOnChanges(summary);
    this.setOnClickCloseBtn();
    this.setOnClickersFiltersButtons(
      summary,
      root,
      radioBtnFilterByID,
      radioBtnFilterByOther,
      layers,
      url,
      filterByID,
      filterByOtherFilters,
    );
  }

  // Sesión DataIDEE iniciada, refrescada o cerrada: actualiza el candado y las capas listadas
  onOGCSessionChange_(root, token) {
    const state = this.ogcState_;
    if (!state || state.root !== root || state.mode !== MODE_DATAIDEE
      || document.querySelector(OGC_AUTH) === null) return;
    if (this.authButton_) this.authButton_.setState(token ? AUTH_LOCKED : AUTH_UNLOCKED);
    this.loadOGCCollections_({ keepForm: true });
  }

  // Intenta refrescar el token cuando el servicio rechaza una capa DataIDEE
  watchDataIDEELayer_(layer) {
    if (!IDEE.evt.LOAD_UNAUTHORIZED || this.watchedDataIDEELayers_.has(layer)) return;
    this.watchedDataIDEELayers_.add(layer);
    layer.on(IDEE.evt.LOAD_UNAUTHORIZED, () => {
      this.authManager_.handleUnauthorized(parseOGCAPIUrl(layer.url).root);
    });
  }

  // Colección del servicio OGC API abierto
  getOGCCollection_(collectionId) {
    return (this.ogcCollections_ || []).find((collection) => collection.id === collectionId);
  }

  // Añade al mapa la capa OGC API con el modo activo (OGCAPIFeatures o DataIDEE)
  addOGCAPILayer_(properties) {
    const { root, mode: modeKey } = this.ogcState_;
    const mode = this.ogcModes_[modeKey];
    const ogcapiLayer = mode.createLayer(root, properties, this.getOGCCollection_(properties.name));
    this.addLayer({ type: mode.layerType, ogcapiLayer });
  }

  // Número de objetos geográficos que devolvería la capa con los filtros indicados
  countOGCAPIFeatures_(properties) {
    const { root, mode } = this.ogcState_;
    return this.ogcModes_[mode]
      .countFeatures(root, properties, this.getOGCCollection_(properties.name));
  }

  // Cambia la visualización de opciones de filtrado dependiendo del filtro seleccionado
  // (ID u otros)
  setOnClickRadioBtn(radioBtnFilterByID, radioBtnFilterByOther) {
    radioBtnFilterByID.addEventListener('click', () => {
      document.querySelector('#m-layerswitcher-ogc-other-filters').style.display = 'none';
      document.querySelector('#m-layerswitcher-ogc-filter-id').style.display = 'block';
      document.querySelector('#m-layerswitcher-ogc-check-results').innerHTML = '';
    });
    radioBtnFilterByOther.addEventListener('click', () => {
      document.querySelector('#m-layerswitcher-ogc-other-filters').style.display = 'flex';
      document.querySelector('#m-layerswitcher-ogc-filter-id').style.display = 'none';
      document.querySelector('#m-layerswitcher-ogc-check-results').innerHTML = '';
    });
  }

  setOnChanges(summary) {
    document.querySelector('#m-layerswitcher-ogc-search-form-ID').addEventListener('change', () => {
      document.querySelector('#m-layerswitcher-ogc-check-results').innerHTML = '';
    });

    document.querySelector('#m-layerswitcher-ogc-limit-items').addEventListener('change', () => {
      document.querySelector('#m-layerswitcher-ogc-check-results').innerHTML = '';
    });
    document.querySelector('#m-layerswitcher-ogc-search-bbox').addEventListener('change', () => {
      document.querySelector('#m-layerswitcher-ogc-check-results').innerHTML = '';
    });

    document.querySelector('#m-layerswitcher-ogc-vectors-select').addEventListener('change', () => {
      const divSummary = document.querySelector('#m-layerswitcher-ogc-summary');
      if (divSummary !== null) {
        divSummary.remove();
        summary = undefined;
      }
      document.querySelector('#m-layerswitcher-ogc-check-results').innerHTML = '';
    });
  }

  setOnClickCloseBtn() {
    const button = IDEE.dialog.getCloseButton(INFO_DIALOG);
    button.innerHTML = getValue('close');
    button.addEventListener('click', () => {
      try {
        document.querySelector('div.m-dialog.info').parentNode.removeChild(document.querySelector('div.m-dialog.info'));
      } catch (error) { /* Continue */ }
    });
  }

  setOnClickersFiltersButtons(
    summary,
    urlOGC,
    radioBtnFilterByID,
    radioBtnFilterByOther,
    layers,
    url,
    filterByID,
    filterByOtherFilters,
  ) {
    let indexCurrentLayer;
    let formInputs;
    let properties;
    let selectValue = document.querySelector('#m-layerswitcher-ogc-vectors-select').value;
    const btnCheck = document.querySelector('#m-layerswitcher-ogcCContainer #m-layerswitcher-ogc-check-button');
    const btnCustomQuery = document.querySelector('#m-layerswitcher-ogc-custom-query-button');

    const getSelectedCollection = () => this.getSelectedOGCCollection_();

    // "Añadir" va en el pie del diálogo, junto a "Cerrar", solo si hay capas que añadir
    if (layers.length > 0) {
      IDEE.dialog.removeActions(INFO_DIALOG);
      IDEE.dialog.addAction({
        id: 'm-layerswitcher-ogc-select-button',
        label: getValue('add_btn'),
        order: this.order,
        onClick: () => {
          selectValue = getSelectedCollection();
          if (selectValue !== null) {
            properties = this.getProperties(selectValue, summary);

            this.addOGCAPILayer_(properties);

            const buttonClose = IDEE.dialog.getCloseButton(INFO_DIALOG);
            buttonClose.click();
          }
        },
      }, INFO_DIALOG);
    }

    btnCheck.addEventListener('click', () => {
      // En DataIDEE se refresca antes el listado con la sesión actual (p. ej. tras iniciarla),
      // conservando el formulario, y se cuenta sobre el formulario nuevo
      if (this.ogcState_.mode === MODE_DATAIDEE) {
        this.loadOGCCollections_({ keepForm: true }).then((loaded) => {
          if (loaded && this.getSelectedOGCCollection_() !== null) {
            this.showOGCResultsCount_(this.ogcState_.summary);
          }
        });
        return;
      }
      if (getSelectedCollection() !== null) this.showOGCResultsCount_(summary);
    });

    btnCustomQuery.addEventListener('click', () => {
      let filtersList;

      selectValue = getSelectedCollection();
      if (selectValue === null) return;
      const previousModal = document.querySelector('.m-content').innerHTML;
      const limit = document.querySelector('#m-layerswitcher-ogc-limit-items').value;
      const checked = document.querySelector('#m-layerswitcher-ogc-search-bbox').checked;
      // IDEE.proxy(this.useProxy);
      this.ogcModes_[this.ogcState_.mode].getQueryables(urlOGC, selectValue).then((res) => {
        try {
          const props = res.properties;
          filtersList = Object.values(props);
          filtersList.forEach((v) => {
            if (v.title !== undefined) {
              const type = v.type.toLowerCase();
              if (type === 'bool' || type === 'boolean') {
                v.bool = true;
              } else if (type === 'timestamp' || type === 'date') {
                v.date = true;
              } else if (type === 'int4' || type === 'int'
                || type === 'number' || type === 'numeric' || type.includes('numeric')) {
                v.number = true;
              } else {
                v.text = true;
              }
            }
            if (summary !== undefined) {
              if (v.title in summary) {
                v.value = summary[v.title];
              }
              document.querySelector('#m-layerswitcher-ogc-check-results').innerHTML = '';
            }
          });
        } catch (error) { /* Continue */ }
        const urlInput = document.querySelector(SEARCH_INPUT).value;

        const customQueryTemplate = IDEE.template.compileSync(customQueryFiltersTemplate, {
          jsonp: true,
          parseToHtml: false,
          vars: {
            filtersList,
            summary,
            translations: {
              other_filters: getValue('other_filters'),
              id_filter: getValue('id_filter'),
              filters: getValue('filters'),
              custom_query_warning: getValue('custom_query_warning'),
            },
          },
        });
        const msg = `${getValue('custom_query_btn')}`;
        IDEE.dialog.remove(ogcModalTemplate, undefined, this.order);
        IDEE.dialog.info(customQueryTemplate, msg, this.order);
        const applyFilters = () => {
          let filterByIDTemp = false;
          let filterByOtherFiltersTemp = false;

          // comprobar el valor del tipo de m-layerswitcher-ogc-filter seleccionado
          if (radioBtnFilterByID.checked) {
            filterByIDTemp = true;
            filterByOtherFiltersTemp = false;
            formInputs = document.querySelectorAll('#m-layerswitcher-ogc-search-form-id input');
          } else if (radioBtnFilterByOther.checked) {
            filterByIDTemp = false;
            filterByOtherFiltersTemp = true;
            formInputs = document.querySelectorAll('#m-layerswitcher-ogc-search-formothers input');
          }
          const cDict = this.getFiltersDict(formInputs);

          const modalActual = document.querySelector('.m-content');

          modalActual.innerHTML = previousModal;

          indexCurrentLayer = layers.findIndex((capa) => {
            return capa.id === selectValue;
          });

          if (IDEE.utils.isNullOrEmpty(cDict)) {
            this.printOGCModal(url, indexCurrentLayer, limit, checked);
          } else if (Object.keys(cDict).length === 0) {
            this.printOGCModal(url, indexCurrentLayer, limit, checked);
          } else {
            this.printOGCModal(
              url,
              indexCurrentLayer,
              limit,
              checked,
              cDict,
              filterByIDTemp,
              filterByOtherFiltersTemp,
            );
          }
        };
        const back = () => {
          const modalActual = document.querySelector('.m-content');
          modalActual.innerHTML = previousModal;
          indexCurrentLayer = layers.findIndex((capa) => {
            return capa.id === selectValue;
          });
          this.printOGCModal(
            url,
            indexCurrentLayer,
            limit,
            checked,
            summary,
            filterByID,
            filterByOtherFilters,
          );
        };
        setTimeout(() => {
          // "Aplicar" y "Cerrar" sustituyen al botón de cierre del diálogo
          const button = IDEE.dialog.getCloseButton(INFO_DIALOG);
          button.innerHTML = getValue('close');
          button.style.display = 'none';
          [
            {
              id: 'm-layerswitcher-ogc-apply-filters-button',
              label: getValue('apply_btn'),
              onClick: applyFilters,
            },
            { id: 'm-layerswitcher-ogc-back-button', label: getValue('close'), onClick: back },
          ].forEach((action) => {
            const actionButton = IDEE.dialog.addAction(
              { ...action, order: this.order },
              INFO_DIALOG,
            );
            actionButton.setAttribute('data-link', urlInput);
            actionButton.setAttribute('data-service-type', 'OGCAPIFeatures');
          });
        }, 10);
      }).catch((err) => {
        IDEE.dialog.error(getValue('no_results'), undefined, this.order);
      });
      // IDEE.proxy(this.statusProxy);
    });
  }

  /**
   * Parámetros de la capa OGC API del formulario. La URL y el formato los
   * añade el modo de carga (OGCAPIFeatures o DataIDEE).
   * @param {HTMLElement} selectValue
   * @param {*} summary
   * @returns
   */
  getProperties(selectValue, summary) {
    const selectValueText = document.querySelector('#m-layerswitcher-ogc-vectors-select').selectedOptions[0]?.text;
    selectValue = document.querySelector('#m-layerswitcher-ogc-vectors-select').value;
    // Sin valor no se envía "limit": el servicio aplica su tamaño de página por defecto
    const limit = document.querySelector('#m-layerswitcher-ogc-limit-items').value.trim();
    const checked = document.querySelector('#m-layerswitcher-ogc-search-bbox').checked;
    let bboxString;
    if (checked) {
      const bbox = this.getImpl().getBbox4326(this.map_);
      if (!IDEE.utils.isNullOrEmpty(bbox)) bboxString = bbox.join(';');
    }
    const properties = {};
    properties.name = selectValue;
    properties.legend = selectValueText;
    if (limit) properties.limit = limit;
    properties.extract = true;

    if (this.useAttributions_) {
      properties.attribution = {
        url: 'https://www.idee.es/',
        id: window.crypto.randomUUID(),
        name: properties.legend,
        nameLayer: properties.name,
      };
    }

    if (checked) {
      properties.bbox = bboxString;
    }

    const isFiltroPorID = document.querySelector('#m-layerswitcher-ogc-filter-id-input').checked;

    if (isFiltroPorID === true) {
      properties.id = document.querySelector('#m-layerswitcher-ogc-search-form-ID').value;
    } else if (summary !== undefined) {
      properties.conditional = summary;
    }

    return properties;
  }

  /**
   * This function get filters as a dict
   *
   * @function
   * @param formInputs - formInputs
   * @private
   */
  getFiltersDict(formInputs) {
    const formData = {};
    const checkboxes = {};
    formInputs.forEach((inputForm) => {
      const id = inputForm.id;
      const attrName = id.substring(inputForm.id.indexOf('form-') + 5);
      switch (inputForm.type) {
        case 'checkbox':
          // Agrupar los checkboxes por su atributo name
          if (!checkboxes[attrName]) {
            checkboxes[attrName] = [];
          }

          checkboxes[attrName].push(inputForm);
          // if (inputForm.checked !== false) {
          //   formData[attrName] = inputForm.value;
          // }
          break;
        case 'date':
          if (!IDEE.utils.isNullOrEmpty(inputForm.value)) {
            const date = new Date(inputForm.value);
            formData[attrName] = date.toISOString().split('T')[0];
          }
          break;
        default:
          if (!IDEE.utils.isNullOrEmpty(inputForm.value)) {
            // formData[attrName] = encodeURIComponent(inputForm.value);
            formData[attrName] = inputForm.value;
          }
      }
    });

    // Procesar los checkboxes agrupados
    Object.keys(checkboxes).forEach((name) => {
      const checkboxGroup = checkboxes[name];
      const checkedValues = checkboxGroup
        .filter((checkbox) => checkbox.checked).map((checkbox) => checkbox.value);

      if (checkedValues.length === 1) {
        // Si solo hay un checkbox marcado, establecer el valor correspondiente en formData
        formData[name] = checkedValues[0];
      }
    });

    const propsKeysForm = Object.keys(formData);
    const propsValuesForm = Object.values(formData);

    const cDict = {};

    propsKeysForm.forEach((key, i) => {
      cDict[key] = propsValuesForm[i];
    });
    return cDict;
  }

  destroy() {
    if (this.authManager_) this.authManager_.destroy();
    if (this.geopackageLayout_) this.geopackageLayout_.destroy();
    this.getImpl().destroy();
  }

  // CODSI
  addEventCODSI() {
    // Elements
    this.codsiButton = document.querySelector(CODSI_BTN);
    this.codsiFilterButton = document.querySelector(CODSI_FILTER);
    this.codsiSearchInput = document.querySelector(CODSI_SEARCH);
    this.codsiCleanButton = document.querySelector(CODSI_CLEAN);

    if (this.codsiButton !== null) {
      this.codsiButton.addEventListener('click', (e) => this.showCODSI(e));
      this.codsiButton.addEventListener('keydown', (e) => (e.keyCode === 13) && this.showCODSI(e));
      this.codsiFilterButton.addEventListener('click', (e) => {
        this.loadCODSIResults(this.select_codsi);
      });

      this.codsiFilterButton.addEventListener('keydown', (e) => (e.keyCode === 13) && this.loadCODSIResults(this.select_codsi));

      this.codsiSearchInput.addEventListener('keypress', (e) => {
        if (e.keyCode === 13) {
          this.loadCODSIResults(this.select_codsi);
        }
      });

      this.codsiCleanButton.addEventListener('click', (e) => {
        this.codsiSearchInput.value = '';
        this.loadCODSIResults(this.select_codsi);
      });
    }
  }

  loadCODSIResults(pageNumber) {
    const DATA_SUMMARY = '@count';

    const url = this.generateUrlCODSI(pageNumber);
    // IDEE.proxy(this.useProxy);
    IDEE.remote.get(url).then((response) => {
      const data = JSON.parse(response.text);
      const total = data.summary[DATA_SUMMARY];

      const results = this.getResultCODSI(data);

      this.renderCODSIResults(results);
      this.renderCODSIPagination(pageNumber, total);
    }).catch((err) => {
      IDEE.dialog.error(getValue('exception.codsi'), undefined, this.order);
    });
    // IDEE.proxy(this.statusProxy);
  }

  getResultCODSI(data) {
    const results = [];
    if (data.metadata !== undefined) {
      data.metadata.forEach((m) => {
        const links = this.getLinksCODSIResults(m);
        if (links.length > 0) {
          results.push({
            title: m.title || m.defaultTitle,
            url: links[0].split('?')[0],
          });
        }
      });
    }
    return results;
  }

  generateUrlCODSI(pageNumber) {
    const query = this.codsiSearchInput.value.trim();

    const start = 1 + ((pageNumber - 1) * CODSI_PAGESIZE);
    const end = pageNumber * CODSI_PAGESIZE;

    let url = CODSI_CATALOG.split('*1').join(`${start}`).split('*2').join(`${end}`);
    if (query !== '') {
      url += `&any=${encodeURIComponent(query)}`;
    }
    return url;
  }

  getLinksCODSIResults(data) {
    let links = [];
    if (Array.isArray(data.link)) {
      data.link.forEach((l) => {
        links = links.concat(this.formatLinksCODSIResults(l));
      });
    } else {
      links = links.concat(this.formatLinksCODSIResults(data.link));
    }
    return links;
  }

  formatLinksCODSIResults(link) {
    let parts = [];
    if (link.indexOf('||') > -1) {
      parts = link.split('||').filter((part) => {
        return part.indexOf('http://') > -1 || part.indexOf('https://') > -1;
      });
    } else if (link.indexOf('|') > -1) {
      parts = link.split('|').filter((part) => {
        return part.indexOf('http://') > -1 || part.indexOf('https://') > -1;
      });
    }
    return parts;
  }

  renderCODSIResults(results) {
    // IDs
    const CODSI_RESULTS = '#m-layerswitcher-addservices-codsi-results';

    // Elements
    this.codsiResults = document.querySelector(CODSI_RESULTS);

    this.codsiResults.innerHTML = '';

    if (results.length > 0) {
      const resultsElement = results.map((r) => this.createElementCODSIResults(r));
      resultsElement.forEach((r) => this.codsiResults.appendChild(r));
    } else {
      this.codsiResults.innerHTML = `<div class="codsi-no-results">${getValue('exception.codsi_no_results')}</div>`;
    }
  }

  createElementCODSIResults({ url, title }) {
    const CLASS_SPAN = 'm-layerswitcher-codsi-result';
    const ATTRIBUTE_DATA_URL = 'data-link';

    // create tr and td elements
    const tr = document.createElement('tr');
    const td = document.createElement('td');

    const span = document.createElement('span');
    span.setAttribute('tabindex', '0');
    span.setAttribute('class', CLASS_SPAN);
    span.setAttribute(ATTRIBUTE_DATA_URL, url);
    span.textContent = title;

    span.addEventListener('click', (evt) => {
      document.querySelector(SEARCH_INPUT).value = url;

      this.filterName = undefined;
      this.readCapabilities(evt);
    });

    td.appendChild(span);
    tr.appendChild(td);

    return tr;
  }

  paginationCODSI() {
    const container = document.querySelector('#m-layerswitcher-addservices-codsi-pagination');
    // create button element
    const buttonNext = document.createElement('button');
    buttonNext.setAttribute('type', 'button');
    buttonNext.classList.add('m-layerswitcher-addservices-pagination-btn');
    buttonNext.id = 'nextCODSI';
    buttonNext.innerHTML = '...';

    buttonNext.addEventListener('click', (e) => {
      SHOW_BUTTON.forEach((b, i) => {
        SHOW_BUTTON[i] = b + SHOW_BUTTON.length;
      });
      this.showButtonPaginationCODSI(container, SHOW_BUTTON);
    });

    const buttonBack = document.createElement('button');
    buttonBack.setAttribute('type', 'button');
    buttonBack.id = 'backCODSI';
    buttonBack.classList.add('m-layerswitcher-addservices-pagination-btn');
    buttonBack.innerHTML = '...';

    buttonBack.addEventListener('click', (e) => {
      SHOW_BUTTON.forEach((b, i) => {
        SHOW_BUTTON[i] = b - SHOW_BUTTON.length;
      });
      this.showButtonPaginationCODSI(container, SHOW_BUTTON);
    });

    // Add buttons delante y detrar container
    container.insertBefore(buttonBack, container.firstChild);
    container.appendChild(buttonNext);

    this.showButtonPaginationCODSI(container, SHOW_BUTTON);
  }

  showButtonPaginationCODSI(container, showButton) {
    const buttons = container.querySelectorAll('button');
    buttons.forEach((b, i) => {
      if (showButton.indexOf(i) > -1) {
        buttons[i].style.display = 'inline-block';
      } else if (b.id !== 'nextCODSI' && b.id !== 'backCODSI') {
        buttons[i].style.display = 'none';
      }

      // add disable element
      if (i === this.select_codsi) {
        buttons[i].setAttribute('disabled', 'disabled');
      } else {
        // remove disable element
        buttons[i].removeAttribute('disabled');
      }
    });

    if (showButton.indexOf(1) > -1) {
      document.querySelector('#backCODSI').style.display = 'none';
    } else {
      document.querySelector('#backCODSI').style.display = 'inline-block';
    }
    if (showButton.indexOf(buttons.length - 1) > -1) {
      document.querySelector('#nextCODSI').style.display = 'none';
    } else {
      document.querySelector('#nextCODSI').style.display = 'inline-block';
    }
  }

  renderCODSIPagination(pageNumber, total) {
    document.querySelector('#m-layerswitcher-addservices-codsi-pagination').innerHTML = '';
    if (total > 0) {
      const numPages = Math.ceil(total / CODSI_PAGESIZE);
      let buttons = '';
      for (let i = 1; i <= numPages; i += 1) {
        if (i === pageNumber) {
          buttons += `<button type="button" tabindex="0" class="m-layerswitcher-addservices-pagination-btn" disabled>${i}</button>`;
        } else {
          buttons += `<button type="button" tabindex="0" class="m-layerswitcher-addservices-pagination-btn">${i}</button>`;
        }
      }

      document.querySelector('#m-layerswitcher-addservices-codsi-pagination').innerHTML = buttons;
      document.querySelectorAll('#m-layerswitcher-addservices-codsi-pagination button').forEach((elem, index) => {
        elem.addEventListener('click', () => {
          this.select_codsi = index + 1;
          this.loadCODSIResults(index + 1);
        });
      });
    }
    this.paginationCODSI();
  }

  showCODSI() {
    document.querySelector(ADDSERVICES_RESULTS).innerHTML = '';
    document.querySelector(LAYERS_CONTAINER).innerHTML = '';
    this.hideOGCModeSelector_();
    IDEE.dialog.removeActions(INFO_DIALOG);
    document.querySelector(CODSI).style.display = 'block';
    document.querySelector(ADDSERVICES_SUGGESTIONS).style.display = 'none';

    if (document.querySelector('#m-layerswitcher-ogcCContainer') !== null) {
      document.querySelector('#m-layerswitcher-ogcCContainer').style.display = 'none';
    }
    this.loadCODSIResults(this.select_codsi);
  }

  normalizeWFSNamespace_(xml) {
    const taggedElements = ['FeatureTypeList', 'FeatureType', 'Name', 'Title'];

    return taggedElements.reduce((normalizedXml, tagName) => normalizedXml
      .replace(new RegExp(`<wfs:${tagName}(\\s|>)`, 'g'), `<${tagName}$1`)
      .replace(new RegExp(`</wfs:${tagName}>`, 'g'), `</${tagName}>`), xml);
  }

  accessibilityTab(html) {
    html.querySelectorAll('[tabindex="0"]').forEach((el) => el.setAttribute('tabindex', this.order));
  }

  /**
   * This function compares controls
   *
   * @public
   * @function
   * @param {IDEE.Control} control to compare
   * @api
   */
  equals(control) {
    return control instanceof LayerswitcherControl;
  }
}
