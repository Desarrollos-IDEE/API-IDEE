/**
 * Organización en la tabla de contenidos de los GeoPackages de visor que se añaden al
 * mapa: carpetas por grupo (visor_Layergroups), títulos y orden de las capas
 * (visor_Layers), y estilos y leyendas por código (visor_Ranges y el catálogo de
 * visor_Metadata.styleURL, o los estilos de rangetypes si el catálogo no está
 * disponible). Las dependencias de la API se inyectan por constructor.
 */
import { detectLayoutSchema } from './layoutschema';
import LayoutReader from './layoutreader';
import { buildLayoutTree, flattenLayoutTree } from './layouttree';
import StyleCatalog from './stylecatalog';
import {
  FallbackStyleCatalogSource, PackageStyleCatalogSource, RemoteStyleCatalogSource,
} from './stylecatalogsources';
import RangeStyleBuilder, { RANGE_ATTRIBUTE } from './rangestylebuilder';

/**
 * Identificador de sección seguro a partir de un texto.
 * @param {String} text Texto.
 * @returns {String} Texto con letras, números, guiones y guiones bajos.
 */
const safeId = (text) => String(text).replace(/[^a-zA-Z0-9\-_]/g, '_');

/**
 * Valor de una parte leída, o el valor por defecto si no se leyó o falló.
 * @param {{value: *, error: *}|null} part Parte.
 * @param {*} fallback Valor por defecto.
 * @returns {*} Valor.
 */
const valueOf = (part, fallback) => (part && part.error === null && part.value !== null
  ? part.value : fallback);

/**
 * Nombre visible de un paquete.
 * @param {Object} geopackage Paquete.
 * @returns {String} Nombre.
 */
const packageNameOf = (geopackage) => geopackage.legend || geopackage.name || '';

/**
 * Organiza los GeoPackages de visor de un mapa.
 */
export default class GeoPackageLayoutManager {
  /**
   * @param {Object} options Dependencias.
   * @param {Object} options.map Mapa (IDEE.Map).
   * @param {{ADDED_GEOPACKAGE: String, REMOVED_LAYER: String, LOAD: String}}
   * options.events Tipos de evento de la API.
   * @param {function(Object): Object} options.createSection Crea un IDEE.layer.Section.
   * @param {function(Object): Object} options.createGeneric Crea un IDEE.style.Generic.
   * @param {function(String): Promise<*>} options.getJSON Descarga un JSON.
   * @param {function(Array<Object>): String|null} options.renderLegend Dibuja una leyenda.
   * @param {function(String): void} options.notify Aviso visible para el usuario.
   * @param {function(String, *): void} options.report Aviso técnico (consola).
   * @param {function(String, Object): String} options.translate Texto traducido.
   * @param {function(): void} options.onChange Repinta la tabla de contenidos.
   */
  constructor({
    map, events, createSection, createGeneric, getJSON, renderLegend, notify, report,
    translate, onChange,
  }) {
    this.map_ = map;
    this.events_ = events;
    this.createSection_ = createSection;
    this.createGeneric_ = createGeneric;
    this.getJSON_ = getJSON;
    this.renderLegend_ = renderLegend;
    this.notify_ = notify;
    this.report_ = report;
    this.translate_ = translate;
    this.onChange_ = onChange;

    /**
     * Paquetes ya vistos, organizados o no.
     * @private
     * @type {WeakSet<Object>}
     */
    this.seen_ = new WeakSet();

    /**
     * Estado de los paquetes en curso u organizados.
     * @private
     * @type {Map<Object, {geopackage: Object, sections: Array<Object>,
     *   layers: Array<Object>, loadHandlers: Array<Object>}>}
     */
    this.packages_ = new Map();

    /**
     * Número de paquetes organizados, para que los identificadores de sección no se
     * repitan aunque se cargue dos veces el mismo fichero.
     * @private
     * @type {Number}
     */
    this.sequence_ = 0;

    this.disposed_ = false;
    this.onAdded_ = (geopackages) => [].concat(geopackages || [])
      .forEach((geopackage) => this.apply(geopackage));
    this.onRemoved_ = () => Promise.resolve().then(() => this.handleRemovedLayers());
  }

  /**
   * Escucha los GeoPackages que se añaden al mapa y organiza los que ya están.
   */
  start() {
    this.map_.on(this.events_.ADDED_GEOPACKAGE, this.onAdded_);
    this.map_.on(this.events_.REMOVED_LAYER, this.onRemoved_);
    this.onAdded_(this.map_.geopackages || []);
  }

  /**
   * Indica si el estado de un paquete sigue vigente.
   * @private
   * @param {Object} entry Estado del paquete.
   * @returns {Boolean} Verdadero si no se ha retirado ni destruido el gestor.
   */
  isCurrent_(entry) {
    return !this.disposed_ && this.packages_.get(entry.geopackage) === entry;
  }

  /**
   * Indica si una capa está en el mapa.
   * @private
   * @param {Object} layer Capa.
   * @returns {Boolean} Verdadero si está.
   */
  isOnMap_(layer) {
    return this.map_.getLayers().includes(layer);
  }

  /**
   * Organiza un paquete la primera vez que se ve con capas en el mapa. Los paquetes que
   * no son de visor no se modifican.
   * ADDED_GEOPACKAGE incluye todos los paquetes de map.geopackages, también los que se
   * añadieron antes y cuyas capas se quitaron después (siguen en la lista mientras no se
   * use removeGeoPackage). Un paquete sin capas en el mapa no se organiza, porque crear
   * sus carpetas volvería a añadir sus capas, y se olvida para organizarlo si sus capas
   * se vuelven a añadir.
   * @param {Object} geopackage Paquete (IDEE.layer.GeoPackage).
   * @returns {Promise<void>} Fin de la organización.
   */
  apply(geopackage) {
    let result = Promise.resolve();
    if (!this.disposed_ && geopackage && !this.seen_.has(geopackage)) {
      this.seen_.add(geopackage);
      const entry = {
        geopackage, sections: [], layers: [], loadHandlers: [],
      };
      this.packages_.set(geopackage, entry);
      result = Promise.resolve()
        .then(() => geopackage.whenReady())
        .then(() => {
          const onMap = geopackage.getLayers().some((layer) => this.isOnMap_(layer));
          const schema = onMap ? detectLayoutSchema(geopackage.getMetadata()) : null;
          let organized = null;
          if (schema !== null && schema.isLayoutPackage && this.isCurrent_(entry)) {
            organized = this.organize_(entry, schema);
          } else {
            this.forget_(entry, !onMap);
          }
          return organized;
        })
        .catch((error) => this.report_(this.translate_('layout_error', {
          package: packageNameOf(geopackage),
        }), error));
    }
    return result;
  }

  /**
   * Deja de seguir un paquete que no se organiza.
   * @private
   * @param {Object} entry Estado del paquete.
   * @param {Boolean} [retry=false] Verdadero si el paquete podrá organizarse más
   * adelante (no tenía capas en el mapa).
   */
  forget_(entry, retry = false) {
    if (retry && this.packages_.get(entry.geopackage) === entry) {
      this.seen_.delete(entry.geopackage);
    }
    if (this.packages_.get(entry.geopackage) === entry) {
      this.packages_.delete(entry.geopackage);
    }
  }

  /**
   * Lee las tablas de organización y aplica títulos, carpetas y estilos.
   * @private
   * @param {Object} entry Estado del paquete.
   * @param {Object} schema Resultado de detectLayoutSchema.
   * @returns {Promise<void>} Fin de la organización.
   */
  organize_(entry, schema) {
    const { geopackage } = entry;
    const reader = new LayoutReader((tableName) => geopackage.getAttributeRows(tableName), schema);
    return reader.read().then((parts) => {
      let styled = null;
      if (this.isCurrent_(entry)) {
        this.reportProblems_(entry, schema, parts);
        const tree = buildLayoutTree({
          layers: valueOf(parts.layers, { rows: [] }).rows,
          groups: valueOf(parts.groups, { rows: [] }).rows,
          hasLayer: (name) => !!geopackage.getLayer(name),
        });
        this.applyTitles_(entry, tree);
        this.applyFolders_(entry, tree);
        this.onChange_();
        styled = valueOf(parts.ranges, null) ? this.applyStyles_(entry, tree, parts) : null;
      }
      return styled;
    });
  }

  /**
   * Informa en la consola de las tablas con otro esquema y de las filas descartadas.
   * @private
   * @param {Object} entry Estado del paquete.
   * @param {Object} schema Resultado de detectLayoutSchema.
   * @param {Object} parts Partes leídas.
   */
  reportProblems_(entry, schema, parts) {
    const failed = Object.entries(parts)
      .filter(([, part]) => part && part.error !== null)
      .map(([key, part]) => ({ part: key, error: part.error }));
    const invalid = Object.entries(parts)
      .filter(([, part]) => part && part.value && part.value.invalid > 0)
      .map(([key, part]) => ({ part: key, invalid: part.value.invalid }));
    if (schema.problems.length > 0 || failed.length > 0 || invalid.length > 0) {
      this.report_(this.translate_('layout_problems', {
        package: packageNameOf(entry.geopackage),
      }), { problems: schema.problems, failed, invalid });
    }
  }

  /**
   * Pone a cada capa publicada el título de visor_Layers.
   * @private
   * @param {Object} entry Estado del paquete.
   * @param {Object} tree Árbol de la tabla de contenidos.
   */
  applyTitles_(entry, tree) {
    const target = entry;
    target.layers = flattenLayoutTree(tree).map(({ name, title }) => {
      const layer = entry.geopackage.getLayer(name);
      layer.setLegend(title);
      return layer;
    });
  }

  /**
   * Crea una sección por carpeta y ordena las capas: la primera carpeta y la primera
   * capa de cada carpeta quedan arriba. Las capas sin grupo quedan debajo, en la raíz.
   * Solo se incluyen las capas que siguen en el mapa: el mapa añade las capas de las
   * secciones nuevas, y las que el usuario ya ha quitado no deben volver.
   * @private
   * @param {Object} entry Estado del paquete.
   * @param {Object} tree Árbol de la tabla de contenidos.
   */
  applyFolders_(entry, tree) {
    const target = entry;
    const { geopackage } = entry;
    const onMapLayers = ({ name }) => this.isOnMap_(geopackage.getLayer(name));
    const zIndexes = entry.layers.filter((layer) => this.isOnMap_(layer))
      .map((layer) => layer.getZIndex())
      .filter((zIndex) => Number.isFinite(zIndex));
    const baseZIndex = zIndexes.length > 0 ? Math.min(...zIndexes) : 0;
    this.sequence_ += 1;
    const prefix = `gpkglayout_${safeId(geopackage.name)}_${this.sequence_}`;
    target.sections = tree.folders
      .map((folder, index) => ({ ...folder, index, layers: folder.layers.filter(onMapLayers) }))
      .filter(({ layers }) => layers.length > 0)
      .map(({ group, layers, index }) => this.createSection_({
        idSection: `${prefix}_${safeId(group.id)}`,
        title: group.title,
        order: group.order === null ? index : group.order,
        zIndex: baseZIndex,
        children: layers.map(({ name }) => geopackage.getLayer(name)),
      }));
    if (target.sections.length > 0) {
      this.map_.addSections(target.sections);
    }
    let zIndex = baseZIndex;
    [...tree.ungrouped].filter(onMapLayers).reverse().forEach(({ name }) => {
      geopackage.getLayer(name).setZIndex(zIndex);
      zIndex += 1;
    });
    [...target.sections].reverse().forEach((section) => {
      section.setZIndex(zIndex);
      zIndex += section.getChildren().length;
    });
  }

  /**
   * Carga el catálogo de estilos y aplica a cada capa los estilos de sus entidades y su
   * leyenda.
   * @private
   * @param {Object} entry Estado del paquete.
   * @param {Object} tree Árbol de la tabla de contenidos.
   * @param {Object} parts Partes leídas.
   * @returns {Promise<void>} Fin de la aplicación de estilos.
   */
  applyStyles_(entry, tree, parts) {
    const packageName = packageNameOf(entry.geopackage);
    const styleURL = valueOf(parts.styleURL, null);
    const rangeTypes = valueOf(parts.rangeTypes, null);
    const sources = [];
    if (styleURL !== null) {
      sources.push(new RemoteStyleCatalogSource(styleURL, this.getJSON_));
    }
    if (rangeTypes !== null) {
      sources.push(new PackageStyleCatalogSource(rangeTypes.rows));
    }
    return new FallbackStyleCatalogSource(sources).load().then((catalog) => {
      if (this.isCurrent_(entry)) {
        if (catalog.failures.length > 0) {
          this.notify_(this.translate_('styles_fallback', { package: packageName }));
          this.report_(this.translate_('styles_fallback', { package: packageName }), catalog.failures);
        }
        const builder = new RangeStyleBuilder({
          ranges: parts.ranges.value.rows,
          catalog: new StyleCatalog(catalog.entries),
          createGeneric: this.createGeneric_,
        });
        flattenLayoutTree(tree).forEach((layerRow) => this.styleLayer_(entry, builder, layerRow));
        this.onChange_();
      }
    }, (error) => {
      if (this.isCurrent_(entry)) {
        this.notify_(this.translate_('styles_unavailable', { package: packageName }));
        this.report_(this.translate_('styles_unavailable', { package: packageName }), error.failures || error);
      }
    });
  }

  /**
   * Aplica a cada entidad de una capa el estilo de su código y pone la leyenda de la
   * capa. Los estilos se asignan por entidad, como hace IDEE.style.Category, pero sin
   * su leyenda automática, que falla con las tramas. Como solo se pintan las entidades
   * cargadas, se vuelven a asignar en cada carga (estrategias bbox y range, y refresco
   * del paquete) mientras la capa conserve el estilo que tenía al organizarse.
   * @private
   * @param {Object} entry Estado del paquete.
   * @param {RangeStyleBuilder} builder Constructor de estilos.
   * @param {{id: Number, name: String}} layerRow Capa publicada.
   */
  styleLayer_(entry, builder, { id, name }) {
    const layer = entry.geopackage.getLayer(name);
    const legend = this.renderLegend_(builder.buildLegend(id, RangeStyleBuilder
      .codesOf(layer.getFeatures(true))));
    if (legend) {
      layer.setLegendURL(legend);
    }
    const styleFeatures = () => layer.getFeatures(true).forEach((feature) => {
      const style = builder.styleFor(feature.getAttribute(RANGE_ATTRIBUTE), id);
      if (style !== null) {
        feature.setStyle(style);
      }
    });
    styleFeatures();
    const baseline = layer.getStyle();
    const handler = () => {
      if (baseline === null || baseline === undefined || layer.getStyle() === baseline) {
        styleFeatures();
      }
    };
    layer.on(this.events_.LOAD, handler);
    entry.loadHandlers.push({ layer, handler });
    const unstyled = builder.unstyledCodes(id, RangeStyleBuilder.codesOf(layer.getFeatures(true)));
    if (unstyled.length > 0) {
      this.report_(this.translate_('unstyled_codes', { layer: name }), unstyled);
    }
  }

  /**
   * Quita las carpetas que se han quedado sin capas en el mapa y deja de seguir los
   * paquetes sin capas en el mapa, que pueden volver a organizarse si se añaden de
   * nuevo. Se ejecuta después del evento REMOVED_LAYER, cuando el mapa ya ha sacado
   * las capas retiradas de sus secciones.
   */
  handleRemovedLayers() {
    const mapSections = this.map_.getSections();
    const mapLayers = this.map_.getLayers();
    [...this.packages_.values()].forEach((entry) => {
      const target = entry;
      const isRemoved = entry.layers.length > 0
        && !entry.geopackage.getLayers().some((layer) => mapLayers.includes(layer));
      const emptySections = entry.sections.filter((section) => mapSections.includes(section)
        && (isRemoved || !section.getChildren().some((child) => mapLayers.includes(child))));
      if (emptySections.length > 0) {
        this.map_.removeSections(emptySections);
        this.onChange_();
      }
      target.sections = entry.sections.filter((section) => !emptySections.includes(section));
      if (isRemoved) {
        this.release_(entry);
        this.packages_.delete(entry.geopackage);
        this.seen_.delete(entry.geopackage);
      }
    });
  }

  /**
   * Quita los listeners de carga de un paquete.
   * @private
   * @param {Object} entry Estado del paquete.
   */
  release_(entry) {
    const target = entry;
    entry.loadHandlers.forEach(({ layer, handler }) => layer.un(this.events_.LOAD, handler));
    target.loadHandlers = [];
  }

  /**
   * Deja de escuchar el mapa. Las carpetas, los títulos y los estilos aplicados se
   * conservan: ya forman parte del mapa.
   */
  destroy() {
    if (!this.disposed_) {
      this.disposed_ = true;
      this.map_.un(this.events_.ADDED_GEOPACKAGE, this.onAdded_);
      this.map_.un(this.events_.REMOVED_LAYER, this.onRemoved_);
      [...this.packages_.values()].forEach((entry) => this.release_(entry));
      this.packages_.clear();
    }
  }
}
