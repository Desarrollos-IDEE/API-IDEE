/* eslint-disable operator-linebreak */
/**
 * @module IDEE/control/IncicartoControl
 */

import Sortable from 'sortablejs';
import IncicartoImplControl from 'impl/incicartocontrol';
import template from 'templates/incicarto';
import modaladvance from 'templates/modaladvance';
import modalsimple from 'templates/modalsimple';
import layersTemplate from 'templates/layers';
import drawingTemplate from 'templates/drawing';
import downloadingTemplate from 'templates/downloading';
import uploadingTemplate from 'templates/uploading';
import changeNameTemplate from 'templates/changename';
import selectWFSTemplate from 'templates/selectwfs';
import shpWrite from 'shp-write';
import tokml from 'tokml';
import togpx from 'togpx';
import * as shp from 'shpjs';
import { getValue } from './i18n/language';
// import { timesSeries } from 'async';

const formatNumber = (x) => {
  const num = Math.round(x * 100) / 100;
  return num.toString().replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
};

const POINTS = [1, 15];
const LINES = [10, 15];
const LINE_POINTS = [1, 15, 20, 15];

const HOSTNAME = ['componentes-beta.idee.es', 'componentes.idee.es'];
const PATH_NAME = 'api-idee';
const CONTROLS = [
  'scale',
  'scaleline',
  'panzoombar',
  'panzoom',
  'location',
  'getfeatureinfo',
  'rotate',
  'backgroundlayers',
];

export default class IncicartoControl extends IDEE.Control {
  /**
   * @classdesc
   * Main constructor of the class. Creates a PluginControl
   * control
   *
   * @constructor
   * @extends {IDEE.Control}
   * @api stable
   */
  constructor(options) {
    if (IDEE.utils.isUndefined(IncicartoImplControl)
      || (IDEE.utils.isObject(IncicartoImplControl)
        && IDEE.utils.isNullOrEmpty(Object.keys(IncicartoImplControl)))) {
      IDEE.exception(getValue('exception.impl'));
    }

    const impl = new IncicartoImplControl();
    super('Incicarto', impl);

    // facade control goes to impl as reference param
    impl.facadeControl = this;

    /**
     * Selected API-IDEE feature
     * @private
     * @type {IDEE.feature}
     */
    this.feature = undefined;

    /**
     * Feature that is drawn on selection layer around this.feature
     * to emphasize it.
     * @private
     * @type {IDEE.feature}
     */
    this.emphasis = undefined;

    /**
     * Current geometry type selected for drawing.
     * @private
     * @type {String}
     */
    this.geometry = undefined; // Point, LineString, Polygon

    /**
     * Template that expands drawing tools with color and thickness options.
     * @private
     * @type {String}
     */
    this.drawingTools = undefined;

    /**
     * Template with uploading format options.
     * @private
     * @type {String}
     */
    this.uploadingTemplate = undefined;

    /**
     * Current color for drawing features.
     * @private
     * @type {String}
     */
    this.currentColor = undefined;

    /**
     * Current line thickness (or circle radius) for drawing features.
     * @private
     * @type {Number}
     */
    this.currentThickness = undefined;

    /**
     * Current line dash for drawing linestring features.
     * @private
     * @type {Number}
     */
    this.currentLineDash = undefined;

    /**
     * SRS of the input coordinates.
     * @private
     * @type {String}
     */
    this.srs = 'EPSG:4258';

    /**
     * Saves drawing layer ( __ draw__) from API-IDEE.
     * @private
     * @type {*} - API-IDEE layer
     */
    this.drawLayer = undefined;

    /**
     * File to upload.
     * @private
     * @type {*}
     */
    this.file_ = null;

    /**
     * API-IDEE layer where a square will be drawn around selected feature.
     * @private
     * @type {*}
     */
    this.selectionLayer = new IDEE.layer.Vector({
      extract: false,
      name: 'selectLayer',
      source: this.getImpl().newVectorSource(true),
    }, { displayInLayerSwitcher: false });

    this.html = null;

    this.isEditionActive = false;

    this.isDrawingActive = false;

    this.isDownloadActive = false;

    this.pluginOpened = false;

    this.interfazmode = options.interfazmode;

    this.prefixSubject = options.prefixSubject;

    this.profileGraphs_ = options.profileGraphs;

    this.buzones = options.buzones;

    this.errThemes = options.errThemes;
    this.errTypes = options.errTypes;
    this.errProducts = options.errProducts;

    this.themes = options.themes;
    this.errors = options.errors;
    this.products = options.products;
    this.geometryIncidence = null;
    this.geometryIncidenceX = 0;
    this.geometryIncidenceY = 0;

    this.documentRead_ = document.createElement('img');
    this.canvas_ = document.createElement('canvas');
  }

  /**
   * This function creates the view
   *
   * @public
   * @function
   * @param {IDEE.Map} map to add the control
   * @api stable
   */
  createView(map) {
    this.map = map;
    return new Promise((success, fail) => {
      const optionsTemplate = {
        jsonp: true,
        vars: {
          translations: {
            hide_methods: getValue('hide_methods'),
            method_1: getValue('method_1'),
            method_2: getValue('method_2'),
            method1_step1: getValue('method1_step1'),
            method1_step2: getValue('method1_step2'),
            method1_step3: getValue('method1_step3'),
            method2_step1: getValue('method2_step1'),
            method2_step2: getValue('method2_step2'),
            add_point_layer: getValue('add_point_layer'),
            add_line_layer: getValue('add_line_layer'),
            add_poly_layer: getValue('add_poly_layer'),
            add_wfs_layer: getValue('add_wfs_layer'),
            load_layer: getValue('load_layer'),

          },
          themes: [],
          errors: {},
          products: {},
        },
      };

      if (this.themes.length >= 1) {
        optionsTemplate.vars.themes = this.themes;
      }
      if (this.errors.length >= 1) {
        optionsTemplate.vars.errors = this.errors;
      }
      if (this.products.length >= 1) {
        optionsTemplate.vars.products = this.products;
      }

      const html = IDEE.template.compileSync(template, optionsTemplate);
      this.html = html;
      this.renderLayers();
      success(html);
      this.addEvents(html);
      this.createDrawingTemplate();
      this.createUploadingTemplate();
      this.map.addLayers(this.selectionLayer);
    });
  }

  toogleActivate() {
    if (this.pluginOpened) {
      this.pluginOpened = false;
    } else {
      this.pluginOpened = true;
    }
  }

  renderLayers() {
    const filtered = this.map.getLayers().filter((layer) => {
      return ['kml', 'kmz', 'geojson', 'wfs', 'vector', 'dataidee'].indexOf(layer.type.toLowerCase()) > -1
        && layer.name !== undefined && layer.name !== 'selectLayer' && layer.name !== '__draw__' && layer.name !== 'coordinateresult'
        && layer.name !== 'searchresult' && layer.name.indexOf('Coordenadas centro ') === -1 && layer.name !== 'infocoordinatesLayerFeatures';
    });

    const zoneLayers = this.map.controlAttributions?.getImplementationLayers?.() ?? [];
    const layers = [];
    filtered.forEach((layer) => {
      if (!zoneLayers.includes(layer)
        && !(['kml', 'kmz'].includes(layer.type.toLowerCase()) && layer.name.toLowerCase() === 'attributions')) {
        const newLayer = layer;
        const geometry = !IDEE.utils.isNullOrEmpty(layer.geometry)
          ? layer.geometry
          : layer.getGeometryType();
        if (!IDEE.utils.isNullOrEmpty(geometry) && geometry.toLowerCase().indexOf('point') > -1) {
          newLayer.point = true;
        } else if (!IDEE.utils.isNullOrEmpty(geometry) && geometry.toLowerCase().indexOf('polygon') > -1) {
          newLayer.polygon = true;
        } else if (!IDEE.utils.isNullOrEmpty(geometry) && geometry.toLowerCase().indexOf('line') > -1) {
          newLayer.line = true;
        }

        if (newLayer.point || newLayer.polygon || newLayer.line) {
          if (newLayer.legend === undefined) {
            newLayer.legend = newLayer.name;
          }

          newLayer.visible = layer.isVisible();
          layers.push(newLayer);
        }
      }
    });

    const html = IDEE.template.compileSync(layersTemplate, {
      jsonp: true,
      vars: {
        layers,
        translations: {
          point_layer: getValue('point_layer'),
          line_layer: getValue('line_layer'),
          poly_layer: getValue('poly_layer'),
          show_hide: getValue('show_hide'),
          add_geom: getValue('add_geom'),
          edit_geom: getValue('edit_geom'),
          edit_geom_line: getValue('edit_geom_line'),
          layer_zoom: getValue('layer_zoom'),
          download_layer: getValue('download_layer'),
          notify_err: getValue('notify_err'),
          delete_layer: getValue('delete_layer'),
          change_name: getValue('change_name'),
          reload_from_view: getValue('reload_from_view'),
        },
      },
    });

    const container = this.html.querySelector('.m-incicarto-layers-container');
    container.innerHTML = '';
    if (layers.length > 0) {
      container.appendChild(html);
      html.addEventListener('click', this.clickLayer.bind(this), false);
      const layerList = this.html.querySelector('#m-incicarto-list');
      Sortable.create(layerList, {
        animation: 150,
        ghostClass: 'm-incicarto-gray-shadow',
        onEnd: (evt) => {
          const from = evt.from;
          let maxZIndex = Math.max(...(layers.map((l) => {
            return l.getZIndex();
          })));

          from.querySelectorAll('li.m-incicarto-layer').forEach((elem) => {
            const name = elem.getAttribute('name');
            const url = elem.getAttribute('url');
            const filtered2 = layers.filter((layer) => {
              return layer.name === name && (layer.url === url || url === '');
            });

            if (filtered2.length > 0) {
              filtered2[0].setZIndex(maxZIndex);
              maxZIndex -= 1;
            }
          });
        },
      });
    }
  }

  getMaxZIndex() {
    const filterLayers = this.map.getLayers().filter((layer) => layer.name !== '__draw__');

    const maxZIndex = Math.max(...(filterLayers.map((l) => {
      return l.getZIndex();
    })));
    return maxZIndex;
  }

  /**
   * Creates drawing options template.
   * @public
   * @function
   * @api
   */
  createDrawingTemplate() {
    this.drawingTools = IDEE.template.compileSync(drawingTemplate, {
      jsonp: true,
      vars: {
        translations: {
          color: getValue('color'),
          thickness: getValue('thickness'),
          line: getValue('line'),
          delete_geom: getValue('delete_geom'),
          query_profile: getValue('query_profile'),
          collapse: getValue('collapse'),
        },
      },
    });
    this.currentColor = this.drawingTools.querySelector('#colorSelector').value;
    this.currentThickness = this.drawingTools.querySelector('#thicknessSelector').value;
    this.drawingTools.querySelector('.collapsor').addEventListener('click', (e) => this.toogleCollapse(e));
    this.drawingTools.querySelector('#colorSelector').addEventListener('change', (e) => this.styleChange(e));
    this.drawingTools.querySelector('#thicknessSelector').addEventListener('change', (e) => this.styleChange(e));
    this.drawingTools.querySelector('button.m-incicarto-layer-delete-feature').addEventListener('click', () => this.deleteSingleFeature());
    this.drawingTools.querySelector('button.m-incicarto-layer-profile').addEventListener('click', () => this.getProfile());
    this.drawingTools.querySelector('button').style.display = 'none';

    const strokeOptionsContainer = this.drawingTools.querySelector('.stroke-options');
    const strokeOptionDefault = strokeOptionsContainer.querySelector('.stroke-option-default');
    const strokeOptions = strokeOptionsContainer.querySelectorAll('.stroke-option');

    const defaultOption = strokeOptionsContainer.querySelector('.stroke-option.active');
    // eslint-disable-next-line no-nested-ternary
    strokeOptionDefault.className = `stroke-option-default ${defaultOption.classList.contains('stroke-continuous') ? 'stroke-continuous' : defaultOption.classList.contains('stroke-dots') ? 'stroke-dots' : defaultOption.classList.contains('stroke-lines') ? 'stroke-lines' : 'stroke-dots-lines'}`;
    strokeOptionDefault.setAttribute('data-value', defaultOption.getAttribute('data-value'));

    strokeOptionDefault.addEventListener('click', (e) => {
      strokeOptionsContainer.classList.toggle('active');
    });

    strokeOptions.forEach((option) => {
      option.addEventListener('click', (e) => {
        strokeOptions.forEach((opt) => opt.classList.remove('active'));
        option.classList.add('active');
        const value = option.getAttribute('data-value');
        // eslint-disable-next-line no-nested-ternary
        const strokeClass = option.classList.contains('stroke-continuous') ? 'stroke-continuous' :
          // eslint-disable-next-line no-nested-ternary
          option.classList.contains('stroke-dots') ? 'stroke-dots' :
            option.classList.contains('stroke-lines') ? 'stroke-lines' :
              'stroke-dots-lines';
        strokeOptionDefault.className = `stroke-option-default ${strokeClass}`;
        strokeOptionDefault.setAttribute('data-value', value);

        if (value === 'continuous') {
          this.currentLineDash = undefined;
        } else if (value === 'dots-lines') {
          this.currentLineDash = LINE_POINTS;
        } else if (value === 'lines') {
          this.currentLineDash = LINES;
        } else if (value === 'dots') {
          this.currentLineDash = POINTS;
        }

        if (strokeOptionsContainer.classList.contains('active')) {
          strokeOptionsContainer.classList.remove('active');
        } else {
          strokeOptionsContainer.classList.add('active');
        }
        this.styleChange(e);
      });
    });
  }

  toogleCollapse(e) {
    const elem = document.querySelector('#drawingtools .drawingToolsContainer');

    const collapsor = document.querySelector('#drawingtools .collapsor');
    const span = collapsor?.querySelector('span');
    const svg = collapsor?.querySelector('svg');

    if (elem) {
      if (elem.style.display !== 'none') {
        elem.style.display = 'none';
        const cond = this.drawLayer.getGeometryType() !== null && this.drawLayer.getGeometryType().toLowerCase() === 'linestring';

        const text = (cond || (this.drawLayer.geometry && this.drawLayer.geometry.toLowerCase() === 'linestring'))
          ? getValue('symbology_profile')
          : getValue('symbology');

        if (span) span.innerHTML = text;
        if (svg) svg.style.transform = '';
      } else {
        elem.style.display = 'block';
        if (span) span.innerHTML = getValue('collapse');
        if (svg) svg.style.transform = 'rotate(180deg)';
      }
    }
  }

  /**
   * Creates upload options template.
   *
   * @public
   * @function
   * @api
   */
  createUploadingTemplate() {
    const accept = '.kmz, .kml, .zip, .gpx, .geojson, .gml';
    this.uploadingTemplate = IDEE.template.compileSync(uploadingTemplate, {
      jsonp: true,
      vars: {
        accept,
        translations: {
          accepted: getValue('accepted'),
          select_file: getValue('select_file'),
        },
      },
    });
    const inputFile = this.uploadingTemplate.querySelector('#incicarto-uploading>input');
    inputFile.addEventListener('change', (evt) => this.changeFile(evt, inputFile.files[0]));
    const fileButton = this.uploadingTemplate.querySelector('#incicarto-uploading > button');
    fileButton.addEventListener('click', () => inputFile.click());
  }

  /**
   * Adds event listeners to geometry buttons.
   * @public
   * @function
   * @api
   * @param {String} html - Geometry buttons template.
   */
  addEvents(html) {
    html.querySelector('#incicarto-add-point').addEventListener('click', this.addNewLayer.bind(this, 'Point'));
    html.querySelector('#incicarto-add-line').addEventListener('click', this.addNewLayer.bind(this, 'LineString'));
    html.querySelector('#incicarto-add-poly').addEventListener('click', this.addNewLayer.bind(this, 'Polygon'));
    html.querySelector('#incicarto-upload').addEventListener('click', () => this.openUploadOptions());
    html.querySelector('#incicarto-hide').addEventListener('click', () => this.hideMethods());
    this.addDragDropEvents();
  }

  /**
   * Genera la versión avanzada del formulario de Incidencias con conexión a INCIGEO
   */
  activateModalAdvanced() {
    const optionsModal = {
      jsonp: true,
      // La compilación de la plantilla devuelve una cadena cuando parseToHtml = false
      parseToHtml: false,
      vars: {
        translations: {
          headtext1: 'Descripción de la incidencia',
          headtext2: 'Enviar por correo electrónico',
          btntext1: 'Enviar e-mail',
        },
        mails: {},
        themes: {},
        errors: {},
        products: {},
      },
    };

    if (this.buzones.length >= 1) {
      optionsModal.vars.mails = this.buzones;
    }
    if (this.themes.length >= 1) {
      optionsModal.vars.themes = this.themes;
    }

    if (this.errors.length >= 1) {
      optionsModal.vars.errors = this.errors;
    }

    if (this.products.length >= 1) {
      optionsModal.vars.products = this.products;
    }

    const dialog = IDEE.template.compileSync(modaladvance, optionsModal);
    IDEE.dialog.info(dialog, 'Enviar notificación de incidencia en cartografía');

    setTimeout(() => {
      document.querySelector('#m-plugin-incicarto-send-email').addEventListener('click', (e) => {
        const destinataryContainer = document.querySelector('#email-to');
        const destinatary = destinataryContainer.options[destinataryContainer.selectedIndex].value;
        const mailtoComposed = this.composeMailtoSend(destinatary);
        if (mailtoComposed === false) {
          // eslint-disable-next-line no-console
          console.error('El mail no ha sido validado');
          return;
        }

        document.querySelector('#m-plugin-incicarto-send-email').disabled = true;
        this.showMessageInModalAdvanced(getValue('email_correct'), 'okmessage');
        document.querySelector('#m-plugin-incicarto-send-email').disabled = true;
      });

      document.getElementById('fileUpload').onchange = function updateUploadLabel() {
        let fileName = 'Adjuntar fichero &hellip;';
        if (this.files) {
          if (this.files.length > 1) {
            fileName = (this.getAttribute('data-multiple-caption') || '').replace('{count}', this.files.length);
          } else if (this.files.length === 1) {
            fileName = this.value;
          }
        }

        document.getElementById('infoUpload').innerHTML = fileName;
      };

      // Para configurar la apariencia del botón Cerrar del modal
      const button = document.querySelector('div.m-dialog.info div.m-button > button');
      button.innerHTML = getValue('close');
    }, 10);
  }

  /**
   * Genera la versión sencilla del formulario de Incidencias
   */
  activateModalSimple() {
    const optionsModal = {
      jsonp: true,
      // La compilación de la plantilla devuelve una cadena cuando parseToHtml = false
      parseToHtml: false,
      vars: {
        translations: {
          headtext1: 'Descripción de la incidencia',
          btntext1: 'Enviar e-mail',
        },
        themes: {},
        errors: {},
        products: {},
      },
    };

    if (this.themes.length >= 1) {
      optionsModal.vars.themes = this.themes;
    }

    const dialog = IDEE.template.compileSync(modalsimple, optionsModal);
    IDEE.dialog.info(dialog, 'Enviar notificación de incidencia en cartografía');
    setTimeout(() => {
      document.querySelector('#m-plugin-incicarto-simple-send-email').addEventListener('click', (e) => {
        const mailtoComposed = this.composeMailtoSendByPasarela((event) => {
          const response = JSON.parse(event.target.response);
          if (response.message.indexOf('file too big') > -1 || response.message.indexOf('Message size exceeds') > -1) {
            document.querySelector('#m-plugin-incicarto-simple-send-email').disabled = false;
            this.showMessageInModalAdvanced(getValue('exception.error_email_size'), 'nakmessage');
          } else if (response.message.indexOf('Error:') > -1) {
            document.querySelector('#m-plugin-incicarto-simple-send-email').disabled = false;
            this.showMessageInModalAdvanced(getValue('exception.error_email'), 'nakmessage');
          } else if (response.message.indexOf('IOException while sending message') > -1) {
            document.querySelector('#m-plugin-incicarto-simple-send-email').disabled = false;
            this.showMessageInModalAdvanced(getValue('exception.error_email_exception'), 'nakmessage');
          } else if (response.message.indexOf('Email enviado correctamente') > -1) {
            this.showMessageInModalAdvanced(getValue('email_correct'), 'okmessage');
          }
        });

        if (mailtoComposed === false) {
          // eslint-disable-next-line no-console
          console.error('El mail no ha sido validado');
          // return;
        }
      });

      document.getElementById('fileUpload').onchange = function updateUploadLabel() {
        let fileName = 'Adjuntar fichero &hellip;';
        if (this.files) {
          if (this.files.length > 1) {
            fileName = (this.getAttribute('data-multiple-caption') || '').replace('{count}', this.files.length);
          } else if (this.files.length === 1) {
            fileName = this.value;
          }
        }

        document.getElementById('infoUpload').innerHTML = fileName;
      };

      // Para configurar la apariencia del botón Cerrar del modal
      const button = document.querySelector('div.m-dialog.info div.m-button > button');
      button.innerHTML = getValue('close');
    }, 10);
  }

  /**
   *
   * @param {*} messageText
   * @param {String} classHTML Nombre de la clase para asignar estilo: okmessage, nakmessage
   */
  showMessageInModalAdvanced(messageText, classHTML) {
    this.resetMessageInModalAdvanced();
    document.querySelector('#result-notification').innerHTML = messageText;
    document.querySelector('#result-notification').classList.add(classHTML);
  }

  /**
   * Limpia el cuadro para mensajes en el modal
   */
  resetMessageInModalAdvanced() {
    document.querySelector('#result-notification').innerHTML = '';
    document.querySelector('#result-notification').classList.remove('okmessage');
    document.querySelector('#result-notification').classList.remove('nakmessage');
  }

  /**
   * Valida los datos marcados por el usuario
   *
   * @returns
   */
  validateIncidenciaMessageInModalAdvanced() {
    // NO OBTENIA EL PRIMER VALOR, SE DEJA COMENTADO
    // const themeMetadataContainer = document.querySelector("#theme-select");
    const errorMetadataContainer = document.querySelector('#error-select');
    const productMetadataContainer = document.querySelector('#product-select');
    // if (this.errThemes.mandatory === true && themeMetadataContainer.selectedIndex === 0) {
    //   this.showMessageInModalAdvanced("Clasifique el error con un tema", "nakmessage");
    //   return false;
    // } else
    if (this.errTypes.mandatory === true && errorMetadataContainer.selectedIndex === 0) {
      this.showMessageInModalAdvanced('Clasifique el error con un tipo', 'nakmessage');
      return false;
    }
    if (this.errProducts.mandatory === true
      && productMetadataContainer.selectedIndex === 0) {
      this.showMessageInModalAdvanced('Clasifique el error con un producto', 'nakmessage');
      return false;
    }

    return true;
  }

  /**
   * Compone el mensaje para el correo enviado por el interfaz Modal Advanced
   *
   * @param {*} destinatary
   * @returns
   */
  composeMailtoSend(destinatary) {
    const themeMetadataContainer = document.querySelector('#theme-select');
    const errorMetadataContainer = document.querySelector('#error-select');
    const productMetadataContainer = document.querySelector('#product-select');

    if (this.validateIncidenciaMessageInModalAdvanced() === false) {
      return false;
    }

    const error = errorMetadataContainer.options[errorMetadataContainer.selectedIndex].value;
    const product = productMetadataContainer.options[productMetadataContainer.selectedIndex].value;
    const theme = themeMetadataContainer.selectedOptions[0].innerText;

    const currentDate = new Date();

    // Obtener los componentes de la fecha
    const year = currentDate.getFullYear();
    const month = `${(currentDate.getMonth() + 1).toString().padStart(2, '0')}`;
    const day = `${currentDate.getDate().toString().padStart(2, '0')}`;
    const hours = `${currentDate.getHours().toString().padStart(2, '0')}`;
    const mins = `${currentDate.getMinutes().toString().padStart(2, '0')}`;
    const segs = `${currentDate.getSeconds().toString().padStart(2, '0')}`;

    // Formatear la fecha según el formato AAAA/MM/DD hh:mm:ss
    const dateFormat = `${year}/${month}/${day} ${hours}:${mins}:${segs}`;

    const emailSubject = `Incidencia Cartografía - ${theme} - ${dateFormat}`;

    const propiedadesIncidencia = this.createContentEmail(emailSubject, theme, destinatary);

    this.geometryIncidenceJSON = JSON.parse(this.geometryIncidence);
    if (this.geometryIncidenceJSON.features.length > 0) {
      this.geometryIncidenceJSON.features[0].properties = propiedadesIncidencia;
    }

    const emailBody = {
      'description': propiedadesIncidencia.errDescripcion,
      'theme': theme,
      'error': error,
      'product': product,
      'features': this.geometryIncidenceJSON.features,
    };

    const emailForm = document.querySelector('#m-plugin-incicarto-email-form');
    emailForm.action = `${IDEE.config.API_IDEE_URL}api/email`;
    document.querySelector('#m-plugin-incicarto-email-subject').value = emailSubject;
    document.querySelector('#m-plugin-incicarto-email-mailto').value = destinatary;
    document.querySelector('#m-plugin-incicarto-email-sendergeometry').value = JSON.stringify(this.geometryIncidenceJSON);
    document.querySelector('#m-plugin-incicarto-email-shareURL').value = propiedadesIncidencia.URL;
    document.querySelector('#m-plugin-incicarto-email-apiURL').value = propiedadesIncidencia.API_URL;
    document.querySelector('#m-plugin-incicarto-email-body').value = JSON.stringify(emailBody, null, '\t');
    const inputFile = document.querySelector('#fileUpload');
    if (inputFile && inputFile.files.length > 0) {
      const inputFileForm = document.querySelector('#fileUploadForm');
      inputFileForm.files = inputFile.files;
    }
    emailForm.submit();

    // return 'mailto:' + destinatary + '?subject=' + emailSubject
    // + '&body=' + JSON.stringify(emailBody, null, '\t');
    return true;
  }

  createContentEmail(emailSubject, theme, destinatary = this.themes
    .find((item) => `${item.idTheme}` === `${theme}`).emailTheme) {
    const emailName = document.querySelector('#person-notify').value;
    const emailUser = document.querySelector('#email-notify').value;
    const errDescription = document.querySelector('#err-description').value;

    let url = window.location.href;
    let apiUrl = IDEE.config.API_IDEE_URL;
    let onlyURL = false;

    const { x, y } = this.map.getCenter();
    const center = `center=${x},${y}`;
    const zoom = `&zoom=${this.map.getZoom()}`;
    const srs = `&srs=${this.map.getProjection().code}`;
    const bgColorContainer = this.map.getBGColorContainer();
    const stringBgColor = bgColorContainer !== '' ? `&bgcolorcontainer=${encodeURIComponent(bgColorContainer)}` : '';
    const layers = `&layers=${this.getLayersInLayerswitcher().toString()}`;
    const controls = (this.getControlsFormat()) ? `&controls=${this.getControlsFormat()}` : '';
    const plugin = (this.getPlugins()) ? `&${this.getPlugins()}` : '';

    // File
    // URL del visor - centro, zoom, srs, todas las capas.
    // URL de la API - centro, zoom, srs, todas las capas.
    if (url.startsWith('file:///')) {
      const index = url.lastIndexOf('/');
      url = `file://${url.substring(index)}`;
    }

    // API
    // IDEE.config.MAP_VIWER_LAYERS
    // URL de la API - centro, zoom, srs, todas las capas, plugin y controles
    if (HOSTNAME.includes(window.location.hostname) && window.location.pathname
      .includes(PATH_NAME)) {
      onlyURL = true;
      url = url.split('?')[0];
      apiUrl += `?${center}${zoom}${stringBgColor}${srs}${layers}${controls}${plugin}`;
    } else {
      // Visor
      // URL del visor - centro, zoom, srs, todas las capas.
      // URL de la API - centro, zoom, srs, todas las capas.
      url = url.split('?')[0];
      url += `?${center}${zoom}${stringBgColor}${srs}${layers}`;
      apiUrl += `?${center}${zoom}${stringBgColor}${srs}${layers}`;
    }

    if (url.indexOf('.jsp') > -1) {
      url = '';
      onlyURL = true;
    }

    return {
      'email_subject': emailSubject,
      'theme': theme,
      'destinatary': destinatary,
      'emailName': emailName,
      'emailUser': emailUser,
      'errDescripcion': errDescription,
      'URL': (onlyURL) ? '' : encodeURI(url),
      'API_URL': encodeURI(apiUrl),
    };
  }

  /**
   * This method gets the externs layers parameters
   *
   * @public
   * @function
   */
  getLayersInLayerswitcher() {
    const layers = this.map.getLayers().filter((layer) => {
      return (layer.displayInLayerSwitcher === true && layer.isBase === false)
        || layer.isBase === true;
    });

    return layers.map((layer) => this.layerToParam(layer)).filter((param) => param != null);
  }

  /**
   * This function gets the url param from layer
   *
   * @public
   * @function
   */
  layerToParam(layer) {
    let param;
    if (layer.name === 'osm') {
      param = layer.name;
    } else if (layer.type === 'WMS') {
      param = this.getWMS(layer);
    } else if (layer.type === 'WMTS') {
      param = this.getWMTS(layer);
    } else if (layer.type === 'KML' || layer.type === 'KMZ') {
      param = this.getKML(layer);
    } else if (layer.type === 'WFS') {
      param = this.getWFS(layer);
    } else if (layer.type === 'GeoJSON') {
      param = this.getGeoJSON(layer);
    } else if (layer.type === 'Vector') {
      param = this.getVector(layer);
    } else if (layer.type === 'DataIDEE') {
      param = this.getDataIDEE(layer);
    } else if (layer.type === 'TMS') {
      param = this.getTMS(layer);
    }
    return param;
  }

  normalizeString(text) {
    let newText = text.replace(/,/g, '');
    newText = newText.replace(/\*/g, '');
    return newText;
  }

  /**
   * This method gets the geojson url parameter
   *
   * @public
   * @function
   */
  getVector(layer) {
    let source = Object.assign(layer.toGeoJSON());
    source.crs = {
      properties: {
        name: 'EPSG:4326',
      },
      type: 'name',
    };
    source = window.btoa(unescape(encodeURIComponent(JSON.stringify(source))));
    const style = (layer.getStyle()) ? layer.getStyle().serialize() : '';
    return `GeoJSON*${layer.name}*${source}**${style}`;
  }

  /**
   * This method gets the DataIDEE layer parameter. A layer with an access
   * token is sent as a GeoJSON copy of its features, so the token is never
   * shared and the recipient sees the same data.
   *
   * @public
   * @function
   */
  getDataIDEE(layer) {
    const token = typeof layer.getToken === 'function' ? layer.getToken() : undefined;
    if (!IDEE.utils.isNullOrEmpty(token)) {
      return this.getVector(layer);
    }
    const style = (layer.getStyle()) ? layer.getStyle().serialize() : '';
    const bbox = IDEE.utils.isNullOrEmpty(layer.bbox) ? '' : [].concat(layer.bbox).join(';');
    return `DataIDEE*${this.normalizeString(layer.legend || layer.name)}*${layer.url}*${layer.name}*${layer.limit || ''}*${bbox}*${layer.id || ''}*${layer.offset || ''}*${layer.format || ''}*${style}*${layer.extract || ''}`;
  }

  /**
   * This method gets the wms url parameter
   *
   * @public
   * @function
   */
  getWMS(layer) {
    return `WMS*${this.normalizeString(layer.legend || layer.name)}*${layer.url}*${layer.name}*${layer.transparent}*${layer.tiled}*${layer.userMaxExtent || ''}*${layer.version}*${layer.displayInLayerSwitcher}*${layer.isExtractable()}*${layer.isVisible()}`;
  }

  /**
 * This method gets the TMS url parameter
 *
 * @public
 * @function
 */
  getTMS(layer) {
    return `TMS*${this.normalizeString(layer.legend || layer.name)}*${layer.url}*${layer.isVisible()}*${layer.transparent}*${layer.tileGridMaxZoom}*${layer.displayInLayerSwitcher}${layer.legend}`;
  }

  /**
   * This method gets the wfs url parameter
   *
   * @public
   * @function
   */
  getWFS(layer) {
    const style = layer.getStyle().serialize();
    return `WFS*${this.normalizeString(layer.legend || layer.name)}*${layer.url}*${layer.namespace}:${layer.name}:*${layer.geometry || ''}*${layer.ids || ''}*${layer.cql || ''}*${style || ''}`;
  }

  /**
   * This method gets the wmts url parameter
   *
   * @public
   * @function
   */
  getWMTS(layer) {
    const { code } = this.map.getProjection();
    let legend = null;
    try {
      legend = layer.getLegend();
    } catch (err) {
      legend = layer.legend;
    }
    return `WMTS*${layer.url}*${layer.name}*${layer.matrixSet || code}*${this.normalizeString(legend)}*${layer.transparent}*${layer.options.format || 'image/png'}*${layer.displayInLayerSwitcher}*${layer.isExtractable()}*${layer.isVisible()}`;
  }

  /**
   * This methods gets the kml url parameters
   *
   * @public
   * @function
   */
  getKML(layer) {
    // Los archivos locales se comparten como datos, igual que el KML importado.
    if (layer.type === 'KMZ' && /^blob:/i.test(layer.url)) return this.getVector(layer);
    return `${layer.type === 'KMZ' ? 'KMZ' : 'KML'}*${layer.name}*${layer.url}*${layer.extract}*${layer.label}*${layer.isVisible()}`;
  }

  /**
   * This method gets the geojson url parameter
   *
   * @public
   * @function
   */
  getGeoJSON(layer) {
    const source = !IDEE.utils.isUndefined(layer.source)
      ? layer.serialize()
      : encodeURIComponent(layer.url);
    const style = (layer.getStyle()) ? layer.getStyle().serialize() : '';
    return `GeoJSON*${layer.name}*${source}*${layer.extract}*${style}`;
  }

  /**
   * This method gets the plugins url parameter
   */
  getPlugins() {
    return this.map.getPlugins().map((plugin) => {
      let newCurrent = '';
      // if (IDEE.utils.isFunction(plugin.getAPIRestBase64)) {
      //   newCurrent = plugin.getAPIRestBase64();
      // } else
      if (IDEE.utils.isFunction(plugin.getAPIRest)) {
        newCurrent = plugin.getAPIRest();
      }
      return newCurrent;
    }).join('&');
  }

  getControlsFormat() {
    const controls = this.getControls();

    let newControls = controls.filter((c) => {
      return c !== undefined && c.indexOf('backgroundlayers') === -1;
    }).join(',');

    if (newControls.endsWith(',')) {
      newControls = newControls.slice(0, -1);
    }

    if (newControls.indexOf('scale') === -1 || (newControls.indexOf('scale') === newControls.indexOf('scaleline'))) {
      // newControls = newControls.concat(',scale*true');
    }
    return newControls;
  }

  /**
   * This methods gets the controls url parameters
   *
   * @public
   * @function
   */
  getControls() {
    const controls = this.map.getControls().map((control) => control.name);

    const allowedControls = CONTROLS;
    const resolvedControls = controls.filter((control) => allowedControls.includes(control))
      .filter((c) => c !== 'backgroundlayers');
    if (resolvedControls.includes('mouse')) {
      const mouseControl = this.map.getControls().find((c) => c.name === 'mouse');
      const { showProj } = mouseControl.getImpl();
      const index = resolvedControls.indexOf('mouse');
      resolvedControls[index] = showProj === true ? 'mouse*true' : 'mouse';
    }
    if (resolvedControls.includes('scale')) {
      const scaleControl = this.map.getControls().find((c) => c.name === 'scale');
      const { exactScale } = scaleControl.getImpl();
      const index = resolvedControls.indexOf('scale');
      resolvedControls[index] = exactScale === true ? 'scale*true' : 'scale';
    }
    const backgroundlayers = this.map.getControls().find((c) => c.name === 'backgroundlayers');
    let backgroundlayersAPI;
    if (!IDEE.utils.isNullOrEmpty(backgroundlayers)) {
      const { visible, activeLayer } = backgroundlayers;
      if (typeof visible === 'boolean' && typeof activeLayer === 'number') {
        backgroundlayersAPI = `backgroundlayers*${activeLayer}*${visible}`;
      } else {
        backgroundlayersAPI = 'backgroundlayers';
      }
    }
    resolvedControls.push(backgroundlayersAPI);
    return resolvedControls;
  }

  /**
   * Compone el mensaje para el correo enviado por el interfaz Modal Simple
   * y lo envía por pasarela de Fomento
   *
   * @returns
   */
  composeMailtoSendByPasarela(callback) {
    const themeMetadataContainer = document.querySelector('#theme-select');
    if (this.errThemes.mandatory === true && themeMetadataContainer.selectedIndex === -1) {
      return false;
    }
    document.querySelector('#m-plugin-incicarto-simple-send-email').disabled = true;
    this.showMessageInModalAdvanced(getValue('sending_email'), 'okmessage');

    const themeID = themeMetadataContainer.options[themeMetadataContainer.selectedIndex].value;
    const themeValue = themeMetadataContainer.selectedOptions[0].innerText;

    const currentDate = new Date();

    // Obtener los componentes de la fecha
    const year = currentDate.getFullYear();
    const month = `${(currentDate.getMonth() + 1).toString().padStart(2, '0')}`;
    const day = `${currentDate.getDate().toString().padStart(2, '0')}`;
    const hours = `${currentDate.getHours().toString().padStart(2, '0')}`;
    const mins = `${currentDate.getMinutes().toString().padStart(2, '0')}`;
    const segs = `${currentDate.getSeconds().toString().padStart(2, '0')}`;

    // Formatear la fecha según el formato AAAA/MM/DD hh:mm:ss
    const dateFormat = `${year}/${month}/${day} ${hours}:${mins}:${segs}`;

    const emailSubject = `${this.prefixSubject + themeValue} - ${dateFormat}`;

    const propiedadesIncidencia = this.createContentEmail(emailSubject, themeID);

    if (this.geometryIncidenceJSON.features.length > 0) {
      this.geometryIncidenceJSON.features[0].properties = propiedadesIncidencia;
    }

    // e2m: empaquetamos los datos para la pasarela
    // ---------------------------------------------------------------------------------------------
    const emailForm = document.querySelector('#m-plugin-incicarto-email-form');
    document.querySelector('#m-plugin-incicarto-email-subject').value = emailSubject;
    document.querySelector('#m-plugin-incicarto-email-mailto').value = propiedadesIncidencia.destinatary;
    document.querySelector('#m-plugin-incicarto-email-sendername').value = propiedadesIncidencia.emailName;
    document.querySelector('#m-plugin-incicarto-email-senderemail').value = propiedadesIncidencia.emailUser;
    document.querySelector('#m-plugin-incicarto-email-apiURL').value = propiedadesIncidencia.API_URL;
    document.querySelector('#m-plugin-incicarto-email-errDescription').value = propiedadesIncidencia.errDescripcion;
    document.querySelector('#m-plugin-incicarto-email-sendergeometry').value = JSON.stringify(this.geometryIncidenceJSON);
    document.querySelector('#m-plugin-incicarto-email-shareURL').value = propiedadesIncidencia.URL;
    document.querySelector('#m-plugin-incicarto-email-body').value = JSON.stringify(this.geometryIncidenceJSON, null, '\t');
    const inputFile = document.querySelector('#fileUpload');
    if (inputFile.files.length > 0) {
      const inputFileForm = document.querySelector('#fileUploadForm');
      inputFileForm.files = inputFile.files;
    }

    try {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${IDEE.config.API_IDEE_URL}api/email`);
      xhr.onload = callback;
      const formData = new FormData(emailForm);
      xhr.send(formData);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
      this.showMessageInModalAdvanced(getValue('error_sending_email'), 'nakmessage');
    }
  }

  showSuggestions() {
    document.querySelector('#m-incicarto-addwfs-results').innerHTML = '';
    document.querySelector('#m-incicarto-addwfs-suggestions').style.display = 'block';
  }

  loadSuggestion(evt) {
    const url = evt.target.getAttribute('data-link');
    document.querySelector('div.m-dialog #m-incicarto-addwfs-search-input').value = url;
    this.readWFSCapabilities(evt);
  }

  /**
   * This function reads WFS service capabilities
   *
   * @function
   * @private
   * @param {Event} evt - Click event
   */
  readWFSCapabilities(evt) {
    evt.preventDefault();
    document.querySelector('#m-incicarto-addwfs-suggestions').style.display = 'none';
    let url = document.querySelector('div.m-dialog #m-incicarto-addwfs-search-input').value.trim();
    const auxurl = document.querySelector('div.m-dialog #m-incicarto-addwfs-search-input').value.trim();
    if (!IDEE.utils.isNullOrEmpty(url)) {
      if (IDEE.utils.isUrl(url)) {
        url += url.endsWith('?') ? '' : '?';
        url += 'service=WFS&request=GetCapabilities';
        IDEE.remote.get(url).then((response) => {
          try {
            const services = [];
            const prenode = response.text.split('<FeatureTypeList>')[1].split('</FeatureTypeList>')[0];
            if (prenode.indexOf('<FeatureType>') > -1) {
              const nodes = prenode.split('<FeatureType>');
              nodes.forEach((node) => {
                if (node.indexOf('</Name>') > -1) {
                  services.push({
                    name: node.split('</Name>')[0].split('>')[1].trim(),
                    title: node.split('</Title>')[0].split('<Title>')[1].trim(),
                  });
                }
              });
            } else if (prenode.indexOf('<FeatureType') > -1) {
              const nodes = prenode.split('<FeatureType');
              nodes.forEach((node) => {
                if (node.indexOf('</Name>') > -1) {
                  services.push({
                    name: node.split('</Name>')[0].split('<Name>')[1].trim(),
                    title: node.split('</Title>')[0].split('<Title>')[1].trim(),
                  });
                }
              });
            }

            const capabilities = {};
            let hasCapabilities = false;
            try {
              capabilities.title = response.text.split('<ows:Title>')[1].split('</ows:Title>')[0];
              hasCapabilities = true;
            } catch (err) {
              hasCapabilities = hasCapabilities || false;
            }

            try {
              capabilities.abstract = response.text.split('<ows:Abstract>')[1].split('</ows:Abstract>')[0];
              hasCapabilities = true;
            } catch (err) {
              hasCapabilities = hasCapabilities || false;
            }

            try {
              capabilities.accessConstraints = response.text.split('<ows:AccessConstraints>')[1].split('</ows:AccessConstraints>')[0];
              hasCapabilities = true;
            } catch (err) {
              hasCapabilities = hasCapabilities || false;
            }

            document.querySelector('div.m-dialog #m-incicarto-addwfs-search-input').value = auxurl;
            this.showResults(services, capabilities, hasCapabilities);
          } catch (err) {
            IDEE.dialog.error(getValue('exception.capabilities'));
          }
        });
      } else {
        IDEE.dialog.error(getValue('exception.valid_url'));
      }
    } else {
      IDEE.dialog.error(getValue('exception.empty'));
    }
  }

  showResults(services, capabilities, hasCapabilities) {
    const selectWFS = IDEE.template.compileSync(selectWFSTemplate, {
      jsonp: true,
      vars: {
        services,
        capabilities,
        hasCapabilities,
        translations: {
          select_service: getValue('select_service'),
          select: getValue('select'),
          show_service_info: getValue('show_service_info'),
          title: getValue('title'),
          abstract: getValue('abstract'),
          responsible: getValue('responsible'),
          access_constraints: getValue('access_constraints'),
        },
      },
    });

    document.querySelector('#m-incicarto-addwfs-results').innerHTML = '';
    document.querySelector('#m-incicarto-addwfs-results').appendChild(selectWFS);
    const selector = '#m-incicarto-select-wfs .m-incicarto-common-btn';
    document.querySelector(selector).addEventListener('click', (e) => this.openWFSFilters(e, services));
    const elem = document.querySelector('#m-incicarto-select-wfs .m-incicarto-wfs-show-capabilities');
    if (elem !== null) {
      elem.addEventListener('click', () => {
        const block = document.querySelector('#m-incicarto-select-wfs .m-incicarto-wfs-capabilities-container');
        if (block.style.display !== 'block') {
          block.style.display = 'block';
          elem.innerHTML = `<span class="icon-hide"></span>&nbsp;${getValue('hide_service_info')}`;
        } else {
          block.style.display = 'none';
          elem.innerHTML = `<span class="icon-show"></span>&nbsp;${getValue('show_service_info')}`;
        }
      });
    }
  }

  openWFSFilters(evt, services) {
    evt.preventDefault();
    const selected = document.querySelector('#m-incicarto-wfs-select').value;
    let url = document.querySelector('div.m-dialog #m-incicarto-addwfs-search-input').value.trim();
    url += url.endsWith('?') ? '' : '?';
    document.querySelector('div.m-api-idee-container div.m-dialog').remove();
    let legend = selected;
    const filtered = services.filter((s) => {
      return s.name === selected;
    });

    if (filtered.length > 0) {
      legend = filtered[0].title;
    }

    this.getImpl().addWFSLayer(url, selected, legend);
  }

  addDragDropEvents() {
    document.addEventListener('dragover', (e) => {
      e.preventDefault();
    }, false);

    document.addEventListener('dragleave', (e) => {
      e.preventDefault();
    }, false);

    document.addEventListener('drop', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const files = e.dataTransfer.files;
      this.changeFile(e, files[0]);
    }, false);
  }

  addNewLayer(geom) {
    const layerName = `incidencia_${new Date().getTime()}`;
    const layer = new IDEE.layer.Vector({ name: layerName, legend: layerName, extract: false });
    layer.geometry = geom;
    layer.setZIndex(this.getMaxZIndex() + 1);
    this.map.addLayers(layer);
    const collapsorElem = this.drawingTools.querySelector('#collapsorButton');
    collapsorElem.addEventListener('click', () => {
      if (collapsorElem.classList.contains('g-cartografia-flecha-arriba2')) {
        collapsorElem.classList.replace('g-cartografia-flecha-arriba2', 'g-cartografia-flecha-abajo2');
      } else if (collapsorElem.classList.contains('g-cartografia-flecha-abajo2')) {
        collapsorElem.classList.replace('g-cartografia-flecha-abajo2', 'g-cartografia-flecha-arriba2');
      }
    });
    setTimeout(() => {
      document.querySelector(`li[name="${layerName}"] span.m-incicarto-layer-add`).click();
    }, 100);
  }

  /**
   * Changes style of current feature.
   * @public
   * @function
   * @api
   * @param {Event} e - input on.change
   */
  styleChange(e) {
    if (this.feature) {
      this.currentColor = document.querySelector('#colorSelector').value;
      this.currentThickness = document.querySelector('#thicknessSelector').value;

      switch (this.feature.getGeometry().type) {
        case 'Point':
        case 'MultiPoint':
          const newPointStyle = {
            radius: this.currentThickness,
            fill: {
              color: this.currentColor,
            },
            stroke: {
              color: 'white',
              width: 2,
            },
          };

          if (this.feature.getStyle().getOptions().label !== undefined) {
            newPointStyle.label = this.feature.getStyle().getOptions().label;
          }

          if (this.feature !== undefined) {
            this.feature.setStyle(new IDEE.style.Point(newPointStyle));
            this.style = this.feature.getStyle();
          }
          break;
        case 'LineString':
        case 'MultiLineString':
          const newLineStyle = new IDEE.style.Line({
            stroke: {
              color: this.currentColor,
              width: this.currentThickness,
              linedash: this.currentLineDash,
            },
          });
          if (this.feature !== undefined) {
            this.feature.setStyle(newLineStyle);
            this.style = this.feature.getStyle();
          }
          break;
        case 'Polygon':
        case 'MultiPolygon':
          const newPolygonStyle = new IDEE.style.Polygon({
            fill: {
              color: this.currentColor,
              opacity: 0.2,
            },
            stroke: {
              color: this.currentColor,
              width: this.currentThickness,
            },
          });
          if (this.feature !== undefined) {
            this.feature.setStyle(newPolygonStyle);
            this.style = this.feature.getStyle();
          }
          break;
        default:
          break;
      }
    } else if (document.querySelector('#colorSelector') !== null) {
      this.currentColor = document.querySelector('#colorSelector').value;
      this.currentThickness = document.querySelector('#thicknessSelector').value;
    }
  }

  /**
   * Sets style for a point, line or polygon feature
   * @public
   * @function
   * @api
   * @param {*} feature
   * @param {*} geometryType - Point / LineString / Polygon
   */
  setFeatureStyle(feature, geometryType) {
    switch (geometryType) {
      case 'Point':
      case 'MultiPoint':
        feature.setStyle(new IDEE.style.Point({
          radius: this.currentThickness,
          fill: {
            color: this.currentColor,
          },
          stroke: {
            color: 'white',
            width: 2,
          },
        }));
        break;
      case 'LineString':
      case 'MultiLineString':
        feature.setStyle(new IDEE.style.Line({
          stroke: {
            color: this.currentColor,
            width: this.currentThickness,
            linedash: this.currentLineDash,
          },
        }));
        break;
      case 'Polygon':
      case 'MultiPolygon':
        feature.setStyle(new IDEE.style.Polygon({
          fill: {
            color: this.currentColor,
            opacity: 0.2,
          },
          stroke: {
            color: this.currentColor,
            width: Number.parseInt(this.currentThickness, 10),
          },
        }));
        break;
      default:
        throw new Error(getValue('exception.unknown_geom'));
    }
  }

  /**
   * Lanza el proceso de notificación por e-mail
   * @public
   * @function
   * @api
   */
  openNotifyOptions(layer) {
    const geojsonLayer = this.toGeoJSON(layer);
    const arrayContent = JSON.stringify(geojsonLayer);
    if (geojsonLayer.features.length > 0) {
      this.geometryIncidence = arrayContent;
      this.geometryIncidenceJSON = geojsonLayer;
      if (this.interfazmode === 'simple') {
        this.activateModalSimple();
      } else {
        this.getCentroid4INCIGEO(geojsonLayer);
        this.activateModalAdvanced();
      }
    } else {
      IDEE.dialog.error('No hay geometrías trazadas en la incidencia');
    }
  }

  /**
   * Lanza el proceso de notificación por e-mail preguntando formatos y permitiendo elegir
   * el tipo de notificación: simple o compleja
   * @public
   * @function
   * @api
   */
  openNotifyOptionsTemplate(layer) {
    const selector = `.m-plugin-panel-content #m-incicarto-list li[name="${layer.name}"] .m-incicarto-layer-actions-container`;
    if (this.isDownloadActive) {
      document.querySelector(selector).innerHTML = '';
      this.isDownloadActive = false;
    } else {
      const html = IDEE.template.compileSync(downloadingTemplate, {
        jsonp: true,
        vars: {
          translations: {
            // download: getValue('download'),
            simpleText: 'Incidencia Simple',
            complexText: 'Incidencia Compleja',
          },
        },
      });
      document.querySelector(selector).appendChild(html);
      // html.querySelector('button')
      // .addEventListener('click', this.downloadLayer.bind(this, layer));
      html.querySelector('#sendSimpleInci').addEventListener('click', this.sendLayerSimpleIncidence.bind(this, layer));
      html.querySelector('#sendComplexInci').addEventListener('click', this.sendLayerComplexIncidence.bind(this, layer));
      html.querySelector('#sendSimpleInci').style.display = 'block';
      html.querySelector('#sendComplexInci').style.display = 'block';
      this.isDownloadActive = true;
    }
  }

  /**
   * Opens upload template
   * @public
   * @function
   * @api
   */
  openUploadOptions() {
    if (document.querySelector('#incicarto-uploading') !== null) {
      document.querySelector('.m-incicarto-general-container').innerHTML = '';
    } else {
      document.querySelector('.m-incicarto-general-container').appendChild(this.uploadingTemplate);
    }
  }

  /**
   * Hides methods container
   * @public
   * @function
   * @api
   */
  hideMethods() {
    const iconHide = this.html.querySelector('#incicarto-hide');
    const elem = this.html.querySelector('#incicarto-methods-container');
    if (elem) {
      elem.style.display = elem.style.display === 'none' ? 'block' : 'none';
    }
    if (iconHide.classList.contains('g-cartografia-flecha-arriba2')) {
      iconHide.classList.replace('g-cartografia-flecha-arriba2', 'g-cartografia-flecha-abajo2');
    } else if (iconHide.classList.contains('g-cartografia-flecha-abajo2')) {
      iconHide.classList.replace('g-cartografia-flecha-abajo2', 'g-cartografia-flecha-arriba2');
    }
  }

  /**
   * Parses geojsonLayer removing last item on every coordinate (NaN)
   * before converting the layer to kml.
   * @public
   * @function
   * @api
   * @param {*} geojsonLayer - geojson layer with drawn features
   */
  fixGeojsonKmlBug(geojsonLayer) {
    const newGeojsonLayer = geojsonLayer;
    const features = newGeojsonLayer.features;
    features.forEach((feature) => {
      switch (feature.geometry.type) {
        case 'Point':
          if (Number.isNaN(feature.geometry.coordinates[feature.geometry.coordinates.length - 1])) {
            feature.geometry.coordinates.pop();
          }
          break;
        case 'LineString':
          if (Number
            .isNaN(feature.geometry.coordinates[0][feature.geometry.coordinates[0].length - 1])) {
            feature.geometry.coordinates.map((line) => { return line.pop(); });
          }
          break;
        case 'Poylgon':
        case 'MultiPolygon':
          feature.geometry.coordinates.forEach((coord) => {
            if (feature.geometry.type === 'Polygon'
              && Number.isNaN(coord[0][coord[0].length - 1])) {
              coord.map((c) => {
                c.pop();
                return c;
              });
            } else if (feature.geometry.type === 'MultiPolygon'
              && Number.isNaN(coord[0][0][coord[0][0].length - 1])) {
              coord.forEach((coordsArray) => {
                coordsArray.map((c) => {
                  c.pop();
                  return c;
                });
              });
            }
          });
          break;
        default:
      }
    });

    newGeojsonLayer.features = features;
    return newGeojsonLayer;
  }

  /**
   * Parses geojson before shp download.
   * Changes geometry type to simple when necessary and removes one pair of brackets.
   * @public
   * @function
   * @api
   * @param {*} geojsonLayer - geojson layer with drawn and uploaded features
   */
  parseGeojsonForShp(geojsonLayer) {
    const newGeoJson = geojsonLayer;
    const newFeatures = [];

    geojsonLayer.features.forEach((originalFeature) => {
      const featureType = originalFeature.geometry.type;

      if (featureType.match(/^Multi/)) {
        const features = originalFeature.geometry.coordinates
          .map((simpleFeatureCoordinates, idx) => {
            const newFeature = {
              type: 'Feature',
              id: `${originalFeature.id}${idx}`,
              geometry: {
                type: '',
                coordinates: simpleFeatureCoordinates,
              },
              properties: {},
            };
            switch (featureType) {
              case 'MultiPoint':
                newFeature.geometry.type = 'Point';
                break;
              case 'MultiLineString':
                newFeature.geometry.type = 'LineString';
                break;
              case 'MultiPolygon':
                newFeature.geometry.type = 'Polygon';
                break;
              default:
            }
            return newFeature;
          });
        newFeatures.push(...features);
      } else {
        newFeatures.push(originalFeature);
      }
    });

    newGeoJson.features = newFeatures;
    for (let i = 0; i < newGeoJson.features.length; i += 1) {
      delete newGeoJson.features[i].id;
    }
    return newGeoJson;
  }

  /**
   * Creates vector layer copy of __draw__ layer excluding text features.
   * @public
   * @function
   * @api
   * @returns {IDEE.layer.Vector}
   */
  toGeoJSON(layer) {
    const code = this.map.getProjection().code;
    const featuresAsJSON = layer.getFeatures().map((feature) => feature.getGeoJSON());
    return { type: 'FeatureCollection', features: this.geojsonTo4326(featuresAsJSON, code) };
  }

  /**
   * Downloads selected layer as GeoJSON, kml, gpx or shp.
   * @public
   * @function
   * @api
   */
  downloadLayer(layer) {
    const fileName = layer.legend || layer.name;
    const selector = `.m-plugin-panel-content #m-incicarto-list li[name="${layer.name}"] .m-incicarto-layer-actions-container`;
    const downloadFormat = document.querySelector(selector).querySelector('select').value;
    const geojsonLayer = this.toGeoJSON(layer);
    let arrayContent;
    let mimeType;
    let extensionFormat;

    switch (downloadFormat) {
      case 'geojson':
        arrayContent = JSON.stringify(geojsonLayer);
        mimeType = 'json';
        extensionFormat = 'geojson';
        break;
      case 'kml':
        const fixedGeojsonLayer = this.fixGeojsonKmlBug(geojsonLayer);
        arrayContent = tokml(fixedGeojsonLayer);
        mimeType = 'xml';
        extensionFormat = 'kml';
        break;
      case 'gpx':
        arrayContent = togpx(geojsonLayer);
        mimeType = 'xml';
        extensionFormat = 'gpx';
        break;
      case 'shp':
        const json = this.parseGeojsonForShp(geojsonLayer);
        const options = {
          folder: fileName,
          types: {
            point: 'points',
            polygon: 'polygons',
            line: 'lines',
          },
        };
        shpWrite.download(json, options);
        break;
      default:
        IDEE.dialog.error(getValue('exception.format_not_selected'));
        break;
    }

    if (downloadFormat !== 'shp') {
      const url = window.URL.createObjectURL(new window.Blob([arrayContent], {
        type: `application/${mimeType}`,
      }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${fileName}.${extensionFormat}`);
      document.body.appendChild(link);
      link.click();
    }

    document.querySelector(selector).innerHTML = '';
  }

  /**
   * Downloads selected layer as GeoJSON, kml, gpx or shp.
   * @public
   * @function
   * @api
   */
  sendLayerSimpleIncidence(layer) {
    const fileName = layer.legend || layer.name;
    const selector = `.m-plugin-panel-content #m-incicarto-list li[name="${layer.name}"] .m-incicarto-layer-actions-container`;
    const downloadFormat = document.querySelector(selector).querySelector('select').value;
    const geojsonLayer = this.toGeoJSON(layer);
    let arrayContent;
    // let mimeType; let extensionFormat;

    switch (downloadFormat) {
      case 'geojson':
        arrayContent = JSON.stringify(geojsonLayer);
        // mimeType = 'json'; extensionFormat = 'geojson';
        break;
      case 'kml':
        const fixedGeojsonLayer = this.fixGeojsonKmlBug(geojsonLayer);
        arrayContent = tokml(fixedGeojsonLayer);
        // mimeType = 'xml'; extensionFormat = 'kml';
        break;
      case 'gpx':
        arrayContent = togpx(geojsonLayer);
        // mimeType = 'xml'; extensionFormat = 'gpx';
        break;
      case 'shp':
        const json = this.parseGeojsonForShp(geojsonLayer);
        const options = {
          folder: fileName,
          types: {
            point: 'points',
            polygon: 'polygons',
            line: 'lines',
          },
        };
        shpWrite.download(json, options);
        break;
      default:
        IDEE.dialog.error(getValue('exception.format_not_selected'));
        break;
    }

    if (geojsonLayer.features.length > 0) {
      this.geometryIncidence = arrayContent;
      this.geometryIncidenceJSON = geojsonLayer;
      this.getCentroid4INCIGEO(geojsonLayer);
      this.activateModalSimple();
    } else {
      IDEE.dialog.error('No hay geometrías trazadas en la incidencia');
    }

    document.querySelector(selector).innerHTML = '';
  }

  /**
   * Downloads selected layer as GeoJSON, kml, gpx or shp.
   * @public
   * @function
   * @api
   */
  sendLayerComplexIncidence(layer) {
    const fileName = layer.legend || layer.name;
    const selector = `.m-plugin-panel-content #m-incicarto-list li[name="${layer.name}"] .m-incicarto-layer-actions-container`;
    const downloadFormat = document.querySelector(selector).querySelector('select').value;
    const geojsonLayer = this.toGeoJSON(layer);
    let arrayContent;
    // let mimeType; let extensionFormat;

    switch (downloadFormat) {
      case 'geojson':
        arrayContent = JSON.stringify(geojsonLayer);
        // mimeType = 'json'; extensionFormat = 'geojson';
        break;
      case 'kml':
        const fixedGeojsonLayer = this.fixGeojsonKmlBug(geojsonLayer);
        arrayContent = tokml(fixedGeojsonLayer);
        // mimeType = 'xml'; extensionFormat = 'kml';
        break;
      case 'gpx':
        arrayContent = togpx(geojsonLayer);
        // mimeType = 'xml'; extensionFormat = 'gpx';
        break;
      case 'shp':
        const json = this.parseGeojsonForShp(geojsonLayer);
        const options = {
          folder: fileName,
          types: {
            point: 'points',
            polygon: 'polygons',
            line: 'lines',
          },
        };
        shpWrite.download(json, options);
        break;
      default:
        IDEE.dialog.error(getValue('exception.format_not_selected'));
        break;
    }

    if (geojsonLayer.features.length > 0) {
      this.geometryIncidence = arrayContent;
      this.geometryIncidenceJSON = geojsonLayer;
      this.getCentroid4INCIGEO(geojsonLayer);
      this.activateModalAdvanced();
    } else {
      IDEE.dialog.error('No hay geometrías trazadas en la incidencia');
    }

    document.querySelector(selector).innerHTML = '';
  }

  getCentroid4INCIGEO(geojsonLayer) {
    if (geojsonLayer.features.length > 0) {
      if (geojsonLayer.features[0].geometry.coordinates.length === 2) {
        // Punto 2D
        this.geometryIncidenceX = geojsonLayer.features[0].geometry.coordinates[0];
        this.geometryIncidenceY = geojsonLayer.features[0].geometry.coordinates[1];
      } else if (geojsonLayer.features[0].geometry.coordinates.length === 3) {
        // Punto 3D
        this.geometryIncidenceX = geojsonLayer.features[0].geometry.coordinates[0];
        this.geometryIncidenceY = geojsonLayer.features[0].geometry.coordinates[1];
      } else if (geojsonLayer.features[0].geometry.coordinates[0].length === 2) {
        // Línea
        this.geometryIncidenceX = geojsonLayer.features[0].geometry.coordinates[0][0];
        this.geometryIncidenceY = geojsonLayer.features[0].geometry.coordinates[0][1];
      } else {
        // Polígono
        this.geometryIncidenceX = geojsonLayer.features[0].geometry.coordinates[0][0][0];
        this.geometryIncidenceY = geojsonLayer.features[0].geometry.coordinates[0][0][1];
      }
    }
  }

  /**
   * This function compares controls
   *
   * @public
   * @function
   * @param {IDEE.Control} control to compare
   * @api stable
   */
  equals(control) {
    return control instanceof IncicartoControl;
  }

  /* Layer upload */

  /**
   * Changes selected file.
   * @public
   * @function
   * @api
   * @param {Event} evt - file input change event
   * @param {File} file - selected file on file input
   */
  changeFile(evt, file) {
    this.file_ = file;
    if (!IDEE.utils.isNullOrEmpty(file)) {
      if (file.size > 20971520) {
        IDEE.dialog.info(getValue('exception.size'));
        this.file_ = null;
      } else {
        this.loadLayer();
      }
    }
  }

  loadLayerCenterFeature(features, fileExt) {
    if (features.length === 0) {
      IDEE.dialog.info(getValue('exception.no_geoms'));
    } else {
      this.getImpl().centerFeatures(features, fileExt === 'gpx');
    }
  }

  /**
   * Loads vector layer on map.
   * @public
   * @function
   * @api
   */
  loadLayer() {
    // eslint-disable-next-line no-bitwise
    const fileExt = this.file_.name.slice((this.file_.name.lastIndexOf('.') - 1 >>> 0) + 2).toLowerCase();
    if (fileExt === 'kmz') {
      IDEE.loadFiles.addFileToMap(this.map, this.file_);
      return;
    }
    const fileName = this.file_.name.split('.').slice(0, -1).join('.');
    const fileReader = new window.FileReader();
    fileReader.addEventListener('load', (e) => {
      try {
        if (fileExt === 'zip') {
          shp.parseZip(fileReader.result).then((data) => {
            // In case of shp group, this unites features
            const geojsonArray = [].concat(data);
            const featuresZip = this.getImpl().loadAllInGeoJSONLayer(geojsonArray, fileName);
            this.loadLayerCenterFeature(featuresZip, fileExt);
          });
        } else {
          let features = [];
          if (fileExt === 'kml') {
            features = this.getImpl().loadKMLLayer(fileReader.result, fileName, false);
          } else if (fileExt === 'gpx') {
            features = this.getImpl().loadGPXLayer(fileReader.result, fileName);
          } else if (fileExt === 'geojson') {
            features = this.getImpl().loadGeoJSONLayer(fileReader.result, fileName);
          } else if (fileExt === 'gml') {
            features = this.getImpl().loadGMLLayer(fileReader.result, fileName);
          } else {
            IDEE.dialog.error(getValue('exception.load'));
            return;
          }

          this.loadLayerCenterFeature(features, fileExt);
        }
      } catch (error) {
        IDEE.dialog.error(getValue('exception.load_correct'));
      }
    });

    if (fileExt === 'zip') {
      fileReader.readAsArrayBuffer(this.file_);
    } else if (fileExt === 'kml' || fileExt === 'gpx' || fileExt === 'geojson' || fileExt === 'gml') {
      fileReader.readAsText(this.file_);
    } else {
      IDEE.dialog.error(getValue('exception.extension'));
    }
  }

  /**
   * Creates GeoJSON feature from a previous feature and a new set of coordinates.
   * @public
   * @function
   * @api
   * @param {GeoJSON Feature} previousFeature
   * @param {Array} coordinates
   */
  createGeoJSONFeature(previousFeature, coordinates) {
    return {
      ...previousFeature,
      geometry: {
        type: previousFeature.geometry.type,
        coordinates,
      },
    };
  }

  /**
    * Este método transforma coordenadas a EPSG:4326.
    *
    * @function
    * @param {String} type Tipo de geometría.
    * @param {Object} codeProjection Código de proyección actual.
    * @param {Number|Array} coordinates Coordenadas a transformar.
    * @return {Array} Coordenadas transformadas.
    * @public
    * @api
    */
  geometryTypeCoordTransform(type, codeProjection, coordinates) {
    const newCoordinates = [];
    switch (type) {
      case 'Point':
        return this.getImpl().getTransformedCoordinates(codeProjection, coordinates);
      case 'MultiPoint':
      case 'LineString':
        for (let i = 0; i < coordinates.length; i += 1) {
          const newDot = this.getImpl().getTransformedCoordinates(codeProjection, coordinates[i]);
          newCoordinates.push(newDot);
        }
        return newCoordinates;
      case 'MultiLineString':
      case 'Polygon':
        for (let i = 0; i < coordinates.length; i += 1) {
          const group = [];
          for (let j = 0; j < coordinates[i].length; j += 1) {
            const dot = this.getImpl().getTransformedCoordinates(codeProjection, coordinates[i][j]);
            group.push(dot);
          }
          newCoordinates.push(group);
        }
        return newCoordinates;
      case 'MultiPolygon':
        for (let i = 0; i < coordinates.length; i += 1) {
          const group = [];
          for (let j = 0; j < coordinates[i].length; j += 1) {
            const newPolygon = [];
            const aux = coordinates[i][j];
            for (let k = 0; k < aux.length; k += 1) {
              const dot = this.getImpl().getTransformedCoordinates(codeProjection, aux[k]);
              newPolygon.push(dot);
            }
            group.push(newPolygon);
          }
          newCoordinates.push(group);
        }
        return newCoordinates;
      default:
        return newCoordinates;
    }
  }

  /**
   * Converts features coordinates on geojson format to 4326.
   * @public
   * @function
   */
  geojsonTo4326(featuresAsJSON, codeProjection) {
    const jsonResult = [];
    featuresAsJSON.forEach((featureAsJSON) => {
      let jsonFeature;
      if (featureAsJSON.geometry.type !== 'GeometryCollection') {
        const newCoordinates = this.geometryTypeCoordTransform(
          featureAsJSON.geometry.type,
          codeProjection,
          featureAsJSON.geometry.coordinates,
        );
        jsonFeature = this.createGeoJSONFeature(featureAsJSON, newCoordinates);
      } else {
        const collection = featureAsJSON.geometry.geometries.map((g) => {
          return {
            type: g.type,
            coordinates: this.geometryTypeCoordTransform(g.type, codeProjection, g.coordinates),
          };
        });
        jsonFeature = { ...featureAsJSON, geometry: { type: 'GeometryCollection', geometries: collection } };
      }
      jsonResult.push(jsonFeature);
    });
    return jsonResult;
  }

  /**
   * Modifies drawing tools, updates inputs, emphasizes selection
   * and shows feature info on select.
   * @public
   * @function
   * @api
   * @param {Event}
   */
  onSelect(e) {
    if (this.style !== undefined && this.feature !== undefined) {
      this.feature.setStyle(this.style);
    }
    this.style = undefined;
    const MFeatures = this.drawLayer.getFeatures();
    const olFeature = e.target.getFeatures().getArray()[0];
    this.feature = MFeatures.find((f) => f.getImpl().getFeature() === olFeature);
    this.geometry = this.feature.getGeometry().type;
    const selector = `#m-incicarto-list li[name="${this.drawLayer.name}"] div.m-incicarto-layer-actions-container`;
    document.querySelector(selector).appendChild(this.drawingTools);
    document.querySelector('div.m-incicarto-layer-actions-container #drawingtools button').style.display = 'block';
    if (document.querySelector('.ol-profil.ol-unselectable.ol-control') !== null) {
      document.querySelector('.ol-profil.ol-unselectable.ol-control').remove();
    }

    this.emphasizeSelectedFeature();
    this.showFeatureInfo();
  }

  /**
   * Emphasizes selection and shows feature info after feature is modified.
   * @public
   * @function
   * @api
   */
  onModify() {
    this.emphasizeSelectedFeature();
    this.showFeatureInfo();
    if (document.querySelector('.ol-profil.ol-unselectable.ol-control') !== null) {
      document.querySelector('.ol-profil.ol-unselectable.ol-control').remove();
    }
  }

  /**
   * Controls clicks events of each layer
   * @public
   * @function
   * @api stable
   */
  clickLayer(evtParameter) {
    const evt = (evtParameter || window.event);
    const layerName = evt.target.getAttribute('data-layer-name');
    let render = false;
    if (!IDEE.utils.isNullOrEmpty(layerName)) {
      evt.stopPropagation();
      const layerURL = evt.target.getAttribute('data-layer-url');
      const isEmptyURL = layerURL === '';
      const layer = this.map.getLayers()
        .find((l) => l.name === layerName && (l.url === layerURL || isEmptyURL));
      if (evt.target.classList.contains('m-incicarto-layer-legend-change')) {
        const changeName = IDEE.template.compileSync(changeNameTemplate, {
          jsonp: true,
          parseToHtml: false,
          vars: {
            name: layer.legend || layer.name,
            translations: {
              change: getValue('change'),
            },
          },
        });

        IDEE.dialog.info(changeName, getValue('change_name'));
        setTimeout(() => {
          const selector = 'div.m-api-idee-container div.m-dialog #m-layer-change-name button';
          document.querySelector(selector).addEventListener('click', this.changeLayerLegend.bind(this, layer));
          const button = document.querySelector('div.m-dialog.info div.m-button > button');
          button.innerHTML = getValue('close');
        }, 10);
      } else if (evt.target.classList.contains('m-incicarto-layer-add')) {
        this.isDownloadActive = false;
        this.openDrawOptions(layer);
      } else if (evt.target.classList.contains('m-incicarto-layer-edit')) {
        this.isDownloadActive = false;
        this.openEditOptions(layer);
      } else if (evt.target.classList.contains('m-incicarto-layer-zoom')) {
        this.isDownloadActive = false;
        this.resetInteractions();
        if (layer.type === 'WFS' || (layer.type === 'Vector' && layer.getFeatures().length > 0)) {
          const extent = layer.getMaxExtent();
          this.map.setBbox(extent);
        } else if (layer.type === 'KML' || layer.type === 'KMZ') {
          const extent = layer.getImpl().getExtent();
          this.map.setBbox(extent);
        } else if (layer.type === 'GeoJSON') {
          const extent = this.getImpl().getGeoJSONExtent(layer);
          this.map.setBbox(extent);
        } else {
          IDEE.dialog.info(getValue('exception.not_extent'), getValue('info'));
        }
      } else if (evt.target.classList.contains('m-incicarto-layer-reload')) {
        this.getImpl().reloadFeaturesUpdatables(layer.name, layer.url);
      } else if (evt.target.classList.contains('m-incicarto-layer-toogle')) {
        this.isDownloadActive = false;
        this.resetInteractions();
        layer.setVisible(!layer.visible);
        layer.visible = !layer.visible;
        render = true;
      } else if (evt.target.classList.contains('m-incicarto-layer-download')) {
        this.resetInteractions();
        this.openNotifyOptions(layer);
      } else if (evt.target.classList.contains('m-incicarto-layer-delete')) {
        this.isDownloadActive = false;
        this.resetInteractions();
        this.map.removeLayers(layer);
        render = true;
      }
    }

    if (render) {
      this.renderLayers();
    }
  }

  resetInteractions() {
    this.deactivateDrawing();
    this.deactivateSelection();
    this.isDrawingActive = false;
    this.isEditionActive = false;
    this.drawLayer = undefined;
  }

  changeLayerLegend(layer) {
    const selector = 'div.m-api-idee-container div.m-dialog #m-layer-change-name input';
    const newValue = document.querySelector(selector).value.trim();
    if (newValue.length > 0) {
      layer.setLegend(newValue);
      this.renderLayers();
      document.querySelector('div.m-api-idee-container div.m-dialog').remove();
    }
  }

  invokeEscKey() {
    try {
      document.dispatchEvent(new window.KeyboardEvent('keyup', {
        key: 'Escape',
        keyCode: 27,
        code: '',
        which: 69,
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
      }));
    } catch (err) {
      /* eslint-disable no-console */
      console.error(err);
    }
  }

  openDrawOptions(layer) {
    this.isEditionActive = false;
    this.deactivateSelection();
    this.deactivateDrawing();
    if (document.querySelector('.ol-profil.ol-unselectable.ol-control') !== null) {
      document.querySelector('.ol-profil.ol-unselectable.ol-control').remove();
    }

    const cond = this.drawLayer !== undefined && layer.name !== this.drawLayer.name;
    if (cond || !this.isDrawingActive) {
      this.invokeEscKey();
      this.drawLayer = layer;
      this.isDrawingActive = true;
      this.drawingTools.querySelector('button.m-incicarto-layer-profile').style.display = 'none';
      this.drawingTools.querySelector('button.m-incicarto-layer-delete-feature').style.display = 'none';
      const selector = `#m-incicarto-list li[name="${layer.name}"] div.m-incicarto-layer-actions-container`;
      const selector2 = `#m-incicarto-list li[name="${layer.name}"] div.m-incicarto-layer-actions .m-incicarto-layer-add`;
      document.querySelector(selector).appendChild(this.drawingTools);
      document.querySelector(selector2).classList.add('active-tool');
      this.getImpl().addDrawInteraction(layer);
      if (document.querySelector('#drawingtools #featureInfo') !== null) {
        document.querySelector('#drawingtools #featureInfo').style.display = 'none';
      }

      const elem = document.querySelector('#drawingtools .drawingToolsContainer');
      if (elem.style.display === 'none') {
        const cond2 = this.drawLayer.getGeometryType() !== null && this.drawLayer.getGeometryType().toLowerCase() === 'linestring';
        if (cond2 || (this.drawLayer.geometry !== undefined && this.drawLayer.geometry !== '' && this.drawLayer.geometry.toLowerCase() === 'linestring')) {
          document.querySelector('#drawingtools .collapsor').innerHTML = `${getValue('symbology_profile')}&nbsp;&nbsp;<span class="icon-show"></span>`;
        } else {
          document.querySelector('#drawingtools .collapsor').innerHTML = `${getValue('symbology')}&nbsp;&nbsp;<span class="icon-show"></span>`;
        }
      }
    } else {
      this.isDrawingActive = false;
      this.drawLayer = undefined;
    }
  }

  openEditOptions(layer) {
    this.isDrawingActive = false;
    this.deactivateSelection();
    this.deactivateDrawing();
    if (document.querySelector('.ol-profil.ol-unselectable.ol-control') !== null) {
      document.querySelector('.ol-profil.ol-unselectable.ol-control').remove();
    }

    const cond = this.drawLayer !== undefined && layer.name !== this.drawLayer.name;
    if (cond || !this.isEditionActive) {
      this.invokeEscKey();
      if (layer.getFeatures().length > 0) {
        this.drawLayer = layer;
        this.isEditionActive = true;
        this.getImpl().activateSelection(layer);
        const selector = `#m-incicarto-list li[name="${layer.name}"] div.m-incicarto-layer-actions .m-incicarto-layer-edit`;
        document.querySelector(selector).classList.add('active-tool');
      } else {
        IDEE.dialog.error(getValue('exception.no_features'), getValue('warning'));
      }
    } else {
      this.isEditionActive = false;
      this.drawLayer = undefined;
    }
  }

  /**
   * Checks if any drawing button is active and deactivates it,
   * deleting drawing interaction.
   * @public
   * @function
   * @api
   */
  deactivateDrawing() {
    const selector = '.m-plugin-panel-content #m-incicarto-list div.m-incicarto-layer-actions-container';
    const selector2 = '#m-incicarto-list div.m-incicarto-layer-actions span';
    document.querySelectorAll(selector).forEach((elem) => {
      // eslint-disable-next-line no-param-reassign
      elem.innerHTML = '';
    });

    document.querySelectorAll(selector2).forEach((elem) => {
      // eslint-disable-next-line no-param-reassign
      elem.classList.remove('active-tool');
    });

    this.feature = undefined;
    this.emphasizeSelectedFeature();
    this.getImpl().removeDrawInteraction();
  }

  /**
   * Deletes selected geometry.
   * @public
   * @function
   * @api
   */
  deleteSingleFeature() {
    this.drawLayer.removeFeatures([this.feature]);
    this.feature = undefined;
    this.geometry = undefined;
    this.selectionLayer.removeFeatures([this.emphasis]);
    if (this.isEditionActive) {
      this.isEditionActive = false;
      this.openEditOptions(this.drawLayer);
    }
  }

  /**
   * After draw interaction event is over,
   * updates feature style, inputs, adds feature to draw layer,
   * shows feature info and emphasizes it.
   * @public
   * @function
   * @api
   * @param {Event} event - 'drawend' triggering event
   */
  onDraw(event) {
    this.feature = event.feature;
    this.feature.setId(`${this.drawLayer.name}.${new Date().getTime()}`);
    this.feature = IDEE.impl.Feature.feature2Facade(this.feature);
    this.geometry = this.feature.getGeometry().type;
    this.setFeatureStyle(this.feature, this.geometry);
    document.querySelector('.m-plugin-panel-content #drawingtools button').style.display = 'block';
    this.drawLayer.addFeatures(this.feature);
    this.emphasizeSelectedFeature();
    this.showFeatureInfo();
    this.getImpl().calculateElevations(this.feature);
  }

  /**
   * Clears selection layer.
   * Draws square around feature and adds it to selection layer.
   * For points:
   *    If feature doesn't have style, sets new style.
   * @public
   * @function
   * @api
   */
  emphasizeSelectedFeature() {
    this.emphasis = null;
    this.selectionLayer.removeFeatures(this.selectionLayer.getFeatures());

    if (this.feature) {
      if ((this.geometry === 'Point' || this.geometry === 'MultiPoint')) {
        this.emphasis = this.getImpl().getApiIdeeFeatureClone();
        this.emphasis.setStyle(new IDEE.style.Point({
          radius: 20,
          stroke: {
            color: '#FF0000',
            width: 2,
          },
        }));
      } else {
        // eslint-disable-next-line no-underscore-dangle
        const extent = this.getImpl().getFeatureExtent();
        this.emphasis = IDEE.impl.Feature.feature2Facade(this.getImpl().newPolygonFeature(extent));
        this.emphasis.setStyle(new IDEE.style.Line({
          stroke: {
            color: '#FF0000',
            width: 2,
          },
        }));
      }
      this.selectionLayer.addFeatures([this.emphasis]);
    }
  }

  /**
   * On select, shows feature info.
   * @public
   * @function
   * @api
   */
  showFeatureInfo() {
    const infoContainer = document.querySelector('#drawingtools #featureInfo');
    document.querySelector('#drawingtools button.m-incicarto-layer-profile').style.display = 'none';
    if (infoContainer !== null) {
      infoContainer.style.display = 'block';
      infoContainer.innerHTML = '';
    }

    switch (this.geometry) {
      case 'Point':
      case 'MultiPoint':
        const fCoord = this.getImpl().getFeatureCoordinates();
        const x = fCoord[0];
        const y = fCoord[1];
        if (infoContainer !== null) {
          document.querySelector('#drawingtools div.stroke-container').style.display = 'none';
          let html = `<table class="m-incicarto-results-table"><tbody><tr><td>${getValue('coordinates')}</td>`;
          html += `<td>X: ${Math.round(x * 1000) / 1000}</td><td>Y: ${Math.round(y * 1000) / 1000}</td>`;
          html += '</tr></tbody></table>';
          infoContainer.innerHTML = html;
          if (this.feature.getStyle() !== undefined && this.feature.getStyle() !== null) {
            const style = this.feature.getStyle().getOptions();
            this.currentColor = style.fill.color;
            document.querySelector('#colorSelector').value = style.fill.color;
            this.currentThickness = style.radius || 6;
            document.querySelector('#thicknessSelector').value = style.radius || 6;
          }
        }
        break;
      case 'LineString':
      case 'MultiLineString':
        const lineLength = this.getImpl().getFeatureLength();
        const m = formatNumber(lineLength);
        // const km = formatNumber(lineLength / 1000);
        if (infoContainer !== null) {
          document.querySelector('#drawingtools div.stroke-container').style.display = 'flex';
          const id = `m-incicarto-3d-measure-${this.drawLayer.name.replaceAll(' ', '')}`;
          const attr = this.feature.getAttributes()['3dLength'];
          let html = `<table class="m-incicarto-results-table"><tbody><tr><td>${getValue('length')}</td>`;
          if (attr !== undefined && attr.length > 0) {
            html += `<td>2D: ${m}m</td><td>3D: <span>${attr}m</span></td>`;
          } else {
            html += `<td>2D: ${m}m</td><td>3D: <span class="m-incicarto-3d-measure" id="${id}">${getValue('calculate')}</span></td>`;
          }

          html += '</tr></tbody></table>';
          infoContainer.innerHTML = html;
          if (this.feature.getStyle() !== undefined && this.feature.getStyle() !== null) {
            const stroke = this.feature.getStyle().getOptions().stroke;
            this.currentColor = stroke.color;
            document.querySelector('#colorSelector').value = stroke.color;
            this.currentThickness = stroke.width || 6;
            document.querySelector('#thicknessSelector').value = stroke.width || 6;
            this.currentLineDash = stroke.linedash;
            const selector = this.drawingTools.querySelector('div.stroke-options');
            selector.querySelectorAll('div').forEach((elem) => {
              elem.classList.remove('active');
            });

            if (stroke.linedash !== undefined && stroke.linedash.length > 2) {
              selector.querySelector('div.stroke-dots-lines').classList.add('active');
            } else if (stroke.linedash !== undefined && stroke.linedash[0] > 2) {
              selector.querySelector('div.stroke-lines').classList.add('active');
            } else if (stroke.linedash !== undefined && stroke.linedash[0] < 2) {
              selector.querySelector('div.stroke-dots').classList.add('active');
            } else {
              selector.querySelector('div.stroke-continuous').classList.add('active');
            }
          }

          if (this.geometry === 'LineString') {
            document.querySelector('#drawingtools button.m-incicarto-layer-profile').style.display = 'block';
            const elem = document.getElementById(id);
            if (elem !== null) {
              elem.addEventListener('click', () => {
                elem.classList.remove('m-incicarto-3d-measure');
                elem.innerHTML = getValue('calculating');
                this.getImpl().get3DLength(id);
              });
            }
          }
        }
        break;
      case 'Polygon':
      case 'MultiPolygon':
        const area = this.getImpl().getFeatureArea();
        const m2 = formatNumber(area);
        const km2 = formatNumber(area / 1000000);
        // const ha = formatNumber(area / 10000);
        if (infoContainer !== null) {
          document.querySelector('#drawingtools div.stroke-container').style.display = 'none';
          let html = `<table class="m-incicarto-results-table"><tbody><tr><td>${getValue('area')}</td>`;
          html += `<td>${m2}m${'2'.sup()}</td><td>${km2}km${'2'.sup()}</td>`;
          html += '</tbody></table>';
          infoContainer.innerHTML = html;
          if (this.feature.getStyle() !== undefined && this.feature.getStyle() !== null) {
            const style = this.feature.getStyle().getOptions();
            this.currentColor = style.fill.color;
            document.querySelector('#colorSelector').value = style.fill.color;
            this.currentThickness = style.stroke.width || 6;
            document.querySelector('#thicknessSelector').value = style.stroke.width || 6;
          }
        }
        break;
      default:
        if (document.querySelector('#drawingtools #featureInfo') !== null) {
          document.querySelector('#drawingtools div.stroke-container').style.display = 'none';
          document.querySelector('#drawingtools #featureInfo').style.display = 'none';
        }
        break;
    }
  }

  /**
   * Deactivates selection mode.
   * @public
   * @function
   * @api
   */
  deactivateSelection() {
    const selector = '.m-plugin-panel-content #m-incicarto-list div.m-incicarto-layer-actions-container';
    const selector2 = '#m-incicarto-list div.m-incicarto-layer-actions span';
    document.querySelectorAll(selector).forEach((elem) => {
      // eslint-disable-next-line no-param-reassign
      elem.innerHTML = '';
    });

    document.querySelectorAll(selector2).forEach((elem) => {
      // eslint-disable-next-line no-param-reassign
      elem.classList.remove('active-tool');
    });
    this.getImpl().removeSelectInteraction();

    if (this.style !== undefined && this.feature !== undefined) {
      this.feature.setStyle(this.style);
    }
    this.style = undefined;
    this.feature = undefined;
    this.geometry = undefined;
    this.emphasizeSelectedFeature();
    this.getImpl().removeEditInteraction();
  }

  getProfile() {
    if (document.querySelector('.ol-profil.ol-unselectable.ol-control') !== null) {
      document.querySelector('.ol-profil.ol-unselectable.ol-control').remove();
    }

    this.getImpl().calculateProfile(this.feature, this.profileGraphs_);
    this.drawingTools.querySelector('.collapsor').click();
    const content = `<div class="m-incicarto-loading"><p>${getValue('generating_profile')}...</p><span class="icon-spinner" /></div>`;
    document.querySelector('.m-plugin-panel-content .m-incicarto-loading-container').innerHTML = content;
  }
}
