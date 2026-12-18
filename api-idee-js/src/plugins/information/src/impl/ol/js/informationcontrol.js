/**
 * @module IDEE/impl/control/InformationControl
 */

import informationPopupTemplate from '../../../templates/information_popup';
import informationLayersTemplate from '../../../templates/information_layers';
import { getValue } from '../../../facade/js/i18n/language';

/**
 * Regular expressions of Information
 * @type {object}
 * @public
 * @api
 */
const regExs = {
  gsResponse: /^results[\w\s\S]*'http:/i,
  msNewFeature: /feature(\s*)(\w+)(\s*):/i,
  gsNewFeature: /#newfeature#/,
  gsGeometry: /geom$/i,
  msGeometry: /boundedby$/i,
  msUnsupportedFormat: /error(.*)unsupported(.*)info_format/i,
};

const POPUP_TITLE = getValue('title');

export default class InformationControl extends IDEE.impl.Control {
  constructor(format, featureCount, buffer, opened) {
    super({});

    /**
     * Format to request information
     *
     * @type {string}
     * @private
     */
    this.format_ = format;

    if ((IDEE.utils.normalize(this.format_) === 'plain') || (IDEE.utils.normalize(this.format_) === 'text/plain')) {
      this.format_ = 'text/plain';
    } else if ((IDEE.utils.normalize(this.format_) === 'gml') || (IDEE.utils.normalize(this.format_) === 'application/vnd.ogc.gml')) {
      this.format_ = 'application/vnd.ogc.gml';
    } else {
      this.format_ = 'text/html';
    }

    /**
     * Maximum feature count
     *
     * @private
     * @type {Integer}
     */
    this.featureCount_ = featureCount;

    /**
     * Buffer for click information
     *
     * @private
     * @type {Integer}
     */
    this.buffer_ = buffer;

    /**
     * Information opened all, only if there is one layer, or not opened
     *
     * @private
     * @type {string}
     */
    this.opened_ = opened;

    /**
     * Facade of the map
     * @private
     * @type {IDEE.Map}
     */
    this.facadeMap_ = null;

    /**
     * Define si el popup se mueve o no
     * @private
     * @type {boolean}
     * @default false
     * @api stable
     */
    this.popupMove_ = false;
  }

  /**
   * This function adds the control to the specified map
   *
   *
   * @public
   * @function
   * @param {IDEE.Map} map to add the plugin
   * @param {HTMLElement} html of the plugin
   * @api
   */
  addTo(map, html) {
    super.addTo(map, html);
    this.facadeMap_ = map;
    map.getMapImpl().addControl(this);
  }

  /**
   * This function adds the event singleclick to the specified map
   *
   * @public
   * @function
   * @api stable
   */
  activate() {
    this.addOnClickEvent_();
  }

  /**
   * This function remove the event singleclick to the specified map
   *
   * @public
   * @function
   * @api stable
   */
  deactivate() {
    this.deleteOnClickEvent_();
  }

  /**
   * This function destroys this control, cleaning the HTML
   * and unregistering all events
   *
   * @public
   * @function
   * @api
   * @export
   */
  destroy() {
    this.deactivate();
    this.facadeMap_.getMapImpl().removeControl(this);
    this.facadeMap_ = null;
  }

  /**
   * This function remove the event singleclick to the specified map
   *
   * @private
   * @function
   */
  deleteOnClickEvent_() {
    ol.Observable.unByKey(this.clickEventKey_);
    document.querySelector('.m-control.m-container.m-information-container').classList.remove('activated');
  }

  /**
   * This function adds the event singleclick to the specified map
   *
   * @private
   * @function
   */
  addOnClickEvent_() {
    const olMap = this.facadeMap_.getMapImpl();
    this.clickEventKey_ = olMap.on('singleclick', (e) => this.buildUrl_(IDEE.dialog, e));
    document.querySelector('.m-control.m-container.m-information-container').classList.add('activated');
  }

  /**
   * This function builds the query URL and show results
   *
   * @private
   * @function
   * @param {ol.MapBrowserPointerEvent} evt - Browser point event
   */
  buildUrl_(dialogParam, evt) {
    this.evt = evt;
    const olMap = this.facadeMap_.getMapImpl();
    const [urlsWMTS, urlsWMS] = this.buildGenericInfoURL();

    const allLayers = [...this.facadeMap_.getImpl().getAllLayerInGroup(),
      ...this.facadeMap_.getLayers()];

    const wms = allLayers.filter((layer) => layer.type === 'WMS');
    const wmts = allLayers.filter((layer) => layer.type === 'WMTS');

    const wmsInfoURLS = this.buildWMSInfoURL([...wms, ...urlsWMS]);
    const wmtsInfoURLS = this.buildWMTSInfoURL([...wmts, ...urlsWMTS]);

    const layerNamesUrls = [...wmtsInfoURLS, ...wmsInfoURLS]
      .filter((layer) => !IDEE.utils.isNullOrEmpty(layer));
    if (layerNamesUrls.length > 0) {
      this.showInfoFromURL_(layerNamesUrls, evt.coordinate, olMap);
    } else {
      dialogParam.info(getValue('not_queryable'));
    }
  }

  /**
   * @function
   * @public
   * @api
   */
  buildWMSInfoURL(wmsLayers) {
    const olMap = this.facadeMap_.getMapImpl();
    const viewResolution = olMap.getView().getResolution();
    const srs = this.facadeMap_.getProjection().code;
    return wmsLayers.map((layer) => {
      const olLayer = layer.getImpl().getLayer();
      let param;
      if (layer.isVisible() && layer.isExtractable() && !IDEE.utils.isNullOrEmpty(olLayer)) {
        param = {};
        const informationParams = {
          INFO_FORMAT: this.format_,
          FEATURE_COUNT: this.featureCount_,
        };
        const regexBuffer = /buffer/i;
        const source = olLayer.getSource();
        const coord = this.evt.coordinate;
        // const url = source.getGetFeatureInfoUrl(coord, viewResolution, srs, informationParams);
        if (!regexBuffer.test(layer.url)) {
          informationParams.BUFFER = this.buffer_;
        }
        let url = source.getFeatureInfoUrl(coord, viewResolution, srs, informationParams);
        if (IDEE.utils.isString(IDEE.config.TICKET)) {
          url = IDEE.utils.addParameters(url, { ticket: IDEE.config.TICKET });
        }
        param = { layer: layer.legend || layer.name, url };
      }
      return param;
    });
  }

  /**
   * @function
   * @public
   * @api
   */
  buildWMTSInfoURL(wmtsLayers) {
    return wmtsLayers.map((layer) => {
      let param;
      if (layer.isVisible() && layer.isExtractable() && !IDEE.utils.isNullOrEmpty(layer)) {
        param = {};
        const infoFormat = this.format_;
        const coord = this.evt.coordinate;
        const roundedZoom = Math.round(this.facadeMap_.getZoom());
        const url = layer.getFeatureInfoUrl(coord, roundedZoom, infoFormat).replace('row=-', 'row=');
        param = { layer: layer.legend || layer.name, url };
      }
      return param;
    });
  }

  buildGenericInfoURL() {
    const allLayers = [...this.facadeMap_.getImpl().getAllLayerInGroup(),
      ...this.facadeMap_.getLayers()];
    const layersGeneric = allLayers.filter((layer) => layer.type === 'GenericRaster');
    const urlsWMTS = [];
    const urlsWMS = [];
    layersGeneric.forEach((layer) => {
      if (layer.getImpl().getLayer().getSource() instanceof ol.source.WMTS) {
        urlsWMTS.push(layer);
      } else if (layer.getImpl().getLayer().getSource() instanceof ol.source.TileWMS
      || layer.getImpl().getLayer().getSource() instanceof ol.source.ImageWMS) {
        urlsWMS.push(layer);
      }
    });
    return [urlsWMTS, urlsWMS];
  }

  /**
   * This function specifies whether the information is valid
   *
   * @param {string} info - Information to validate
   * @param {string} formato - Specific format to validate
   * @returns {boolean} res - Is valid or not format
   * @private
   * @function
   */
  static insert(info, formato) {
    let res = false;
    switch (formato) {
      case 'text/html':
        // ex
        const infoContainer = document.createElement('div');
        infoContainer.innerHTML = info;
        // content
        let content = '';
        Array.prototype.forEach.call(infoContainer.querySelectorAll('body'), (element) => {
          content += element.innerHTML.trim();
        });
        Array.prototype.forEach.call(infoContainer.querySelectorAll('div'), (element) => {
          content += element.innerHTML.trim();
        });
        Array.prototype.forEach.call(infoContainer.querySelectorAll('table'), (element) => {
          content += element.innerHTML.trim();
        });
        Array.prototype.forEach.call(infoContainer.querySelectorAll('b'), (element) => {
          content += element.innerHTML.trim();
        });
        Array.prototype.forEach.call(infoContainer.querySelectorAll('span'), (element) => {
          content += element.innerHTML.trim();
        });
        Array.prototype.forEach.call(infoContainer.querySelectorAll('input'), (element) => {
          content += element.innerHTML.trim();
        });
        Array.prototype.forEach.call(infoContainer.querySelectorAll('a'), (element) => {
          content += element.innerHTML.trim();
        });
        Array.prototype.forEach.call(infoContainer.querySelectorAll('img'), (element) => {
          content += element.innerHTML.trim();
        });
        Array.prototype.forEach.call(infoContainer.querySelectorAll('p'), (element) => {
          content += element.innerHTML.trim();
        });
        Array.prototype.forEach.call(infoContainer.querySelectorAll('ul'), (element) => {
          content += element.innerHTML.trim();
        });
        Array.prototype.forEach.call(infoContainer.querySelectorAll('li'), (element) => {
          content += element.innerHTML.trim();
        });

        if ((content.length > 0) && !/WMS\s+server\s+error/i.test(info)) {
          res = true;
        }
        break;

      case 'application/vnd.ogc.gml': // ol.format.GML (http://openlayers.org/en/v3.9.0/apidoc/ol.format.GML.html)
        const formater = new ol.format.WFS();
        const features = formater.readFeatures(info);
        res = (features.length > 0);
        break;

      case 'text/plain': // exp reg
        if (!/returned\s+no\s+results/i.test(info) && !/features\s+were\s+found/i.test(info) && !/:$/i.test(info)) {
          res = true;
        }
        break;
      default:
    }
    return res;
  }

  /**
   * This function formats the response
   *
   * @param {string} info - Information to formatting
   * @param {string} formato - Specific format
   * @param {string} layername - Layer name
   * @returns {string} information - Formatted information
   * @private
   * @function
   */
  formatInfo(info, formato, layerName) {
    let formatedInfo = null;
    switch (formato) {
      case 'text/html': // ex
        formatedInfo = info;
        break;
      case 'application/vnd.ogc.gml': // ol.format.GML (http://openlayers.org/en/v3.9.0/apidoc/ol.format.GML.html)
        // let formater = new ol.format.GML();
        // let feature = formater.readFeatures(info)[0];
        const formater = new ol.format.WFS();
        const features = formater.readFeatures(info);
        formatedInfo = '';
        features.forEach((feature) => {
          const attr = feature.getKeys();
          formatedInfo += '<div class=\'divinfo\'>';
          formatedInfo += `<table class='api-idee-table'><tbody><tr><td class='header' colspan='3'>' ${IDEE.utils.beautifyAttribute(layerName)} '</td></tr>'`;
          for (let i = 0, ilen = attr.length; i < ilen; i += 1) {
            const attrName = attr[i];
            const attrValue = feature.get(attrName);

            formatedInfo += '<tr><td class="key"><b>';
            formatedInfo += IDEE.utils.beautifyAttribute(attrName);
            formatedInfo += '</b></td><td class="value">';
            formatedInfo += attrValue;
            formatedInfo += '</td></tr>';
          }
          formatedInfo += '</tbody></table></div>';
        });
        break;
      case 'text/plain': // exp reg
        if (regExs.gsResponse.test(info)) {
          formatedInfo = this.txtToHtmlGeoserver(info, layerName);
        } else {
          formatedInfo = this.txtToHtmlMapserver(info, layerName);
        }
        break;
      default:
    }
    return formatedInfo;
  }

  /**
   * This function indicates whether the format is accepted by the layer - Specific format text/html
   *
   * @param {string} info - Response to consult layer
   * @param {string} formato - Specific format
   * @returns {boolean} unsupported - It indicates whether the format is accepted
   * @private
   * @function
   */
  static unsupportedFormat(info, formato) {
    let unsupported = false;
    if (formato === 'text/html') {
      unsupported = regExs.msUnsupportedFormat.test(info);
    }
    return unsupported;
  }

  /**
   * This function return formatted information. Specific Geoserver
   *
   * @private
   * @function
   * @param {string} info - Information to formatting
   * @param {string} layername - Layer name
   * @returns {string} html - Information formated
   */
  txtToHtmlGeoserver(info, layerName) {
    // get layer name from the header
    // let layerName = info.replace(/[\w\s\S]*\:(\w*)\'\:[\s\S\w]*/i, "$1");
    // remove header
    let infoVar = info;

    infoVar = infoVar.replace(/[\w\s\S]*':/i, '');

    infoVar = infoVar.replace(/---(-*)(n+)---(-*)/g, '#newfeature#');

    const attrValuesString = infoVar.split('\n');

    let html = '<div class=\'divinfo\'>';

    // build the table
    html += `<table class='api-idee-table'><tbody><tr><td class='header' colspan='3'>${IDEE.utils.beautifyAttribute(layerName)}</td></tr>`;

    for (let i = 0, ilen = attrValuesString.length; i < ilen; i += 1) {
      const attrValueString = attrValuesString[i].trim();
      if (attrValueString.indexOf('=') !== -1) {
        const attrValue = attrValueString.split('=');
        const attr = attrValue[0].trim();
        let value = '-';
        if (attrValue.length > 1) {
          value = attrValue[1].trim();
          if (value.length === 0 || value === 'null') {
            value = '-';
          }
        }

        if (regExs.gsGeometry.test(attr) === false) {
          html += '<tr><td class="key"><b>';
          html += IDEE.utils.beautifyAttribute(attr);
          html += '</b></td><td class="value">';
          html += value;
          html += '</td></tr>';
        }
      } else if (regExs.gsNewFeature.test(attrValueString)) {
        // set new header
        html += `<tr><td class="header" colspan="3">${IDEE.utils.beautifyAttribute(layerName)}</td></tr>`;
      }
    }

    html += '</tbody></table></div>';

    return html;
  }

  /**
   * This function return formatted information. Specific Mapserver
   *
   * @private
   * @function
   * @param {string} info - Information to formatting
   * @returns {string} html - Information formated
   */
  txtToHtmlMapserver(info) {
    let infoVar = info;
    // remove header
    infoVar = infoVar.replace(/[\w\s\S]*(layer)/i, '$1');

    // get layer name
    const layerName = infoVar.replace(/layer(\s*)'(\w+)'[\w\s\S]*/i, '$2');

    // remove layer name
    infoVar = infoVar.replace(/layer(\s*)'(\w+)'([\w\s\S]*)/i, '$3');

    // remove feature number
    infoVar = infoVar.replace(/feature(\s*)(\w*)(\s*)(:)([\w\s\S]*)/i, '$5');

    // remove simple quotes
    infoVar = infoVar.replace(/'/g, '');

    // replace the equal (=) with (;)
    infoVar = infoVar.replace(/=/g, ';');

    const attrValuesString = infoVar.split('\n');

    let html = '';
    const htmlHeader = `<table class='api-idee-table'><tbody><tr><td class='header' colspan='3'>${IDEE.utils.beautifyAttribute(layerName)}</td></tr>`;

    for (let i = 0, ilen = attrValuesString.length; i < ilen; i += 1) {
      const attrValueString = attrValuesString[i].trim();
      const nextAttrValueString = attrValuesString[i] ? attrValuesString[i].trim() : '';

      const attrValue = attrValueString.split(';');
      const attr = attrValue[0].trim();
      let value = '-';
      if (attrValue.length > 1) {
        value = attrValue[1].trim();
        if (value.length === 0) {
          value = '-';
        }
      }

      if (attr.length > 0) {
        if (regExs.msNewFeature.test(attr)) {
          if ((nextAttrValueString.length > 0)
            && !regExs.msNewFeature.test(nextAttrValueString)) {
            // set new header
            html += `<tr><td class='header' colspan='3'>${IDEE.utils.beautifyAttribute(layerName)}</td><td></td></tr>`;
          }
        } else {
          html += '<tr><td class="key"><b>';
          html += IDEE.utils.beautifyAttribute(attr);
          html += '</b></td><td class="value">';
          html += value;
          html += '</td></tr>';
        }
      }
    }

    if (html.length > 0) {
      html = `${htmlHeader + html}</tbody></table>`;
    }

    return html;
  }

  /**
   * This function displays information in a popup
   *
   * @private
   * @function
   * @param {array<object>} layerNamesUrls - Consulted layers
   * @param {array} coordinate - Coordinate position onClick
   * @param {olMap} olMap - Map

   */
  showInfoFromURL_(layerNamesUrls, coordinate, olMap) {
    const htmlAsText = IDEE.template.compileSync(informationPopupTemplate, {
      vars: {
        info: getValue('querying'),
      },
      parseToHtml: false,
    });

    const infos = [];
    const formato = String(this.format_);
    let contFull = 0;
    const loadingInfoTab = {
      icon: 'g-cartografia-info',
      title: POPUP_TITLE,
      content: htmlAsText,
    };
    let popup = this.facadeMap_.getPopup();
    // Se desactiva el movimiento para los casos que no encuentra
    // información y se muestra el mensaje de no hay información
    if (IDEE.config.MOVE_MAP_EXTRACT) {
      IDEE.config('MOVE_MAP_EXTRACT', false);
      this.popupMove_ = true;
    }
    if (IDEE.utils.isNullOrEmpty(popup)) {
      popup = new IDEE.Popup();
      popup.addTab(loadingInfoTab);
      this.facadeMap_.addPopup(popup, coordinate);
    } else {
      const hasExternalContent = popup.getTabs()
        .some((tab) => tab.title !== POPUP_TITLE);
      if (!hasExternalContent) {
        this.facadeMap_.removePopup();
        popup = new IDEE.Popup();
        popup.addTab(loadingInfoTab);
        this.facadeMap_.addPopup(popup, coordinate);
      } else {
        popup.addTab(loadingInfoTab);
      }
    }
    layerNamesUrls.forEach((layerNameUrl) => {
      const url = layerNameUrl.url.replace('row=-', 'row=').replace('col=-', 'col=');
      const layerName = layerNameUrl.layer;
      // IDEE.proxy(false);
      IDEE.remote.get(url).then((response) => {
        popup = this.facadeMap_.getPopup();
        if (response.code === 200) {
          const info = this.parseCSSInfo(response.text);
          if (InformationControl.insert(info, formato) === true) {
            const formatedInfo = this.formatInfo(info, formato, layerName);
            infos.push({ formatedInfo, layerName });
          } else if (InformationControl.unsupportedFormat(info, formato)) {
            infos.push({
              formatedInfo: getValue('unsupported_format'),
              layerName,
            });
          }
        }

        contFull += 1;
        if (layerNamesUrls.length === contFull && !IDEE.utils.isNullOrEmpty(popup)) {
          popup.removeTab(loadingInfoTab);
          if (infos.length === 0) {
            popup.addTab({
              icon: 'g-cartografia-info',
              title: POPUP_TITLE,
              content: getValue('no_info'),
            });
          } else {
            const popupContent = IDEE.template.compileSync(informationLayersTemplate, {
              vars: {
                layers: infos,
                info_of: getValue('info_of'),
              },
              parseToHtml: false,
            });
            popup.addTab({
              icon: 'g-cartografia-info',
              title: POPUP_TITLE,
              content: popupContent,
              listeners: [{
                selector: '.m-information-content-info div.m-arrow-right',
                all: true,
                type: 'click',
                callback: (e) => this.toogleSection(e),
              }, {
                selector: '.m-information-content-info div:nth-child(2) p',
                all: true,
                type: 'click',
                callback: (e) => this.toogleSection(e),
              }],
            });
            if (this.opened_ === 'all') {
              setTimeout(() => {
                document.querySelectorAll('.m-information-content-info-body').forEach((elem) => {
                  elem.classList.remove('m-content-collapsed');
                });
              }, 100);
            } else if (this.opened_ === 'one' && layerNamesUrls.length === 1) {
              setTimeout(() => {
                document.querySelector('.m-information-content-info-body').classList.remove('m-content-collapsed');
              }, 100);
            }
            this.movePopup_(this.facadeMap_);
          }
          // IDEE.proxy(true);
        }
      }).catch((err) => {
        // IDEE.proxy(true);
      });
    });
    this.popup_ = popup;
  }

  /**
   * This functions handle the close/open beahaviour of the sections feature info
   * @function
   */
  toogleSection(e) {
    let { target } = e;
    let { parentElement } = target.parentElement;
    if (!parentElement.classList.contains('m-information-content-info')) {
      if (parentElement.classList.contains('m-information-content-info-header')) {
        parentElement = parentElement.parentElement;
      } else {
        parentElement = parentElement.parentElement.parentElement;
      }

      target = parentElement.querySelector('.m-information-content-info-header div:nth-child(1)');
    }

    const content = parentElement.querySelector('.m-information-content-info-body');
    if (content.classList.contains('m-content-collapsed')) {
      content.classList.remove('m-content-collapsed');
      target.classList.remove('m-arrow-right');
      target.classList.add('m-arrow-down');
      const coordinates = this.popup_.getCoordinate();
      // if (!IDEE.utils.isNullOrEmpty(this.popup_.getImpl().panIntoView)) {
      this.popup_.getImpl().panIntoView(coordinates);
      // }
    } else {
      content.classList.add('m-content-collapsed');
      target.classList.add('m-arrow-right');
      target.classList.remove('m-arrow-down');
    }
  }

  /**
   * Mueve el popup cuando esta configurado
   * en IDEE.config('MOVE_MAP_EXTRACT', true);
   * @function
   */
  movePopup_(map) {
    if (this.popupMove_ && window.innerWidth > 768) {
      const center = IDEE.utils.returnPositionHtmlElement('m-popup', map);
      setTimeout(() => {
        map.getMapImpl()
          .getView()
          .animate({ zoom: map.getZoom(), center, duration: 1000 });

        // Se vuelve a poner el IDEE.config como estaba
        if (this.popupMove_) IDEE.config('MOVE_MAP_EXTRACT', true);
        this.popupMove_ = false;
      }, 100);
    }
  }

  /**
   * function remove the event 'click'
   *
   * @public
   * @function
   * @api stable
   * @export
   */
  getElement() {
    return this.element;
  }

  parseCSSInfo(text) {
    let newText = text;
    try {
      let styleTag = '';
      if (text.indexOf('<style type="text/css">') > -1) {
        styleTag = '<style type="text/css">';
      } else if (text.indexOf('<style>') > -1) {
        styleTag = '<style>';
      }

      if (styleTag !== '') {
        const parts = text.split(styleTag);
        const init = parts[0];
        const restAfterStyle = parts.slice(1).join(styleTag);
        const subParts = restAfterStyle.split('</style>');
        const styleContent = subParts[0].trim();
        const finish = subParts.slice(1).join('</style>');
        const styleParts = [];
        const rules = styleContent.split('}');
        rules.forEach((rule) => {
          if (rule.trim().length > 0) {
            const ruleParts = rule.split('{');
            if (ruleParts.length === 2) {
              const selectors = ruleParts[0].trim();
              const properties = ruleParts[1].trim();
              const prefix = '.m-information-content-info .m-information-content-info-body';
              const processedSelectors = selectors.split(',').map((s) => {
                const item = s.trim();
                if (item.indexOf('.m-information-content-info') === 0 || item.length === 0) {
                  return item;
                }
                return `${prefix} ${item}`;
              });
              styleParts.push(`\n ${processedSelectors.join(', ')} {\n  ${properties}\n }`);
            }
          }
        });
        const newStyle = styleParts.join('');
        newText = `${init}${styleTag}${newStyle}\n</style>${finish}`;
      }
      if (newText.indexOf('<link') > -1) {
        const linkBlock = newText.split('<link');
        let resultNoLinks = linkBlock[0];
        for (let i = 1; i < linkBlock.length; i += 1) {
          const contentTag = linkBlock[i].split('>')[0];
          if (contentTag.indexOf('stylesheet') > -1 || contentTag.indexOf('.css') > -1) {
            const afterClosing = linkBlock[i].split('>');
            afterClosing.shift();
            resultNoLinks += afterClosing.join('>');
          } else {
            resultNoLinks += `<link${linkBlock[i]}`;
          }
        }
        newText = resultNoLinks;
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Error en parseCSSInfo:', err);
      newText = text;
    }

    return newText;
  }
}
