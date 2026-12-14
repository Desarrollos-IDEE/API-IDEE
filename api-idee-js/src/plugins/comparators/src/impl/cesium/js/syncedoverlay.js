/**
 * @module IDEE/impl/control/SyncedOverlay
 */
import { captureCamera, applyCamera, equalCameras } from './camerastate';

/**
 * Propiedades de la capa principal que se copian en su réplica.
 * @const
 * @type {Array<String>}
 */
const MIRRORED_KEYS = ['show', 'alpha', 'brightness', 'contrast', 'hue', 'saturation', 'gamma'];

/**
 * Devuelve el método de la escena que pasa al modo indicado.
 *
 * @param {Cesium.SceneMode} mode Modo de escena.
 * @returns {String|undefined} Nombre del método o undefined.
 */
const getMorphMethod = (mode) => ({
  [Cesium.SceneMode.SCENE3D]: 'morphTo3D',
  [Cesium.SceneMode.SCENE2D]: 'morphTo2D',
  [Cesium.SceneMode.COLUMBUS_VIEW]: 'morphToColumbusView',
})[mode];

/**
 * Libera el contexto WebGL de un lienzo.
 *
 * @function
 * @param {HTMLCanvasElement} canvas Lienzo de un visor ya destruido.
 * @returns {Boolean} Verdadero si se ha liberado.
 */
export const releaseContext = (canvas) => {
  let released = false;
  if (canvas) {
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const extension = gl ? gl.getExtension('WEBGL_lose_context') : null;
    if (extension) {
      extension.loseContext();
      released = true;
    }
  }
  return released;
};

/**
 * Oculta una capa del visor principal sin cambiar su visibilidad.
 *
 * @function
 * @param {Cesium.ImageryLayer} imageryLayer Capa del visor principal.
 * @returns {Boolean} Verdadero si se ha cambiado.
 */
export const hideImageryLayer = (imageryLayer) => {
  const layer = imageryLayer;
  let changed = false;
  if (layer && !layer.isDestroyed() && layer.cutoutRectangle !== Cesium.Rectangle.MAX_VALUE) {
    layer.cutoutRectangle = Cesium.Rectangle.MAX_VALUE;
    changed = true;
  }
  return changed;
};

/**
 * Deshace hideImageryLayer.
 *
 * @function
 * @param {Cesium.ImageryLayer} imageryLayer Capa del visor principal.
 * @returns {Boolean} Verdadero si se ha cambiado.
 */
export const showImageryLayer = (imageryLayer) => {
  const layer = imageryLayer;
  let changed = false;
  if (layer && !layer.isDestroyed() && layer.cutoutRectangle === Cesium.Rectangle.MAX_VALUE) {
    layer.cutoutRectangle = undefined;
    changed = true;
  }
  return changed;
};

/**
 * Devuelve la ImageryLayer de una capa de la fachada si está lista y en el visor.
 *
 * @function
 * @param {IDEE.Layer} layer Capa de la fachada.
 * @param {Cesium.Viewer} viewer Visor principal.
 * @returns {Cesium.ImageryLayer|null} Capa nativa o null.
 */
export const getImageryLayer = (layer, viewer) => {
  const impl = layer && typeof layer.getImpl === 'function' ? layer.getImpl() : null;
  const native = impl && typeof impl.getLayer === 'function' ? impl.getLayer() : null;
  return native instanceof Cesium.ImageryLayer
    && !native.isDestroyed()
    && native.ready
    && viewer.imageryLayers.contains(native) ? native : null;
};

/**
 * @classdesc
 * Vista superpuesta y sincronizada con el visor principal.
 *
 * @api
 */
export default class SyncedOverlay {
  /**
   * @constructor
   * @param {Cesium.Viewer} viewer Visor principal.
   */
  constructor(viewer) {
    /**
     * Visor principal.
     * @private
     * @type {Cesium.Viewer}
     */
    this.viewer_ = viewer;

    const mainScene = viewer.scene;

    /**
     * Contenedor de la vista, justo después del lienzo principal.
     * @private
     * @type {HTMLElement}
     */
    this.host_ = document.createElement('div');
    this.host_.className = 'm-comparators-overlay';
    mainScene.canvas.insertAdjacentElement('afterend', this.host_);

    /**
     * Vista superpuesta.
     * @private
     * @type {Cesium.CesiumWidget}
     */
    this.widget_ = new Cesium.CesiumWidget(this.host_, {
      baseLayer: false,
      terrainProvider: mainScene.terrainProvider,
      ellipsoid: mainScene.globe.ellipsoid,
      mapProjection: mainScene.mapProjection,
      sceneMode: mainScene.mode === Cesium.SceneMode.MORPHING
        ? Cesium.SceneMode.SCENE3D : mainScene.mode,
      skyBox: false,
      skyAtmosphere: false,
      shouldAnimate: false,
      requestRenderMode: true,
      maximumRenderTimeChange: Infinity,
      showRenderLoopErrors: false,
      orderIndependentTranslucency: false,
      msaaSamples: mainScene.msaaSamples,
      useBrowserRecommendedResolution: viewer.useBrowserRecommendedResolution,
      creditContainer: document.createElement('div'),
      contextOptions: {
        webgl: {
          alpha: true,
          premultipliedAlpha: false,
        },
      },
    });

    const { scene } = this.widget_;
    scene.backgroundColor = Cesium.Color.TRANSPARENT.clone();
    scene.globe.baseColor = Cesium.Color.TRANSPARENT.clone();
    scene.globe.showGroundAtmosphere = false;
    scene.globe.showWaterEffect = false;
    scene.fog.enabled = false;
    scene.highDynamicRange = false;
    scene.postProcessStages.fxaa.enabled = false;
    scene.screenSpaceCameraController.enableInputs = false;

    /**
     * Capas reproducidas: { layer, split, source, mirror }.
     * @private
     * @type {Array<Object>}
     */
    this.entries_ = [];

    /**
     * Último estado de cámara copiado.
     * @private
     * @type {Object}
     */
    this.camera_ = null;

    /**
     * Último tamaño copiado.
     * @private
     * @type {String}
     */
    this.size_ = '';

    /**
     * Fuerza la copia y el pintado en el siguiente fotograma.
     * @private
     * @type {Boolean}
     */
    this.dirty_ = true;

    /**
     * Retira el listener del postRender principal.
     * @private
     * @type {Function}
     */
    this.removePostRender_ = mainScene.postRender.addEventListener(() => this.sync_());

    mainScene.requestRender();
  }

  /**
   * Establece las capas que se reproducen y su lado de la división nativa.
   *
   * @public
   * @function
   * @param {Array<Object>} items Capas: { layer: IDEE.Layer, split: Cesium.SplitDirection }.
   * @api
   */
  setLayers(items) {
    const kept = [];
    this.entries_.forEach((entry) => {
      const item = items.find((candidate) => candidate.layer === entry.layer);
      if (item) {
        kept.push({ ...entry, split: item.split });
      } else {
        this.releaseEntry_(entry);
      }
    });
    items.forEach((item) => {
      if (!kept.some((entry) => entry.layer === item.layer)) {
        kept.push({
          layer: item.layer, split: item.split, source: null, mirror: null,
        });
      }
    });
    this.entries_ = kept;
    this.invalidate();
  }

  /**
   * Indica las capas de la fachada que aún no tienen ImageryLayer en el visor.
   *
   * @public
   * @function
   * @returns {Array<IDEE.Layer>} Capas pendientes.
   * @api
   */
  getPendingLayers() {
    return this.entries_
      .filter((entry) => getImageryLayer(entry.layer, this.viewer_) === null)
      .map((entry) => entry.layer);
  }

  /**
   * Establece el recorte CSS de la vista.
   *
   * @public
   * @function
   * @param {String} clipPath Valor de clip-path.
   * @api
   */
  setClip(clipPath) {
    this.host_.style.clipPath = clipPath;
  }

  /**
   * Muestra u oculta la vista.
   *
   * @public
   * @function
   * @param {Boolean} visible Verdadero para mostrarla.
   * @api
   */
  setVisible(visible) {
    this.host_.style.display = visible ? '' : 'none';
    this.invalidate();
  }

  /**
   * Establece la posición de la división nativa de la vista.
   *
   * @public
   * @function
   * @param {Number} fraction Fracción del ancho.
   * @api
   */
  setSplitPosition(fraction) {
    const { scene } = this.widget_;
    if (scene.splitPosition !== fraction) {
      scene.splitPosition = fraction;
      scene.requestRender();
      this.widget_.render();
    }
  }

  /**
   * Fuerza la revisión de las capas y la copia de la cámara en el siguiente fotograma
   * del visor principal.
   *
   * @public
   * @function
   * @api
   */
  invalidate() {
    this.dirty_ = true;
    this.viewer_.scene.requestRender();
  }

  /**
   * Revisa las capas reproducidas.
   *
   * @private
   * @function
   * @returns {Boolean} Verdadero si algo ha cambiado.
   */
  reconcile_() {
    let changed = false;
    this.entries_.forEach((item) => {
      const entry = item;
      const source = getImageryLayer(entry.layer, this.viewer_);
      if (source !== entry.source) {
        this.removeMirror_(entry);
        entry.source = source;
        if (source !== null) {
          entry.mirror = new Cesium.ImageryLayer(source.imageryProvider, {
            rectangle: source.rectangle,
          });
          this.widget_.scene.imageryLayers.add(entry.mirror);
        }
        changed = true;
      }
      if (source !== null) {
        changed = hideImageryLayer(source) || changed;
        MIRRORED_KEYS.forEach((key) => {
          if (entry.mirror[key] !== source[key]) {
            entry.mirror[key] = source[key];
            changed = true;
          }
        });
        if (entry.mirror.splitDirection !== entry.split) {
          entry.mirror.splitDirection = entry.split;
          changed = true;
        }
      }
    });
    return changed;
  }

  /**
   * Copia en la vista los ajustes de escena y globo que afectan a la imagen.
   *
   * @private
   * @function
   * @returns {Boolean} Verdadero si algo ha cambiado.
   */
  syncSettings_() {
    const main = this.viewer_;
    const { scene } = this.widget_;
    const mainScene = main.scene;
    let changed = false;
    const method = getMorphMethod(mainScene.mode);
    if (method && scene.mode !== mainScene.mode) {
      scene[method](0);
      changed = true;
    }
    if (scene.terrainProvider !== mainScene.terrainProvider) {
      scene.terrainProvider = mainScene.terrainProvider;
      changed = true;
    }
    [
      [scene, mainScene, 'verticalExaggeration'],
      [scene, mainScene, 'verticalExaggerationRelativeHeight'],
      [scene.globe, mainScene.globe, 'show'],
      [scene.globe, mainScene.globe, 'maximumScreenSpaceError'],
      [scene.globe, mainScene.globe, 'enableLighting'],
      [this.widget_, main, 'useBrowserRecommendedResolution'],
      [this.widget_, main, 'resolutionScale'],
    ].forEach(([target, source, key]) => {
      const object = target;
      if (object[key] !== source[key]) {
        object[key] = source[key];
        changed = true;
      }
    });
    if (!Cesium.JulianDate.equals(this.widget_.clock.currentTime, main.clock.currentTime)) {
      this.widget_.clock.currentTime = Cesium.JulianDate.clone(main.clock.currentTime);
      changed = true;
    }
    return changed;
  }

  /**
   * Sincroniza la vista con el visor principal y la pinta si algo ha cambiado.
   *
   * @private
   * @function
   */
  sync_() {
    if (this.widget_ !== null) {
      const mainScene = this.viewer_.scene;
      const { canvas } = mainScene;
      const reconciled = this.reconcile_();
      const settings = this.syncSettings_();
      const state = captureCamera(mainScene);
      const size = `${canvas.clientWidth}x${canvas.clientHeight}`;
      if (reconciled) {
        mainScene.requestRender();
      }
      if (this.dirty_ || reconciled || settings || size !== this.size_
        || !equalCameras(state, this.camera_)) {
        this.dirty_ = false;
        this.size_ = size;
        this.widget_.resize();
        if (applyCamera(this.widget_.scene, state)) {
          this.camera_ = state;
        }
        this.widget_.scene.requestRender();
        this.widget_.render();
      }
    }
  }

  /**
   * Retira la réplica de una capa.
   *
   * @private
   * @function
   * @param {Object} entry Capa reproducida.
   */
  removeMirror_(entry) {
    const item = entry;
    if (item.mirror !== null) {
      this.widget_.scene.imageryLayers.remove(item.mirror, true);
      item.mirror = null;
    }
  }

  /**
   * Deja de reproducir una capa y vuelve a mostrar la original.
   *
   * @private
   * @function
   * @param {Object} entry Capa reproducida.
   */
  releaseEntry_(entry) {
    this.removeMirror_(entry);
    showImageryLayer(entry.source);
    showImageryLayer(getImageryLayer(entry.layer, this.viewer_));
    this.viewer_.scene.requestRender();
  }

  /**
   * Destruye la vista, libera su contexto WebGL y vuelve a mostrar las capas originales.
   *
   * @public
   * @function
   * @api
   */
  destroy() {
    if (this.widget_ !== null) {
      this.removePostRender_();
      this.entries_.forEach((entry) => this.releaseEntry_(entry));
      this.entries_ = [];
      const { canvas } = this.widget_;
      this.widget_.destroy();
      this.widget_ = null;
      releaseContext(canvas);
      this.host_.remove();
      this.viewer_.scene.requestRender();
    }
  }
}
