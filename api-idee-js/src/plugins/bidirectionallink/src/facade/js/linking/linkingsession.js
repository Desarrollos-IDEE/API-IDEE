/**
 * Estado y coordinación de un paquete activo: lee sus tablas visor_*, muestra la
 * normativa y vincula la selección del mapa con los artículos en ambos sentidos.
 */
import LinkIndex from './linkindex';
import FeatureIdentityResolver from './featureidentityresolver';
import VisorTablesReader from '../package/visortablesreader';
import { VISOR_TABLES, PROBLEMS } from '../package/visorschema';
import BlobImageRegistry from '../normative/blobimageregistry';
import { sanitizeHtml } from '../normative/htmlallowlistsanitizer';

/**
 * Modos de la selección.
 * @const
 * @type {Object<String, String>}
 */
export const MODES = Object.freeze({
  NONE: 'none',
  FEATURES: 'features',
  ARTICLE: 'article',
});

/**
 * Mensaje de un error de lectura: la API lanza cadenas i18n o errores.
 * @param {*} error Error.
 * @returns {String} Mensaje.
 */
const messageOf = (error) => (error instanceof Error ? error.message : String(error));

/**
 * Sesión del paquete activo. Al terminar (dispose) no deja listeners, resaltados,
 * URLs blob: ni referencias a capas, entidades o documentos del paquete.
 */
export default class LinkingSession {
  /**
   * @param {Object} params Colaboradores.
   * @param {IDEE.layer.GeoPackage} params.geopackage Paquete activo.
   * @param {Object} params.schema Resultado de detectVisorSchema.
   * @param {NormativeDocumentView} params.view Vista del panel.
   * @param {FeatureHighlightLayer} params.highlighter Resaltado del mapa.
   * @param {function(Object): Boolean} params.isOnMap Indica si una capa está en el mapa.
   * @param {function(): void} params.clearMapSelection Vacía la selección del mapa.
   * @param {function(Array<Number>): void} params.fitExtent Encuadra una extensión.
   * @param {function(): void} params.onMapSelection Avisa de una selección en el mapa.
   * @param {function(String, Object=): String} params.translate Textos.
   * @param {function(...*): void} [params.report] Diagnóstico en consola.
   * @param {Document} [params.document] Documento en el que se crea la normativa.
   */
  constructor({
    geopackage, schema, view, highlighter, isOnMap, clearMapSelection, fitExtent,
    onMapSelection, translate,
    report = (...args) => window.console.warn(...args),
    document: targetDocument = window.document,
  }) {
    this.geopackage_ = geopackage;
    this.schema_ = schema;
    this.view_ = view;
    this.highlighter_ = highlighter;
    this.isOnMap_ = isOnMap;
    this.clearMapSelection_ = clearMapSelection;
    this.fitExtent_ = fitExtent;
    this.onMapSelection_ = onMapSelection;
    this.translate_ = translate;
    this.report_ = report;
    this.document_ = targetDocument;

    this.disposed_ = false;
    this.mode_ = MODES.NONE;
    this.activeArticle_ = null;
    this.renderPending_ = false;

    /**
     * Capas del paquete que siguen en el mapa.
     * @private
     * @type {Set<Object>}
     */
    this.liveLayers_ = new Set();

    /**
     * Entidades seleccionadas en el mapa, por capa, como las mantiene FeaturesHandler.
     * @private
     * @type {Map<Object, Set<IDEE.Feature>>}
     */
    this.selection_ = new Map();

    /**
     * Listeners de selección registrados en las capas.
     * @private
     * @type {Array<{layer: Object, type: String, handler: Function}>}
     */
    this.subscriptions_ = [];

    this.index_ = null;
    this.resolver_ = null;
    this.images_ = null;
  }

  /**
   * Paquete de la sesión.
   * @returns {IDEE.layer.GeoPackage} Paquete.
   */
  getGeoPackage() {
    return this.geopackage_;
  }

  /**
   * Modo de la selección actual.
   * @returns {String} Uno de MODES.
   */
  getMode() {
    return this.mode_;
  }

  /**
   * Nombre visible del paquete.
   * @private
   * @returns {String} Leyenda o nombre.
   */
  packageName_() {
    return this.geopackage_.legend || this.geopackage_.name || '';
  }

  /**
   * Lee las tablas y pinta la normativa. Las respuestas que llegan después de dispose()
   * se descartan.
   * @returns {Promise<void>} Fin de la carga.
   */
  start() {
    this.liveLayers_ = new Set(this.geopackage_.getLayers()
      .filter((layer) => this.isOnMap_(layer)));
    this.view_.showLoading(this.packageName_());
    const reader = new VisorTablesReader(
      (tableName) => this.geopackage_.getAttributeRows(tableName),
      this.schema_,
    );
    return reader.read()
      .then((data) => {
        if (!this.disposed_) {
          this.apply_(data);
        }
      })
      .catch((error) => {
        if (!this.disposed_) {
          this.view_.showError(this.packageName_(), `${this.translate_('errors.unexpected')}: ${messageOf(error)}`);
        }
        this.report_(this.translate_('errors.unexpected'), error);
      });
  }

  /**
   * Avisos de las tablas del contrato que faltan o no son válidas.
   * @private
   * @returns {Array<String>} Avisos.
   */
  schemaNotices_() {
    return this.schema_.problems.map(({ table, code, columns }) => (
      code === PROBLEMS.MISSING_COLUMNS
        ? this.translate_('warnings.missing_columns', { table, columns: columns.join(', ') })
        : this.translate_(`warnings.${code}`, { table })));
  }

  /**
   * Aplica lo leído: vinculaciones, normativa y avisos.
   * @private
   * @param {Object} data Resultado de VisorTablesReader#read.
   */
  apply_(data) {
    const notices = this.schemaNotices_();
    this.applyLinks_(data, notices);
    this.applyNormative_(data, notices);
    this.view_.setNotices(notices);
    if (notices.length > 0) {
      this.report_(`${this.translate_('warnings.title')} (${this.packageName_()})`, notices);
    }
  }

  /**
   * Crea el índice y el resolutor, y escucha la selección de las capas publicadas.
   * @private
   * @param {Object} data Datos leídos.
   * @param {Array<String>} notices Avisos que se completan.
   */
  applyLinks_(data, notices) {
    const { layers, links } = data;
    let ready = false;
    if (layers && links) {
      const failure = layers.error || links.error;
      if (failure) {
        notices.push(`${this.translate_('warnings.links_read')}: ${messageOf(failure)}`);
      } else {
        [
          [layers.value.invalid, VISOR_TABLES.layers.name],
          [links.value.invalid, VISOR_TABLES.links.name],
        ]
          .filter(([count]) => count > 0)
          .forEach(([count, table]) => notices.push(this.translate_('warnings.invalid_rows', { count, table })));
        this.index_ = new LinkIndex(links.value.rows);
        if (this.index_.getDuplicateCount() > 0) {
          notices.push(this.translate_('warnings.duplicates', { count: this.index_.getDuplicateCount() }));
        }
        this.resolver_ = new FeatureIdentityResolver(
          layers.value.rows,
          (tableName) => this.geopackage_.getLayer(tableName),
          (layer) => this.liveLayers_.has(layer),
        );
        this.subscribe_();
        ready = true;
      }
    }
    if (!ready) {
      notices.push(this.translate_('warnings.links_disabled'));
    }
  }

  /**
   * Sanitiza y muestra la normativa, con las imágenes del paquete.
   * @private
   * @param {Object} data Datos leídos.
   * @param {Array<String>} notices Avisos que se completan.
   */
  applyNormative_(data, notices) {
    const { normative, images } = data;
    const name = this.packageName_();
    if (normative === null) {
      this.view_.showError(name, this.translate_('errors.normative_unavailable'));
    } else if (normative.error) {
      this.view_.showError(name, `${this.translate_('errors.normative_read')}: ${messageOf(normative.error)}`);
      this.report_(this.translate_('errors.normative_read'), normative.error);
    } else if (!normative.value) {
      this.view_.showError(name, this.translate_('errors.normative_empty'));
    } else {
      if (images && images.error) {
        notices.push(`${this.translate_('warnings.images_read')}: ${messageOf(images.error)}`);
      } else if (images && images.value.invalid > 0) {
        notices.push(this.translate_('warnings.invalid_rows', { count: images.value.invalid, table: VISOR_TABLES.images.name }));
      }
      const entries = images && images.value ? images.value.entries : new Map();
      this.images_ = new BlobImageRegistry(entries);
      const { fragment } = sanitizeHtml(normative.value, {
        document: this.document_,
        resolveImage: (imageName) => this.images_.resolve(imageName),
      });
      this.view_.showDocument(name, fragment, this.index_ ? this.index_.getLinkedArticles() : []);
    }
  }

  /**
   * Escucha la selección y deselección de las capas publicadas del paquete.
   * @private
   */
  subscribe_() {
    this.resolver_.getLinkedLayers().forEach(({ layer }) => {
      const onSelect = (features) => this.onSelect_(layer, features);
      const onUnselect = (features) => this.onUnselect_(layer, features);
      layer.on(IDEE.evt.SELECT_FEATURES, onSelect);
      layer.on(IDEE.evt.UNSELECT_FEATURES, onUnselect);
      this.subscriptions_.push(
        { layer, type: IDEE.evt.SELECT_FEATURES, handler: onSelect },
        { layer, type: IDEE.evt.UNSELECT_FEATURES, handler: onUnselect },
      );
    });
  }

  /**
   * Añade entidades seleccionadas de una capa.
   * @private
   * @param {Object} layer Capa.
   * @param {Array<IDEE.Feature>} features Entidades.
   */
  onSelect_(layer, features) {
    if (!this.disposed_ && Array.isArray(features)) {
      if (!this.selection_.has(layer)) {
        this.selection_.set(layer, new Set());
      }
      features.forEach((feature) => this.selection_.get(layer).add(feature));
      this.scheduleSelection_();
    }
  }

  /**
   * Quita entidades deseleccionadas de una capa.
   * @private
   * @param {Object} layer Capa.
   * @param {Array<IDEE.Feature>} features Entidades.
   */
  onUnselect_(layer, features) {
    const selected = this.selection_.get(layer);
    if (!this.disposed_ && selected && Array.isArray(features)) {
      [...selected].filter((candidate) => features.some((feature) => feature === candidate
        || (typeof candidate.equals === 'function' && candidate.equals(feature))))
        .forEach((feature) => selected.delete(feature));
      this.scheduleSelection_();
    }
  }

  /**
   * Agrupa en una sola actualización los eventos de un mismo clic, que FeaturesHandler
   * emite por capa y separando deselección y selección.
   * @private
   */
  scheduleSelection_() {
    if (!this.renderPending_) {
      this.renderPending_ = true;
      Promise.resolve().then(() => {
        this.renderPending_ = false;
        if (!this.disposed_) {
          this.renderSelection_();
        }
      });
    }
  }

  /**
   * Muestra los artículos de las entidades seleccionadas en el mapa.
   * @private
   */
  renderSelection_() {
    const entries = [...this.selection_.entries()]
      .flatMap(([layer, features]) => [...features].map((feature) => ({ layer, feature })));
    if (entries.length > 0) {
      this.mode_ = MODES.FEATURES;
      this.activeArticle_ = null;
      const identities = entries
        .map(({ layer, feature }) => this.resolver_.identify(layer, feature))
        .filter((identity) => identity !== null);
      const articleIds = [...new Set(identities.flatMap(({ layerId, geometryId }) => this.index_
        .articlesOf(layerId, geometryId)))].sort((a, b) => a - b);
      this.highlighter_.show(entries.map(({ feature }) => feature));
      this.view_.showFeatureResult({ articleIds, linkableCount: identities.length });
      this.onMapSelection_();
    } else if (this.mode_ === MODES.FEATURES) {
      this.mode_ = MODES.NONE;
      this.highlighter_.clear();
      this.view_.clearResult();
    }
  }

  /**
   * Resalta en el mapa las entidades vinculadas a un artículo.
   * @param {Number} articleId Artículo.
   */
  activateArticle(articleId) {
    if (!this.disposed_) {
      this.mode_ = MODES.ARTICLE;
      this.activeArticle_ = articleId;
      this.selection_.clear();
      this.clearMapSelection_();
      const geometries = this.index_ ? this.index_.geometriesOf(articleId) : [];
      const { matches, unresolved } = this.resolver_
        ? this.resolver_.resolve(geometries) : { matches: [], unresolved: [] };
      this.highlighter_.show(matches.map(({ feature }) => feature));
      this.view_.showArticleResult({
        articleId,
        total: geometries.length,
        highlighted: matches.length,
        hidden: matches.filter(({ visible }) => !visible).length,
        unresolved: unresolved.length,
      });
    }
  }

  /**
   * Quita la selección de entidades o de artículo.
   */
  clear() {
    if (!this.disposed_) {
      this.mode_ = MODES.NONE;
      this.activeArticle_ = null;
      this.selection_.clear();
      this.clearMapSelection_();
      this.highlighter_.clear();
      this.view_.clearResult();
    }
  }

  /**
   * Encuadra el mapa en las entidades resaltadas.
   */
  center() {
    const extent = this.disposed_ ? null : this.highlighter_.getExtent();
    if (extent) {
      this.fitExtent_(extent);
    }
  }

  /**
   * Actualiza la sesión cuando se quitan capas del mapa.
   * @param {Array<Object>|Object} removed Capas quitadas.
   * @returns {Boolean} Verdadero si alguna capa del paquete sigue en el mapa.
   */
  handleRemovedLayers(removed) {
    const layers = Array.isArray(removed) ? removed : [removed];
    const affected = layers.filter((layer) => this.liveLayers_.has(layer));
    affected.forEach((layer) => {
      this.liveLayers_.delete(layer);
      this.selection_.delete(layer);
    });
    if (!this.disposed_ && affected.length > 0 && this.liveLayers_.size > 0) {
      if (this.mode_ === MODES.ARTICLE) {
        this.activateArticle(this.activeArticle_);
      } else if (this.mode_ === MODES.FEATURES) {
        this.scheduleSelection_();
      }
    }
    return this.liveLayers_.size > 0;
  }

  /**
   * Termina la sesión y libera todo lo que creó.
   */
  dispose() {
    if (!this.disposed_) {
      this.disposed_ = true;
      this.subscriptions_.forEach(({ layer, type, handler }) => layer.un(type, handler));
      this.subscriptions_ = [];
      this.selection_.clear();
      this.liveLayers_.clear();
      this.highlighter_.clear();
      if (this.images_) {
        this.images_.dispose();
      }
      this.images_ = null;
      this.index_ = null;
      this.resolver_ = null;
      this.mode_ = MODES.NONE;
      this.activeArticle_ = null;
      this.view_.showEmpty();
    }
  }
}
