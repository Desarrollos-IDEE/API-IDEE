// eslint-disable-next-line import/no-extraneous-dependencies
import { test, expect } from '@playwright/test';

/**
 * Composición fachada/implementación de VectorsManagement en OpenLayers y
 * comportamiento del panel cuando la plataforma no ofrece una herramienta.
 */

const PAGE = '/src/plugins/vectorsmanagement/test/playwright/ol/vectorsmanagement-ol.html';

/** Herramientas con implementación de plataforma: fachada e implementación registradas. */
const PLATFORM_TOOLS = {
  selection: ['SelectionControl', 'Selectioncontrol'],
  creation: ['CreationControl', 'Creationcontrol'],
  edition: ['EditionControl', 'Editioncontrol'],
  analysis: ['AnalysisControl', 'Analysiscontrol'],
  turf: ['TurfControl', 'Turfcontrol'],
};

const UNAVAILABLE_TITLE = 'No disponible en la implementación actual del mapa';

/**
 * Abre el mapa con una capa vectorial y añade el plugin desplegado.
 *
 * @param {Page} page Página de Playwright.
 * @param {Object} [options] Opciones del plugin.
 * @param {Object} [settings] Ajustes de la prueba.
 * @param {Array<String>} [settings.unsupported] Herramientas cuya implementación se
 * simula ausente antes de crear el plugin.
 * @param {String} [settings.lang] Idioma de la API.
 * @returns {Promise<Array<Error>>} Errores de la página.
 */
const openPlugin = async (page, options = {}, { unsupported = [], lang = 'es' } = {}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  await page.goto(PAGE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({
    pluginOptions, tools, missing, language,
  }) => {
    IDEE.language.setLang(language);
    missing.forEach((tool) => {
      IDEE.control[tools[tool][0]].isSupported = () => false;
    });
    window.mapjs = IDEE.map({ container: 'mapjs' });
    const layer = new IDEE.layer.Vector({ name: 'lineas', legend: 'Líneas' });
    window.mapjs.addLayers(layer);
    layer.addFeatures([new IDEE.Feature('l', {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[-400000, 4900000], [-390000, 4910000]] },
      properties: {},
    })]);
    window.mp = new IDEE.plugin.VectorsManagement({ collapsed: false, ...pluginOptions });
    window.mapjs.addPlugin(window.mp);
  }, {
    pluginOptions: options, tools: PLATFORM_TOOLS, missing: unsupported, language: lang,
  });
  await expect(page.locator('#m-vectorsmanagement-layer-selector')).toBeVisible();
  return errors;
};

const chooseFirstLayer = async (page) => {
  await page.locator('#m-vectorsmanagement-layer-selector').click();
  await page.locator('#m-vectorsmanagement-layer-selector-options span').first().click();
};

test('La fachada compone cada control con la implementación de la plataforma', async ({ page }) => {
  const errors = await openPlugin(page);
  const composition = await page.evaluate((tools) => {
    const main = window.mp.controls[0];
    return {
      main: {
        instance: main.getImpl() instanceof IDEE.impl.control.VectorsManagementControl,
        facade: main.getImpl().facadeControl === main,
      },
      tools: Object.fromEntries(Object.entries(tools).map(([tool, [facade, impl]]) => {
        const control = main[`${tool}Control`];
        return [tool, {
          supported: IDEE.control[facade].isSupported(),
          instance: control.getImpl() instanceof IDEE.impl.control[impl],
          facade: control.getImpl().facadeControl === control,
        }];
      })),
    };
  }, PLATFORM_TOOLS);

  expect(composition.main).toEqual({ instance: true, facade: true });
  Object.keys(PLATFORM_TOOLS).forEach((tool) => {
    expect(composition.tools[tool], tool)
      .toEqual({ supported: true, instance: true, facade: true });
  });
  expect(errors).toEqual([]);
});

test('Una herramienta sin implementación queda deshabilitada y no impide usar las demás', async ({ page }) => {
  const errors = await openPlugin(page, {}, { unsupported: ['analysis', 'turf'] });

  await Promise.all(['analysis', 'turf'].flatMap((tool) => {
    const button = page.locator(`#m-vectorsmanagement-${tool}`);
    return [
      expect(button).toBeDisabled(),
      expect(button).toHaveClass(/m-vectorsmanagement-unavailable/),
      expect(button).toHaveAttribute('title', UNAVAILABLE_TITLE),
    ];
  }));
  expect(await page.evaluate(() => ({
    analysis: window.mp.controls[0].analysisControl,
    turf: window.mp.controls[0].turfControl,
  }))).toEqual({});

  await chooseFirstLayer(page);
  const selection = page.locator('#m-vectorsmanagement-selection');
  await expect(selection).toBeEnabled();
  await selection.click();
  await expect(selection).toHaveClass(/activated/);

  const creation = page.locator('#m-vectorsmanagement-creation');
  await expect(creation).toBeEnabled();
  await creation.click();
  await expect(page.locator('#creationBtns')).toBeVisible();
  await expect(page.locator('#m-vectorsmanagement-analysis')).toBeDisabled();
  await expect(page.locator('#m-vectorsmanagement-turf')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('Las opciones desactivadas no pintan la herramienta y la configuración se conserva', async ({ page }) => {
  const options = {
    position: 'left',
    selection: true,
    addlayer: false,
    analysis: false,
    creation: true,
    download: false,
    edition: true,
    help: false,
    style: true,
    turf: false,
    snapping: false,
    profileGraphs: 'profile,elevationGain',
  };
  const errors = await openPlugin(page, options);

  const tool = (id) => page.locator(`#m-vectorsmanagement-${id}`);
  await Promise.all(['analysis', 'download', 'help', 'turf']
    .map((id) => expect(tool(id)).toHaveCount(0)));
  await expect(page.locator('#layerdrawing')).toHaveCount(0);
  await Promise.all(['selection', 'creation', 'edition', 'style']
    .map((id) => expect(tool(id)).toBeEnabled()));

  const state = await page.evaluate(() => ({
    rest: window.mp.getAPIRest(),
    profileGraphs: window.mp.controls[0].profileGraphs,
    unavailable: document.querySelectorAll('.m-vectorsmanagement-unavailable').length,
  }));
  expect(state.rest.startsWith('vectorsmanagement=')).toBe(true);
  expect(state.profileGraphs).toBe('profile,elevationGain');
  expect(state.unavailable).toBe(0);
  expect(errors).toEqual([]);
});

test('Los textos del panel se traducen en catalán, sin valores vacíos ni undefined', async ({ page }) => {
  const errors = await openPlugin(page, {}, { lang: 'ca' });
  await expect(page.locator('#layerdrawing')).toHaveAttribute('title', 'Nova capa vectorial');

  await chooseFirstLayer(page);
  await page.locator('#m-vectorsmanagement-creation').click();
  await expect(page.locator('#creationBtns')).toBeVisible();

  const texts = await page.evaluate(() => ({
    figures: Array.from(document.querySelectorAll('#figuresSelector option')).map((o) => o.textContent.trim()),
    irregular: document.querySelector('label[for="m-vectorsmanagement-irregularFigure"]').textContent.trim(),
    srs: Array.from(document.querySelectorAll('#m-point-coordinates-srs option')).map((o) => o.textContent.trim()),
  }));
  expect(texts.figures).toEqual(['Quadrilàter', 'Cercle', 'Triangle', 'Pentàgon', 'Hexàgon']);
  expect(texts.irregular).toBe('Irregular');
  expect(texts.srs).toContain('ETRS89 Geogràfiques (4258)');
  expect(texts.srs).toContain('ETRS89 UTM fus 30 (25830)');
  [...texts.figures, ...texts.srs].forEach((text) => expect(text).not.toMatch(/undefined|^$/));
  expect(errors).toEqual([]);
});
