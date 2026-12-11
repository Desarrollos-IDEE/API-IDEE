/**
 * @module IDEE/control/CreationControl
 */
import CreationImplControl from 'impl/creationcontrol';
import template from '../../templates/creation';
import { getValue } from './i18n/language';
import { renderSnapOptions, getToolSnapOptions, getSnapLayers } from './snapoptions';
import openDataIDEEFormDialog from './dataideeformdialog';
import { featureStyleValue, setFeatureStyleValue, styleForGeometry } from './featurestyle';
import {
  DRAWING,
  SNAPPING,
  createImplementation,
  implementsContracts,
  supportsContracts,
} from './contracts';

const DEFAULT_FONT_COLOR = '#71a7d3';
const DEFAULT_FONT_FAMILY = 'Arial';
const DEFAULT_SIZE = 12;
const DEFAULT_COLOR = '#71a7d3';
const DEFAULT_THICKNESS = 6;

/**
 * Contracts required from the platform implementation of the creation control
 * (SNAPPING is optional).
 * @const
 * @type {Array<Array<String>>}
 */
const CONTRACTS = [DRAWING];

export default class CreationControl extends IDEE.Control {
  /**
   * Indicates whether the platform of the build provides the implementation of this control.
   *
   * @public
   * @function
   * @returns {Boolean} true if the implementation fulfils the contracts of this control
   * @api
   */
  static isSupported() {
    return supportsContracts(CreationImplControl, CONTRACTS);
  }

  /**
   * @classdesc
   * Main constructor of the class. Creates a PluginControl
   * control
   *
   * @constructor
   * @extends {IDEE.Control}
   * @param {IDEE.Map} map
   * @param {VectorsManagementControl} managementControl
   * @api stable
   */
  constructor(map, managementControl) {
    // 1. checks if the implementation fulfils the contracts of this control
    const impl = createImplementation(
      CreationImplControl,
      CONTRACTS,
      'exception.impl_creationcontrol',
      map,
    );

    // 2. implementation of this control
    super('Creation', impl);

    // facade control goes to impl as reference param
    impl.facadeControl = this;

    this.map_ = map;

    /**
     * vectorsmanagementcontrol to comunicate with others controls
     */
    this.managementControl_ = managementControl;

    /**
     * Template
     * @public
     * @type { HTMLElement }
     */
    this.template = null;

    /**
     * Selected layer
     */
    this.layer_ = null;
    this.dataideePreviewLayer_ = null;

    /**
     * Checks if point drawing tool is active.
     * @private
     * @type {Boolean}
     */
    this.isPointActive = false;

    /**
     * Checks if located point drawing tool is active.
     * @private
     * @type {Boolean}
     */
    this.isLocatedPointActive = false;

    /**
     * Checks if line drawing tool is active.
     * @private
     * @type {Boolean}
     */
    this.isLineActive = false;

    /**
     * Checks if polygon drawing tool is active.
     * @private
     * @type {Boolean}
     */
    this.isPolygonActive = false;

    /**
     * Checks if figure drawing tool is active.
     * @private
     * @type {Boolean}
     */
    this.isFigureActive = false;

    /**
     * Checks if text drawing tool is active.
     * @private
     * @type {Boolean}
     */
    this.isTextActive = false;

    /**
     * Selected api-idee feature
     * @private
     * @type {IDEE.feature}
     */
    this.feature = undefined;

    /**
     * Current geometry type selected for drawing.
     * @private
     * @type {String}
     */
    this.geometry = undefined; // Point, LineString, Polygon
  }

  /**
   * This functions active control
   *
   * @public
   * @function
   * @param {Node} html
   * @api
   */
  active(html) {
    this.template = IDEE.template.compileSync(template, {
      vars: {
        editingSession: this.managementControl_.isEditingLayer(),
        translations: {
          editing_edit: getValue('editing_edit'),
          creationLayer: getValue('creationLayer'),
          creationPoint: getValue('creationPoint'),
          creationCoordPoint: getValue('creationCoordPoint'),
          creationLine: getValue('creationLine'),
          creationPolygon: getValue('creationPolygon'),
          creationFigure: getValue('creationFigure'),
          creationText: getValue('creationText'),
          creationLongitude: getValue('creationLongitude'),
          creationLatitude: getValue('creationLatitude'),
          draw: getValue('draw'),
          cuadrilatero: getValue('cuadrilatero'),
          circulo: getValue('circulo'),
          triangulo: getValue('triangulo'),
          pentagono: getValue('pentagono'),
          hexagono: getValue('hexagono'),
          irregular: getValue('irregular'),
          srsGeographic: getValue('srs.geographic'),
          srsUtmZone: getValue('srs.utmZone'),
        },
      },
    });
    html.querySelector('#m-vectorsmanagement-controls').appendChild(this.template);
    this.initializeLayers();
    this.addEvents();
    this.managementControl_.accessibilityTab(this.template);
    this.managementControl_.mountEditingSection(this.template);
    this.managementControl_.updateEditingAvailability();
  }

  /**
   * Adds selection layer to map.
   * @public
   * @function
   * @api
   */
  initializeLayers() {
    this.managementControl_.getFeatureSelection().getLayer();
    this.layer_.extract = false;
  }

  /**
   * This function adds events to template buttons.
   * @public
   * @function
   * @api
   */
  addEvents() {
    this.template.querySelector('#pointdrawing').addEventListener('click', (evt) => this.geometryBtnClick('Point'));

    this.template.querySelector('#pointlocateddrawing').addEventListener('click', (evt) => this.geometryBtnClick('LocatedPoint'));

    this.template.querySelector('#linedrawing').addEventListener('click', (evt) => this.geometryBtnClick('LineString'));

    this.template.querySelector('#polygondrawing').addEventListener('click', (evt) => this.geometryBtnClick('Polygon'));

    this.template.querySelector('#figuredrawing').addEventListener('click', (evt) => this.geometryBtnClick('Figure'));

    this.template.querySelector('#textdrawing').addEventListener('click', (evt) => this.geometryBtnClick('Text'));

    this.template.querySelector('#m-point-coordinates-srs').addEventListener('change', this.srsChangeEvent);

    this.template.querySelector('#m-vectormanagement-coordinates-draw').addEventListener('click', this.drawPointCoords.bind(this));

    const changeFigure = () => this.getImpl().changeFigure(this.getFigure_());
    this.template.querySelector('#figuresSelector').addEventListener('change', changeFigure);
    this.template.querySelector('#m-vectorsmanagement-irregularFigure').addEventListener('change', changeFigure);
  }

  /**
   * Figura elegida en las herramientas de figuras.
   * @private
   * @function
   * @returns {{sides: Number, irregular: Boolean}} Lados de la figura e indicación de si
   * puede deformarse (irregular) en lugar de mantener sus proporciones.
   */
  getFigure_() {
    return {
      sides: parseInt(this.template.querySelector('#figuresSelector').value, 10),
      irregular: this.template.querySelector('#m-vectorsmanagement-irregularFigure').checked,
    };
  }

  suspendDrawingForAttributeForm_() {
    if (this.isFigureActive) this.getImpl().removeFigureDrawInteraction();
    else this.getImpl().removeDrawInteraction();
    this.template.querySelectorAll('.activated').forEach((button) => button.classList.remove('activated'));
    this.managementControl_.removeSelectedFeatures();
    this.isPointActive = false;
    this.isLocatedPointActive = false;
    this.isLineActive = false;
    this.isPolygonActive = false;
    this.isTextActive = false;
    this.isFigureActive = false;
  }

  setDrawingSourceForCurrentMode_() {
    if (!this.managementControl_.hasActiveEditingSession()) {
      this.getImpl().setLayer(this.layer_);
      return;
    }
    if (!this.dataideePreviewLayer_) {
      this.dataideePreviewLayer_ = new IDEE.layer.Vector({
        extract: false,
        name: 'dataidee-creation-preview',
      }, { displayInLayerSwitcher: false });
      this.map_.addLayers(this.dataideePreviewLayer_);
      this.dataideePreviewLayer_.setZIndex(1044);
    }
    this.getImpl().setLayer(this.dataideePreviewLayer_);
  }

  clearDataIDEEPreview_() {
    if (this.dataideePreviewLayer_) {
      this.getImpl().clearLayer(this.dataideePreviewLayer_);
    }
    this.setDrawingSourceForCurrentMode_();
  }

  openDataIDEECreationForm_(drawn) {
    const feature = this.toEditingGeometry_(drawn);
    this.suspendDrawingForAttributeForm_();
    const opened = openDataIDEEFormDialog({
      session: this.managementControl_.getActiveEditingSession(),
      unavailableReason: this.managementControl_.getEditingCapabilities()?.form?.reason,
      feature,
      mode: 'create',
      onApplied: (applied) => {
        this.clearDataIDEEPreview_();
        this.layer_.addFeatures(applied);
      },
      onCancelled: () => this.clearDataIDEEPreview_(),
    });
    if (!opened) this.clearDataIDEEPreview_();
  }

  /**
   * Feature with the geometry type that the layer of the session stores: a drawn point, line
   * or polygon becomes a single-part multipoint, multiline or multipolygon when its
   * collection only accepts the multipart type. The preview keeps the drawn feature, which
   * has the same shape, until the form is applied or cancelled.
   * @private
   * @function
   * @param {IDEE.Feature} feature Drawn feature
   * @returns {IDEE.Feature} Feature to create
   */
  toEditingGeometry_(feature) {
    const type = feature.getGeometry().type;
    const editingType = this.managementControl_.getEditingGeometryType(type);
    if (!editingType || editingType === type) return feature;
    return this.getImpl().createMultiGeometryFeature(
      editingType,
      [feature.getGeometry().coordinates],
    );
  }

  /**
   * This function process change event of located point srs selector.
   * @public
   * @function
   * @param {Event} evt
   * @api
   */
  srsChangeEvent(evt) {
    const units = evt.target.selectedOptions[0].dataset.units;
    const utmCoords = document.querySelector('#m-point-coordinates-utm');
    const latlonCoords = document.querySelector('#m-point-coordinates-latlon');
    if (units === 'd') {
      if (!utmCoords.classList.contains('closed')) {
        utmCoords.classList.add('closed');
      }
      if (latlonCoords.classList.contains('closed')) {
        latlonCoords.classList.remove('closed');
      }
    } else if (units === 'm') {
      if (!latlonCoords.classList.contains('closed')) {
        latlonCoords.classList.add('closed');
      }
      if (utmCoords.classList.contains('closed')) {
        utmCoords.classList.remove('closed');
      }
    }
  }

  /**
   * This function draw point with coordinates.
   * @public
   * @function
   * @api
   */
  drawPointCoords() {
    const selectedSrs = this.template.querySelector('#m-point-coordinates-srs').selectedOptions[0];
    const srs = selectedSrs.value;
    const units = selectedSrs.dataset.units;
    let x;
    let y;

    if (units === 'd') {
      x = this.template.querySelector('#LON').value;
      y = this.template.querySelector('#LAT').value;
    } else {
      x = this.template.querySelector('#UTM-X').value;
      y = this.template.querySelector('#UTM-Y').value;
    }

    if (x !== undefined && x.length > 0
      && y !== undefined && y.length > 0) {
      const parsedX = parseFloat(x);
      const parsedY = parseFloat(y);
      if (!Number.isNaN(parsedX) && !Number.isNaN(parsedY)) {
        const coordinates = [parsedX, parsedY];
        this.feature = this.getImpl().createPointFeature(coordinates, srs);
        if (this.managementControl_.hasActiveEditingSession()) {
          this.setDrawingSourceForCurrentMode_();
          this.getImpl().addFeatureToVectorSource(this.feature);
          this.geometry = 'Point';
          this.openDataIDEECreationForm_(this.feature);
        } else {
          this.addAndSelectFeature(this.feature);
        }
        this.map_.setCenter(this.feature.getGeometry().coordinates);
        // this.setFeatureStyle(this.feature, 'Point');
      } else {
        IDEE.dialog.error(getValue('exception.formatocoord'));
      }
    } else {
      IDEE.dialog.error(getValue('exception.introduzcoord'));
    }
  }

  /**
   * This function deactivates the activated control
   * before activating another
   *
   * @public
   * @function
   * @param {Node} html
   * @param {String} control
   * @api
   */
  deactiveBtn(html, control) {
    const active = this.getControlActive(html);
    let clickActivate = false;
    if (!active) {
      return clickActivate;
    }

    if (active) {
      if (active.id === `${control}`) {
        clickActivate = true;
      }
      if (active.id === 'pointlocateddrawing') {
        this.template.querySelector('#m-point-coordinates').classList.add('closed');
      } else if (active.id === 'textdrawing') {
        this.template.querySelector('#m-text-draw').classList.add('closed');
      } else if (active.id === 'figuredrawing') {
        this.template.querySelector('#m-figuretools').classList.add('closed');
      }

      active.classList.remove('activated');
    }

    return clickActivate;
  }

  /**
   * This function returns node button of active control.
   *
   * @public
   * @function
   * @param {Node} html plugin template
   * @api stable
   */
  getControlActive(html) {
    if (html.querySelectorAll('.m-vectorsmanagement-creation-container>#creationBtns .activated').length === 0) {
      return false;
    }
    return html.querySelectorAll('.m-vectorsmanagement-creation-container>#creationBtns .activated')[0];
  }

  /**
   * Checks if any drawing button is active and deactivates it,
   * deleting drawing interaction. The last created feature remains selected.
   * @public
   * @function
   * @api
   */
  deactivateDrawing() {
    if (this.isPointActive || this.isLocatedPointActive || this.isLineActive
      || this.isPolygonActive || this.isTextActive || this.isFigureActive) {
      if (this.isLocatedPointActive) {
        this.template.querySelector('#m-point-coordinates').classList.add('closed');
      } if (this.isFigureActive) {
        this.template.querySelector('#m-figuretools').classList.add('closed');
        this.getImpl().removeFigureDrawInteraction();
      } else {
        if (this.isTextActive) {
          this.template.querySelector('#m-text-draw').classList.add('closed');
        }
        this.getImpl().removeDrawInteraction();
      }

      if (this.feature !== undefined && featureStyleValue(this.feature, 'label') !== undefined) {
        setFeatureStyleValue(this.feature, 'fill.opacity', 0);
      }

      this.feature = undefined;
      this.isPointActive = false;
      this.isLocatedPointActive = false;
      this.isLineActive = false;
      this.isPolygonActive = false;
      this.isFigureActive = false;
      this.isTextActive = false;
      const activeControl = this.getControlActive(this.template);
      if (activeControl) {
        activeControl.classList.remove('activated');
      }
    }
  }

  /**
   * Hides/shows tools menu and de/activates drawing.
   * @public
   * @function
   * @api
   * @param {Boolean} clickedGeometry - i.e.isPointActive
   * @param {String} drawingDiv - i.e.pointdrawing
   * @param {String} geometry - geometry type
   */
  activationManager(clickedGeometry, drawingDiv, geometry) {
    // if drawing is active
    if (this[clickedGeometry]) {
      this.deactivateDrawing();
      this[clickedGeometry] = false;
      this.geometry = undefined;
      document.getElementById(drawingDiv).classList.remove('activated');
    } else {
      this.deactivateDrawing();
      this[clickedGeometry] = true;
      this.geometry = geometry;
      document.getElementById(drawingDiv).classList.add('activated');
    }
  }

  /**
   * Shows/hides tools template and
   * adds/removes draw interaction.
   * @public
   * @function
   * @api
   * @param {String} geometry - clicked button geometry type
   */
  geometryBtnClick(geometry) {
    const buttonId = {
      Point: 'pointdrawing',
      LocatedPoint: 'pointlocateddrawing',
      LineString: 'linedrawing',
      Polygon: 'polygondrawing',
      Figure: 'figuredrawing',
      Text: 'textdrawing',
    }[geometry];
    const button = this.template.querySelector(`#${buttonId}`);
    if (!button || button.hidden || button.disabled) return;
    switch (geometry) {
      case 'Point':
        this.activationManager('isPointActive', 'pointdrawing', geometry);
        break;
      case 'LocatedPoint':
        this.activationManager('isLocatedPointActive', 'pointlocateddrawing', geometry);
        break;
      case 'LineString':
        this.activationManager('isLineActive', 'linedrawing', geometry);
        break;
      case 'Polygon':
        this.activationManager('isPolygonActive', 'polygondrawing', geometry);
        break;
      case 'Figure':
        this.activationManager('isFigureActive', 'figuredrawing', 'Polygon');
        break;
      case 'Text':
        this.activationManager('isTextActive', 'textdrawing', 'Point');
        break;
      default:
    }

    if (this.isPointActive || this.isLocatedPointActive || this.isLineActive
      || this.isPolygonActive || this.isFigureActive || this.isTextActive) {
      this.setDrawingSourceForCurrentMode_();
    }

    const tool = this.isFigureActive ? 'Figure' : this.geometry;
    const snapOptions = getToolSnapOptions(tool, this.managementControl_.snapOptions);
    if (this.isPointActive || this.isLocatedPointActive || this.isLineActive
      || this.isPolygonActive || this.isFigureActive || this.isTextActive) {
      if (this.isTextActive) {
        this.template.querySelector('#textContent').value = '';
        this.template.querySelector('#m-text-draw').classList.remove('closed');
      } else if (this.isLocatedPointActive) {
        this.template.querySelector('#m-point-coordinates').classList.remove('closed');
      } else if (this.isFigureActive) {
        this.template.querySelector('#m-figuretools').classList.remove('closed');
        this.getImpl().addFigureInteraction(snapOptions, this.getFigure_());
      }

      if (geometry !== 'LocatedPoint' && geometry !== 'Figure') {
        this.getImpl().addDrawInteraction(this.geometry, snapOptions);
      }
    }

    const snapPanel = this.template.querySelector('#m-vectorsmanagement-creation-snap');
    if (this.isPointActive || this.isLineActive || this.isPolygonActive
      || this.isFigureActive || this.isTextActive) {
      this.renderSnapOptions(tool);
      snapPanel.classList.remove('closed');
    } else {
      snapPanel.classList.add('closed');
    }
  }

  /**
   * Renders snap options panel for the active tool.
   * @public
   * @function
   * @param {String} tool active tool (Point, LineString, Polygon, Figure)
   * @api
   */
  renderSnapOptions(tool) {
    const container = this.template.querySelector('#m-vectorsmanagement-creation-snap');
    const { snapOptions } = this.managementControl_;
    renderSnapOptions(container, 'creation', tool, snapOptions, (options) => {
      if (implementsContracts(this.getImpl(), SNAPPING)) {
        this.getImpl().updateSnap(options);
      }
    });
  }

  /**
   * Sets the layer selected for management
   * @public
   * @function
   * @api
   * @param {IDEE.layer} layer
   */
  setLayer(layer) {
    this.layer_ = layer;
    this.clearDataIDEEPreview_();
  }

  /**
   * This function returns the layer selected for management
   *
   * @public
   * @function
   * @api stable
   */
  getLayer() {
    return this.layer_;
  }

  /**
   * Este método devuelve las capas vectoriales del mapa, distintas de la gestionada, a las
   * que puede ajustarse el dibujo.
   *
   * @public
   * @function
   * @returns {Array<IDEE.layer.Vector>} Capas vectoriales.
   */
  getSnapLayers() {
    return getSnapLayers(this.map_, this.layer_);
  }

  /**
   * After draw interaction event is over,
   * updates feature style, inputs, adds feature to draw layer
   * and selects it.
   * @public
   * @function
   * @api
   * @param {{feature: IDEE.Feature}} event - feature drawn by the implementation
   */
  onDraw(event) {
    // const lastFeature = this.feature;
    this.hideTextPoint();
    this.feature = event.feature;
    this.geometry = this.feature.getGeometry().type;

    if (this.geometry === 'Point' && this.isTextActive) {
      this.updateGlobalsWithInput();
      /*
      if (lastFeature !== undefined) {
        console.log('lastFeature !== undefined');
        this.textContent = 'Texto';
      }
      */
      this.setTextStyle();
    } /* else {
      this.setFeatureStyle(this.feature, this.geometry);
    } */
    if (this.managementControl_.hasActiveEditingSession()) {
      this.openDataIDEECreationForm_(this.feature);
      return;
    }
    this.addAttributesToFeature();
    this.addAndSelectFeature(this.feature);
  }

  /**
   * Adds a created feature to the layer and selects it.
   * @private
   * @function
   * @param {IDEE.Feature} feature
   * @returns {Boolean} true if the feature has been added
   */
  addAndSelectFeature(feature) {
    this.layer_.addFeatures(feature);
    if (!this.getImpl().hasFeature(feature)) {
      this.layer_.removeFeatures(feature);
      return false;
    }
    this.managementControl_.getFeatureSelection().select([feature]);
    return true;
  }

  /**
   * Adds same attributes that have features created to new feature
   * @public
   * @function
   * @api
   */
  addAttributesToFeature() {
    const features = this.layer_.getFeatures();
    if (features.length > 0 && features[0].getAttributes()) {
      const keys = Object.keys(features[0].getAttributes());
      const attributes = {};
      keys.forEach((k) => {
        attributes[k] = '';
      });
      this.feature.setAttributes(attributes);
    }
  }

  /**
   * Add drawed feature to layer and selects it
   * @public
   * @function
   * @api
   * @param {{feature: IDEE.Feature}} event - figure drawn by the implementation
   */
  onDrawFigure(event) {
    this.feature = event.feature;
    this.geometry = this.feature.getGeometry().type;
    if (this.managementControl_.hasActiveEditingSession()) {
      this.openDataIDEECreationForm_(this.feature);
      return;
    }
    this.addAttributesToFeature();
    this.addAndSelectFeature(this.feature);
  }

  /**
   * Hides point associated to text feature.
   * @public
   * @function
   * @api
   */
  hideTextPoint() {
    if (this.geometry === 'Point' && this.feature
      && featureStyleValue(this.feature, 'label') !== undefined) {
      setFeatureStyleValue(this.feature, 'fill.opacity', 0);
    }
  }

  /**
   * Updates global text drawing variables with current input values.
   * @public
   * @function
   * @api
   */
  updateGlobalsWithInput() {
    const textInput = document.querySelector('#m-text-draw #textContent');
    this.textContent = textInput.value === '' ? 'Texto' : textInput.value;
  }

  /**
   * Sets style for text feature.
   * @public
   * @function
   * @api
   */
  setTextStyle() {
    let fontProperties;

    if (String(featureStyleValue(this.feature, 'label.font') || '').split(' ')[0] === 'bold') {
      fontProperties = `bold ${DEFAULT_SIZE}px ${DEFAULT_FONT_FAMILY}`;
    } else {
      fontProperties = `${DEFAULT_SIZE}px ${DEFAULT_FONT_FAMILY}`;
    }

    this.feature.setStyle(styleForGeometry('Point', {
      radius: 3,
      fill: {
        color: '#ff5733',
        opacity: 1,
      },
      stroke: {
        color: '#fdfefe',
        width: 0,
      },
      label: {
        text: this.textContent,
        font: fontProperties,
        color: DEFAULT_FONT_COLOR,
      },
    }));
  }

  /**
   * Sets style for a point, line or polygon feature
   * @public
   * @function
   * @api
   * @param {IDEE.Feature} feature
   * @param {String} geometryType - Point / LineString / Polygon
   */
  setFeatureStyle(feature, geometryType) {
    switch (geometryType) {
      case 'Point':
      case 'MultiPoint':
        feature.setStyle(styleForGeometry(geometryType, {
          radius: DEFAULT_THICKNESS,
          fill: {
            color: DEFAULT_COLOR,
          },
          stroke: {
            color: DEFAULT_COLOR,
            width: 2,
          },
        }));
        break;
      case 'LineString':
      case 'MultiLineString':
        feature.setStyle(styleForGeometry(geometryType, {
          stroke: {
            color: DEFAULT_COLOR,
            width: DEFAULT_THICKNESS,
          },
        }));
        break;
      case 'Polygon':
      case 'MultiPolygon':
        feature.setStyle(styleForGeometry(geometryType, {
          fill: {
            color: DEFAULT_COLOR,
            opacity: 0.2,
          },
          stroke: {
            color: DEFAULT_COLOR,
            width: DEFAULT_THICKNESS,
          },
        }));
        break;
      default:
        throw new Error(getValue('exception.geometrianoencontrar'));
    }
  }

  /**
   * Selects the last created feature, emphasizing it.
   * @public
   * @function
   * @api
   */
  emphasizeSelectedFeature() {
    this.managementControl_.getFeatureSelection().select([this.feature]);
  }

  /**
   * This function destroys this control
   *
   * @public
   * @function
   * @api stable
   */
  destroy() {
    if (this.dataideePreviewLayer_) {
      this.getImpl().clearLayer(this.dataideePreviewLayer_);
      this.map_.removeLayers(this.dataideePreviewLayer_);
      this.dataideePreviewLayer_ = null;
    }
  }

  /**
   * This function is called on the control activation
   *
   * @public
   * @function
   * @api stable
   */
  activate() {
    super.activate();
  }

  /**
   * This function is called on the control deactivation
   *
   * @public
   * @function
   * @api stable
   */
  deactivate() {
    this.deactivateDrawing();
    if (this.template) {
      this.template.remove();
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
    // eslint-disable-next-line no-undef
    return control instanceof CreationControl;
  }
}
