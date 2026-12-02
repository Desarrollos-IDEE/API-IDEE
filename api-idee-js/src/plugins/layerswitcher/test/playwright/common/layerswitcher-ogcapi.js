import { test, expect } from '@playwright/test';
import {
  openPage, CENTER, configureEngine, hideGlobe,
} from './helpers';

const ROOT = 'https://dataidee.test/api';
const STORAGE_KEY = 'idee.layerswitcher.ogcapi';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'Authorization, Content-Type, Accept',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

const MODE_SELECT = '#m-layerswitcher-ogc-mode-select';
const AUTH_CONTAINER = '#m-layerswitcher-ogc-auth';
const AUTH_BUTTON = '#m-layerswitcher-ogc-auth button';
const LAYER_SELECT = '#m-layerswitcher-ogc-vectors-select';
const ADD_BUTTON = '#m-layerswitcher-ogc-select-button';

const jwt = (expiresInSeconds) => {
  const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: 'user', exp })}.signature`;
};

const collection = (id, title) => ({
  id,
  title,
  itemType: 'feature',
  links: [{ rel: 'items', type: 'application/geo+json', href: `${ROOT}/collections/${id}/items` }],
});

const featureCollection = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature',
    id: 1,
    geometry: { type: 'Point', coordinates: [-3.7, 40.4] },
    properties: { nombre: 'Farmacia' },
  }],
};

/** Rutas de la API de autenticación de DataIDEE (como el servicio real). */
const AUTH_API = '/api/auth-api/auth';

/**
 * Servicio OGC API Features DataIDEE simulado. Todo el token va en la cabecera
 * Authorization: responde 400 a los parámetros "f" y "token" en /items y solo lista
 * la colección privada si recibe la cabecera.
 *
 * Autenticación (con `login`): por defecto la API de DataIDEE del servicio real
 * (`/auth-api/auth/me`, `/login`, `GET /refresh` → { token }, `/logout`); con `legacy`,
 * el contrato anterior (`/auth/login` → { access_token, refresh_token }, `POST /auth/refresh`).
 * Con `publicCollections: false`, sin sesión no lista ninguna colección (como el servicio real).
 * Con `rejectToken`, `/auth-api/auth/me` rechaza cualquier token introducido por el usuario.
 * Con `itemsNext` (función, consultada en cada petición), `/items` anuncia otra página.
 */
const mockService = async (page, {
  login = false, legacy = false, tokens = {}, loginDelay = 0, refreshOk = true, loginGate = null,
  publicCollections = true, rejectToken = false, itemsNext = () => false,
} = {}) => {
  const calls = [];
  const authPath = legacy ? '/api/auth' : AUTH_API;
  await page.route(`${ROOT}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const authorization = request.headers().authorization;
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    calls.push({
      method: request.method(), path: decodeURIComponent(url.pathname), url, authorization,
    });
    const json = (status, body) => route.fulfill({
      status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });

    if (url.pathname === `${AUTH_API}/me` && !legacy) {
      if (!login) return json(404, { status: 404 });
      return authorization && !rejectToken
        ? json(200, { username: 'usuario' }) : json(401, { status: 401 });
    }
    if (url.pathname === `${authPath}/login`) {
      if (!login) return json(404, { status: 404 });
      if (request.method() !== 'POST') return json(405, { status: 405 });
      if (request.postDataJSON().password !== 'secret') return json(401, { status: 401 });
      await new Promise((resolve) => { setTimeout(resolve, loginDelay); });
      // El test puede retener la respuesta para comprobar los estados intermedios
      if (loginGate) await loginGate;
      return json(200, legacy
        ? { access_token: tokens.login, refresh_token: 'refresh-1', token_type: 'Bearer' }
        : { token: tokens.login, userId: 1 });
    }
    if (url.pathname === `${authPath}/refresh`) {
      if (!refreshOk) return json(401, { status: 401 });
      return json(200, legacy ? { access_token: tokens.refresh } : { token: tokens.refresh });
    }
    if (url.pathname === `${AUTH_API}/logout` && !legacy) {
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (url.pathname === '/api/collections') {
      const collections = authorization || publicCollections
        ? [collection('local:farmacias', 'Farmacias'), collection('local:rutas', 'Rutas')] : [];
      if (authorization) collections.push(collection('local:privada', 'Privada'));
      return json(200, { links: [{ rel: 'self', href: `${ROOT}/collections` }], collections });
    }
    if (url.pathname.endsWith('/queryables')) return json(200, { properties: {} });
    if (url.pathname.endsWith('/items')) {
      if (url.searchParams.has('f') || url.searchParams.has('token')) {
        return json(400, { detail: 'unknown query parameter' });
      }
      const links = itemsNext()
        ? [{ rel: 'next', type: 'application/geo+json', href: `${url.origin}${url.pathname}?offset=10` }]
        : [];
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/geo+json' },
        body: JSON.stringify({ ...featureCollection, links }),
      });
    }
    if (url.pathname.startsWith('/api/collections/')) {
      return json(200, { title: 'Colección', description: 'Descripción de prueba' });
    }
    return json(404, { status: 404 });
  });
  return calls;
};

/**
 * Abre la página de la implementación con un mapa sin capas remotas por defecto.
 * @param {Page} page Página de Playwright.
 * @param {String} impl 'ol' o 'cesium'.
 * @param {Function} setup Se ejecuta en la página antes de añadir el plugin.
 * @param {Object} arg Argumento de setup.
 */
const openMap = async (page, impl, setup = () => {}, arg = undefined) => {
  await openPage(page, impl);
  await page.evaluate(({ center }) => {
    window.localStorage.clear();
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({
      container: 'mapjs', controls: [], layers: [], center, zoom: 6,
    });
  }, { center: CENTER[impl] });
  await hideGlobe(page, impl);
  await page.evaluate(setup, arg);
  await page.evaluate(() => {
    window.mp = new IDEE.plugin.Layerswitcher({ collapsed: false, precharged: { services: [] } });
    window.mapjs.addPlugin(window.mp);
  });
};

const openService = async (page, impl, serviceUrl, storage) => {
  await openMap(page, impl, ({ key, value }) => {
    if (value) window.localStorage.setItem(key, JSON.stringify(value));
  }, { key: STORAGE_KEY, value: storage });
  await page.click('#layerswitcher-add-layer');
  await page.fill('#m-layerswitcher-addservices-search-input', serviceUrl);
  await page.press('#m-layerswitcher-addservices-search-input', 'Enter');
};

const readStorage = (page) => page
  .evaluate((key) => JSON.parse(window.localStorage.getItem(key) || '{}'), STORAGE_KEY);
const itemsCall = (calls, name) => calls.find((call) => call.path.endsWith(`/collections/${name}/items`));

const WMS_URL = 'https://wms.test/wms';
const FOOTER_BUTTONS = 'div.m-dialog.info div.m-button > button';
const wmsLayer = (name) => `
  <Layer queryable="1">
    <Name>${name}</Name><Title>${name}</Title><Abstract>Capa ${name}</Abstract>
    <CRS>EPSG:3857</CRS><CRS>EPSG:4326</CRS>
    <EX_GeographicBoundingBox>
      <westBoundLongitude>-10</westBoundLongitude><eastBoundLongitude>5</eastBoundLongitude>
      <southBoundLatitude>35</southBoundLatitude><northBoundLatitude>44</northBoundLatitude>
    </EX_GeographicBoundingBox>
    <BoundingBox CRS="EPSG:4326" minx="35" miny="-10" maxx="44" maxy="5"/>
  </Layer>`;
const WMS_CAPABILITIES = `<?xml version="1.0" encoding="UTF-8"?>
<WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms" xmlns:xlink="http://www.w3.org/1999/xlink">
  <Service><Name>WMS</Name><Title>Servicio de prueba</Title><Abstract>Prueba</Abstract>
    <OnlineResource xlink:href="${WMS_URL}"/></Service>
  <Capability>
    <Request>
      <GetCapabilities><Format>text/xml</Format><DCPType><HTTP><Get><OnlineResource xlink:href="${WMS_URL}?"/></Get></HTTP></DCPType></GetCapabilities>
      <GetMap><Format>image/png</Format><DCPType><HTTP><Get><OnlineResource xlink:href="${WMS_URL}?"/></Get></HTTP></DCPType></GetMap>
    </Request>
    <Exception><Format>XML</Format></Exception>
    <Layer><Title>Raíz</Title><Abstract>Raíz</Abstract><CRS>EPSG:3857</CRS><CRS>EPSG:4326</CRS>
      ${wmsLayer('capa1')}${wmsLayer('capa2')}
    </Layer>
  </Capability>
</WMS_Capabilities>`;

const mockWMS = (page) => page.route(`${WMS_URL}**`, (route) => route.fulfill({
  status: 200,
  headers: { 'access-control-allow-origin': '*', 'content-type': 'text/xml' },
  body: WMS_CAPABILITIES,
}));

const searchService = async (page, serviceUrl) => {
  await page.fill('#m-layerswitcher-addservices-search-input', serviceUrl);
  await page.press('#m-layerswitcher-addservices-search-input', 'Enter');
};

const DATAIDEE_BASE = 'https://base.test/data-idee-api';
const TOAST = '.m-toast.info .m-toast-message';

/**
 * Servicio DataIDEE simulado a partir de su URL base, como el servicio real: /collections
 * es su API de gestión (no OGC) y la API OGC está en /ogc, con conformidad y colecciones.
 * El login es el de {base}/auth/me. Devuelve las rutas pedidas.
 */
const mockDataIDEEBase = async (page, {
  base = DATAIDEE_BASE,
  collections = [collection('local:farmacias', 'Farmacias'), collection('local:rutas', 'Rutas')],
  collectionsStatus = 200,
  login = false,
} = {}) => {
  const calls = [];
  const ogc = `${base}/ogc`;
  const path = new URL(base).pathname;
  await page.route(`${new URL(base).origin}/**`, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    calls.push(url.pathname);
    const json = (status, body) => route.fulfill({
      status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    if (url.pathname === `${path}/collections`) return json(200, { data: [] });
    if (url.pathname === `${path}/ogc`) {
      return json(200, {
        links: [
          { rel: 'self', href: ogc },
          { rel: 'conformance', href: `${ogc}/conformance` },
          { rel: 'data', href: `${ogc}/collections` },
        ],
      });
    }
    if (url.pathname === `${path}/ogc/conformance`) {
      return json(200, {
        conformsTo: ['http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/core'],
      });
    }
    if (url.pathname === `${path}/ogc/collections`) {
      return collectionsStatus === 200
        ? json(200, { links: [], collections })
        : json(collectionsStatus, { status: collectionsStatus });
    }
    if (url.pathname === `${path}/auth/me` && login) return json(401, { status: 401 });
    return json(404, { status: 404 });
  });
  return calls;
};

/**
 * Añadir capas de servicios OGC API Features y DataIDEE (con autenticación) y de
 * resultados de capacidades, común a 2D y 3D.
 *
 * @param {String} impl 'ol' o 'cesium'.
 */
// eslint-disable-next-line import/prefer-default-export
export const registerOGCAPITests = (impl) => {
  test.describe(`Layerswitcher: OGC API y DataIDEE (${impl})`, () => {
    configureEngine(impl);

    test('Estándar: /collections/{id} preselecciona la colección y no envía "f" si el servicio no lo anuncia', async ({ page }) => {
      const calls = await mockService(page);
      await openService(page, impl, `${ROOT}/collections/local:rutas`);

      await expect(page.locator(MODE_SELECT)).toHaveValue('ogcapifeatures');
      await expect(page.locator(AUTH_CONTAINER)).toBeHidden();
      await expect(page.locator(LAYER_SELECT)).toHaveValue('local:rutas');

      await page.click(ADD_BUTTON);
      await expect.poll(() => itemsCall(calls, 'local:rutas')).toBeTruthy();
      expect(itemsCall(calls, 'local:rutas').url.searchParams.has('f')).toBe(false);
      expect(await page.evaluate(() => window.mapjs.getOGCAPIFeatures().map((l) => l.name))).toEqual(['local:rutas']);
    });

    test('«Comprobar resultados» muestra solo el número aunque el servicio anuncie otra página', async ({ page }) => {
      await mockService(page, { itemsNext: () => true });
      await openService(page, impl, `${ROOT}/collections/local:rutas`);
      await page.click('#m-layerswitcher-ogcCContainer #m-layerswitcher-ogc-check-button');
      await expect(page.locator('#m-layerswitcher-ogc-check-results')).toHaveText('Se ha encontrado 1 elemento');
    });

    test('DataIDEE sin límite: «Comprobar» y la capa piden limit=10000000&offset=0', async ({ page }) => {
      const calls = await mockService(page, { login: false, itemsNext: () => true });
      await openService(page, impl, `${ROOT}/collections`);
      await page.selectOption(MODE_SELECT, 'dataidee');
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(2);
      await page.selectOption(LAYER_SELECT, 'local:farmacias');
      const items = () => calls.filter((c) => c.path.startsWith('/api/collections/local:farmacias/items'));
      const check = page.locator('#m-layerswitcher-ogcCContainer #m-layerswitcher-ogc-check-button');
      const results = page.locator('#m-layerswitcher-ogc-check-results');
      const limit = page.locator('#m-layerswitcher-ogc-limit-items');

      // Aunque el servicio anuncie otra página, el mensaje es solo el número
      await check.click();
      await expect(results).toHaveText('Se ha encontrado 1 elemento');
      expect(items()[0].url.search).toBe('?limit=10000000&offset=0');

      // Con límite, solo ese límite
      await page.click('#m-layerswitcher-ogcCContainer input[name="m-layerswitcher-ogc-filter"][value="others"]');
      await limit.fill('5');
      await check.click();
      await expect.poll(() => items().length).toBe(2);
      await expect(results).toHaveText('Se ha encontrado 1 elemento');
      expect(items()[1].url.search).toBe('?limit=5');

      // La capa usa la misma consulta por defecto
      await limit.fill('');
      await page.click(ADD_BUTTON);
      await expect.poll(() => items().length).toBeGreaterThanOrEqual(3);
      expect(items()[2].url.search).toBe('?limit=10000000&offset=0');
    });

    test('DataIDEE con filtro por ID: no se añade la consulta por defecto', async ({ page }) => {
      const calls = await mockService(page, { login: false });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(2);
      await page.selectOption(LAYER_SELECT, 'local:farmacias');
      await page.fill('#m-layerswitcher-ogc-search-form-ID', '1');
      await page.click('#m-layerswitcher-ogcCContainer #m-layerswitcher-ogc-check-button');
      await expect.poll(() => calls.find((c) => c.path === '/api/collections/local:farmacias/items/1')).toBeTruthy();
      expect(calls.find((c) => c.path === '/api/collections/local:farmacias/items/1').url.search).toBe('');
    });

    test('Estándar guardado: una sola petición a /collections y ninguna de login', async ({ page }) => {
      const calls = await mockService(page, { login: true });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'ogcapifeatures' } });
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(2);
      expect(calls.filter((c) => c.path === '/api/collections')).toHaveLength(1);
      expect(calls.filter((c) => c.path.includes('/auth'))).toEqual([]);
    });

    test('DataIDEE sin sesión: reutiliza el /collections leído al detectar el servicio', async ({ page }) => {
      const calls = await mockService(page, { login: false });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(2);
      expect(calls.filter((c) => c.path === '/api/collections')).toHaveLength(1);
    });

    test('DataIDEE con sesión: la detección ya pide /collections con el token', async ({ page }) => {
      const token = jwt(3600);
      const calls = await mockService(page, { login: true });
      await openService(page, impl, `${ROOT}/collections`, {
        [ROOT]: { mode: 'dataidee', session: { accessToken: token } },
      });
      // Con el token se listan también las colecciones privadas
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(3);
      expect(calls.filter((c) => c.path === '/api/collections').map((c) => c.authorization))
        .toEqual([`Bearer ${token}`]);
    });

    // Sesión guardada sin pasar por el candado: no actúa el refresco automático del listado
    const storeSession = (page, token) => page.evaluate(({ key, root, accessToken }) => {
      const stored = JSON.parse(window.localStorage.getItem(key) || '{}');
      stored[root] = { ...stored[root], session: { accessToken } };
      window.localStorage.setItem(key, JSON.stringify(stored));
    }, { key: STORAGE_KEY, root: ROOT, accessToken: token });
    const OTHERS_RADIO = '#m-layerswitcher-ogcCContainer input[name="m-layerswitcher-ogc-filter"][value="others"]';
    const CHECK_BUTTON = '#m-layerswitcher-ogcCContainer #m-layerswitcher-ogc-check-button';

    test('DataIDEE: «Comprobar resultados» refresca el listado con la sesión y conserva el formulario', async ({ page }) => {
      const token = jwt(3600);
      const calls = await mockService(page, { login: true });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });
      const options = page.locator(`${LAYER_SELECT} option[value]:not([value=""])`);
      await expect(options).toHaveCount(2);
      await page.selectOption(LAYER_SELECT, 'local:farmacias');
      await page.click(OTHERS_RADIO);
      await page.locator('#m-layerswitcher-ogc-limit-items').fill('5');

      await storeSession(page, token);
      await page.click(CHECK_BUTTON);
      // La colección privada aparece y lo elegido se conserva
      await expect(options).toHaveCount(3);
      await expect(page.locator(LAYER_SELECT)).toHaveValue('local:farmacias');
      await expect(page.locator('#m-layerswitcher-ogc-limit-items')).toHaveValue('5');
      await expect(page.locator('#m-layerswitcher-ogc-check-results')).toHaveText('Se ha encontrado 1 elemento');
      const last = (path) => calls.filter((c) => c.path === path).pop();
      expect(last('/api/collections').authorization).toBe(`Bearer ${token}`);
      const items = last('/api/collections/local:farmacias/items');
      expect(items.authorization).toBe(`Bearer ${token}`);
      expect(items.url.search).toBe('?limit=5');
    });

    test('DataIDEE sin colecciones públicas: «Comprobar resultados» rellena el listado con la sesión', async ({ page }) => {
      await mockService(page, { login: true, publicCollections: false });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });
      await expect(page.locator(CHECK_BUTTON)).toBeVisible();
      const options = page.locator(`${LAYER_SELECT} option[value]:not([value=""])`);
      await expect(options).toHaveCount(0);

      await storeSession(page, jwt(3600));
      await page.click(CHECK_BUTTON);
      await expect(options).toHaveCount(3);
      // No había ninguna elegida: se pide elegir una
      await expect(page.locator('div.m-dialog.error')).toBeVisible();
    });

    test('DataIDEE: al iniciar sesión con el candado el listado se refresca conservando el formulario', async ({ page }) => {
      await mockService(page, { login: true, tokens: { login: jwt(3600) } });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });
      const options = page.locator(`${LAYER_SELECT} option[value]:not([value=""])`);
      await expect(options).toHaveCount(2);
      await page.selectOption(LAYER_SELECT, 'local:farmacias');
      await page.click(OTHERS_RADIO);
      await page.locator('#m-layerswitcher-ogc-limit-items').fill('5');

      await page.locator(AUTH_BUTTON).click();
      await page.fill('#m-layerswitcher-auth-user', 'usuario');
      await page.fill('#m-layerswitcher-auth-password', 'secret');
      await page.click('.m-layerswitcher-auth-save');
      await expect(page.locator(AUTH_BUTTON)).toHaveClass(/m-layerswitcher-auth-locked/);
      await expect(options).toHaveCount(3);
      await expect(page.locator(LAYER_SELECT)).toHaveValue('local:farmacias');
      await expect(page.locator('#m-layerswitcher-ogc-limit-items')).toHaveValue('5');
    });

    test('Estándar guardado con sesión: /collections una vez y sin el token', async ({ page }) => {
      const calls = await mockService(page, { login: true });
      await openService(page, impl, `${ROOT}/collections`, {
        [ROOT]: { mode: 'ogcapifeatures', session: { accessToken: jwt(3600) } },
      });
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(2);
      expect(calls.filter((c) => c.path === '/api/collections').map((c) => c.authorization))
        .toEqual([undefined]);
    });

    test('Servicio {base}/ogc: detecta el login con {base}/auth/me sin probar antes auth-api', async ({ page }) => {
      const base = 'https://split.test/data-idee-api';
      const calls = [];
      await page.route(`${base}/**`, (route) => {
        const url = new URL(route.request().url());
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
        calls.push(url.pathname);
        const json = (status, body) => route.fulfill({
          status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body),
        });
        if (url.pathname === '/data-idee-api/ogc/collections') {
          return json(200, { links: [], collections: [collection('local:farmacias', 'Farmacias')] });
        }
        if (url.pathname === '/data-idee-api/auth/me') return json(401, { status: 401 });
        return json(404, { status: 404 });
      });
      await openService(page, impl, `${base}/ogc/collections`);

      await expect(page.locator(MODE_SELECT)).toHaveValue('dataidee');
      await expect(page.locator(AUTH_CONTAINER)).toBeVisible();
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(1);
      expect(calls.filter((path) => path.includes('/auth'))).toEqual(['/data-idee-api/auth/me']);
      expect(calls.filter((path) => path === '/data-idee-api/ogc/collections')).toHaveLength(1);
    });

    test('DataIDEE desde la URL base: busca la API en /ogc sin probar WMTS, WMS ni WFS y avisa de cuántas colecciones hay', async ({ page }) => {
      const calls = await mockDataIDEEBase(page);
      await openService(page, impl, DATAIDEE_BASE);

      await expect(page.locator(MODE_SELECT)).toHaveValue('dataidee');
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(2);
      await expect(page.locator(TOAST))
        .toHaveText('Servicio DataIDEE: se han encontrado 2 colecciones');
      await expect(page.locator('#m-layerswitcher-addservices-search-input'))
        .toHaveValue(`${DATAIDEE_BASE}/ogc`);
      expect(calls.filter((path) => path === '/data-idee-api/ogc')).toHaveLength(1);
      expect(calls.filter((path) => path === '/data-idee-api/ogc/collections')).toHaveLength(1);
      expect(calls).not.toContain('/data-idee-api');
      expect(calls).not.toContain('/data-idee-api/');
      expect(calls).not.toContain('/data-idee-api/collections');
      expect(calls).not.toContain('/data-idee-api/ogc/conformance');
    });

    test('DataIDEE desde la raíz {base}/ogc: no prueba WMTS, WMS ni WFS', async ({ page }) => {
      const calls = await mockDataIDEEBase(page, { login: true });
      await openService(page, impl, `${DATAIDEE_BASE}/ogc`);

      await expect(page.locator(MODE_SELECT)).toHaveValue('dataidee');
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(2);
      expect(calls.filter((path) => path === '/data-idee-api/ogc/collections')).toHaveLength(1);
      expect(calls).not.toContain('/data-idee-api/ogc');
      expect(calls).not.toContain('/data-idee-api/ogc/');
    });

    test('DataIDEE ya abierto en otra ruta: va directo a /ogc sin probar WMTS, WMS ni WFS', async ({ page }) => {
      const base = 'https://known.test/svc';
      const calls = await mockDataIDEEBase(page, { base });
      await openService(page, impl, base, { [`${base}/ogc`]: { mode: 'dataidee' } });

      await expect(page.locator(MODE_SELECT)).toHaveValue('dataidee');
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(2);
      expect(calls.filter((path) => path === '/svc/ogc/collections')).toHaveLength(1);
      expect(calls).not.toContain('/svc');
      expect(calls).not.toContain('/svc/');
      expect(calls).not.toContain('/svc/collections');
    });

    test('DataIDEE desde la URL base sin colecciones visibles: candado y aviso para iniciar sesión', async ({ page }) => {
      await mockDataIDEEBase(page, { collections: [], login: true });
      await openService(page, impl, DATAIDEE_BASE);

      await expect(page.locator(MODE_SELECT)).toHaveValue('dataidee');
      await expect(page.locator(AUTH_CONTAINER)).toBeVisible();
      await expect(page.locator(TOAST)).toHaveText('Servicio DataIDEE: no hay colecciones visibles sin sesión. '
        + 'Inicie sesión con el candado para ver las suyas');
    });

    test('DataIDEE desde la URL base con el listado protegido: candado y aviso de que requiere sesión', async ({ page }) => {
      await mockDataIDEEBase(page, { collectionsStatus: 401, login: true });
      await openService(page, impl, DATAIDEE_BASE);

      await expect(page.locator(MODE_SELECT)).toHaveValue('dataidee');
      await expect(page.locator(AUTH_CONTAINER)).toBeVisible();
      await expect(page.locator('div.m-dialog.error'))
        .toContainText('El servicio requiere iniciar sesión para consultar sus capas');
      await expect(page.locator('.m-toast')).toHaveCount(0);
    });

    test('DataIDEE desde la URL base con un listado que no se puede leer: error y no se abre', async ({ page }) => {
      await mockDataIDEEBase(page, { collectionsStatus: 500 });
      await openService(page, impl, DATAIDEE_BASE);

      await expect(page.locator('div.m-dialog.error')).toContainText(
        `Se ha encontrado la API OGC del servicio DataIDEE (${DATAIDEE_BASE}/ogc)`,
      );
      await expect(page.locator(MODE_SELECT)).toHaveCount(0);
      await expect(page.locator('.m-toast')).toHaveCount(0);
    });

    test('Una URL sin API OGC en /ogc sigue el flujo genérico y no avisa de DataIDEE', async ({ page }) => {
      const calls = [];
      await page.route('https://other.test/**', (route) => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
        calls.push(new URL(route.request().url()).pathname);
        return route.fulfill({
          status: 404, headers: { ...CORS, 'content-type': 'application/json' }, body: '{"status":404}',
        });
      });
      await openService(page, impl, 'https://other.test/app');

      await expect(page.locator('div.m-dialog.error')).toBeVisible();
      await expect(page.locator('div.m-dialog.error')).not.toContainText('DataIDEE');
      await expect(page.locator(MODE_SELECT)).toHaveCount(0);
      await expect(page.locator('.m-toast')).toHaveCount(0);
      expect(calls).toContain('/app/ogc');
    });

    test('Nº de elementos vacío por defecto: solo se envía "limit" si el usuario lo indica', async ({ page }) => {
      const calls = await mockService(page);
      await openService(page, impl, `${ROOT}/collections/local:rutas`);
      const items = () => calls.filter((c) => c.path.endsWith('/collections/local:rutas/items'));
      const check = page.locator('#m-layerswitcher-ogcCContainer #m-layerswitcher-ogc-check-button');
      const limit = page.locator('#m-layerswitcher-ogc-limit-items');

      await page.click('#m-layerswitcher-ogcCContainer input[name="m-layerswitcher-ogc-filter"][value="others"]');
      await expect(limit).toHaveValue('');

      await check.click();
      await expect.poll(() => items().length).toBe(1);
      expect(items()[0].url.searchParams.has('limit')).toBe(false);

      await limit.fill('5');
      await check.click();
      await expect.poll(() => items().length).toBe(2);
      expect(items()[1].url.searchParams.get('limit')).toBe('5');

      await limit.fill(' ');
      await page.click(ADD_BUTTON);
      await expect.poll(() => items().length).toBeGreaterThan(2);
      expect(items().slice(2).some((c) => c.url.searchParams.has('limit'))).toBe(false);
    });

    test('DataIDEE sin login: oculta el candado y crea una capa DataIDEE sin "f" ni token', async ({ page }) => {
      const calls = await mockService(page, { login: false });
      await openService(page, impl, `${ROOT}/collections`);

      await page.selectOption(MODE_SELECT, 'dataidee');
      await expect.poll(() => calls.some((c) => c.path === `${AUTH_API}/me` && c.method === 'GET')).toBe(true);
      await expect(page.locator(AUTH_CONTAINER)).toBeHidden();
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(2);

      await page.selectOption(LAYER_SELECT, 'local:farmacias');
      await page.click(ADD_BUTTON);
      await expect.poll(() => itemsCall(calls, 'local:farmacias')).toBeTruthy();
      const request = itemsCall(calls, 'local:farmacias');
      expect(request.url.searchParams.has('f')).toBe(false);
      expect(request.url.searchParams.has('token')).toBe(false);
      expect(request.authorization).toBeUndefined();
      expect(await page.evaluate(() => window.mapjs.getDataIDEE().map((l) => l.name))).toEqual(['local:farmacias']);
      expect((await readStorage(page))[ROOT].mode).toBe('dataidee');
    });

    test('DataIDEE sin colecciones visibles: «Comprobar» avisa y no falla', async ({ page }) => {
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await mockService(page, { login: true, publicCollections: false });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });

      await expect(page.locator(AUTH_BUTTON)).toHaveClass(/m-layerswitcher-auth-unlocked/);
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(0);
      await page.click('#m-layerswitcher-ogcCContainer #m-layerswitcher-ogc-check-button');
      await expect(page.locator('div.m-dialog.error'))
        .toContainText('No se han encontrado capas en este servicio');
      expect(errors).toEqual([]);
    });

    test('DataIDEE con login: envía Bearer a colecciones, items y metadatos; cerrar sesión lo retira', async ({ page }) => {
      const token = jwt(3600);
      let releaseLogin;
      const loginGate = new Promise((resolve) => { releaseLogin = resolve; });
      const calls = await mockService(page, { login: true, tokens: { login: token }, loginGate });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });

      const lock = page.locator(AUTH_BUTTON);
      await expect(lock).toHaveClass(/m-layerswitcher-auth-unlocked/);
      await expect(page.locator(`${LAYER_SELECT} option[value]:not([value=""])`)).toHaveCount(2);

      await lock.click();
      await page.fill('#m-layerswitcher-auth-user', 'usuario');
      await page.fill('#m-layerswitcher-auth-password', 'secret');
      await page.click('.m-layerswitcher-auth-save');

      await expect(page.locator('.m-layerswitcher-auth-modal')).toHaveCount(0);
      await expect(lock).toHaveClass(/m-layerswitcher-auth-pending/);
      await expect(lock).toHaveClass(/m-layerswitcher-anim-water-drop/);
      await expect(lock).toBeDisabled();
      releaseLogin();
      await expect(lock).toHaveClass(/m-layerswitcher-auth-locked/);
      await expect(lock).toBeEnabled();

      // Login en la API de autenticación de DataIDEE: su respuesta ({ token }) no trae
      // refresh token
      expect(calls.some((c) => c.path === `${AUTH_API}/login` && c.method === 'POST')).toBe(true);
      await expect(page.locator(`${LAYER_SELECT} option[value="local:privada"]`)).toHaveCount(1);
      expect(calls.some((c) => c.path === '/api/collections' && c.authorization === `Bearer ${token}`)).toBe(true);
      expect((await readStorage(page))[ROOT].session).toEqual({ accessToken: token });

      await page.selectOption(LAYER_SELECT, 'local:privada');
      await page.click(ADD_BUTTON);
      await expect.poll(() => itemsCall(calls, 'local:privada')).toBeTruthy();
      // La capa DataIDEE envía el token en la cabecera, no como parámetro
      expect(itemsCall(calls, 'local:privada').authorization).toBe(`Bearer ${token}`);
      expect(itemsCall(calls, 'local:privada').url.searchParams.has('token')).toBe(false);
      expect(await page.evaluate(() => window.mapjs.getDataIDEE()[0].getToken())).toBe(token);

      // Cerrar sesión desde el candado cerrado: también se cierra en el servicio
      await page.click('#layerswitcher-add-layer');
      await page.fill('#m-layerswitcher-addservices-search-input', `${ROOT}/collections`);
      await page.press('#m-layerswitcher-addservices-search-input', 'Enter');
      await expect(page.locator(AUTH_BUTTON)).toHaveClass(/m-layerswitcher-auth-locked/);
      await page.click(AUTH_BUTTON);
      await expect(page.locator(AUTH_BUTTON)).toHaveClass(/m-layerswitcher-auth-unlocked/);
      await expect(page.locator(`${LAYER_SELECT} option[value="local:privada"]`)).toHaveCount(0);
      expect((await readStorage(page))[ROOT].session).toBeUndefined();
      expect(await page.evaluate(() => window.mapjs.getDataIDEE()[0].getToken())).toBeUndefined();
      await expect.poll(() => calls.find((c) => c.path === `${AUTH_API}/logout`)?.authorization)
        .toBe(`Bearer ${token}`);
    });

    test('DataIDEE autenticado envía Bearer también en queryables, conteo y metadatos', async ({ page }) => {
      const token = jwt(3600);
      const calls = await mockService(page, { login: true, tokens: { login: token } });
      await openService(page, impl, `${ROOT}/collections`, {
        [ROOT]: { mode: 'dataidee', session: { accessToken: token } },
      });

      await expect(page.locator(`${LAYER_SELECT} option[value="local:privada"]`)).toHaveCount(1);
      expect(calls.some((call) => call.path === '/api/collections'
        && call.authorization === `Bearer ${token}`)).toBe(true);
      await page.evaluate(async ({ root, authToken }) => {
        // eslint-disable-next-line no-underscore-dangle
        const mode = window.mp.controls[0].ogcModes_.dataidee;
        await mode.getQueryables(root, 'local:privada');
        await mode.countFeatures(root, { name: 'local:privada' });
        const { url, options } = mode.getLayerInfoRequest({
          url: `${root}/`, name: 'local:privada', getToken: () => authToken,
        });
        await IDEE.remote.get(url, null, options);
      }, { root: ROOT, authToken: token });

      expect(calls.find((call) => call.path.endsWith('/queryables')).authorization).toBe(`Bearer ${token}`);
      expect(calls.find((call) => call.path.endsWith('/collections/local:privada/items')).authorization)
        .toBe(`Bearer ${token}`);
      expect(calls.find((call) => call.path === '/api/collections/local:privada').authorization)
        .toBe(`Bearer ${token}`);
    });

    test('DataIDEE con el contrato anterior (/auth/login): detecta el login e inicia sesión', async ({ page }) => {
      const token = jwt(3600);
      const calls = await mockService(page, {
        login: true, legacy: true, tokens: { login: token },
      });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });

      const lock = page.locator(AUTH_BUTTON);
      await expect(lock).toHaveClass(/m-layerswitcher-auth-unlocked/);
      await lock.click();
      await page.fill('#m-layerswitcher-auth-user', 'usuario');
      await page.fill('#m-layerswitcher-auth-password', 'secret');
      await page.click('.m-layerswitcher-auth-save');
      await expect(lock).toHaveClass(/m-layerswitcher-auth-locked/);

      expect(calls.some((c) => c.path === '/api/auth/login' && c.method === 'POST')).toBe(true);
      await expect(page.locator(`${LAYER_SELECT} option[value="local:privada"]`)).toHaveCount(1);
      expect((await readStorage(page))[ROOT].session).toEqual({ accessToken: token, refreshToken: 'refresh-1' });
    });

    test('DataIDEE con credenciales incorrectas: el candado sigue abierto y se avisa al usuario', async ({ page }) => {
      await mockService(page, { login: true, tokens: { login: jwt(3600) } });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });

      await page.click(AUTH_BUTTON);
      await page.fill('#m-layerswitcher-auth-user', 'usuario');
      await page.fill('#m-layerswitcher-auth-password', 'otra');
      await page.click('.m-layerswitcher-auth-save');

      await expect(page.locator(AUTH_BUTTON)).toHaveClass(/m-layerswitcher-auth-unlocked/);
      await expect(page.locator('div.m-dialog.error')).toContainText('Usuario o contraseña incorrectos');
      expect((await readStorage(page))[ROOT].session).toBeUndefined();
    });

    test('Formulario de sesión: «Guardar» solo con usuario y contraseña o un token válido', async ({ page }) => {
      await mockService(page, { login: true });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });
      await page.click(AUTH_BUTTON);

      const save = page.locator('.m-layerswitcher-auth-save');
      const status = page.locator('.m-layerswitcher-auth-token-status');
      await expect(save).toBeDisabled();
      await page.fill('#m-layerswitcher-auth-user', 'usuario');
      await expect(save).toBeDisabled();
      await page.fill('#m-layerswitcher-auth-password', 'secret');
      await expect(save).toBeEnabled();

      // Con algo en el token se usa el token: usuario y contraseña quedan deshabilitados
      await page.fill('#m-layerswitcher-auth-token', 'no-es-un-jwt');
      await expect(save).toBeDisabled();
      await expect(status).toHaveText('El token no tiene un formato válido');
      await expect(page.locator('#m-layerswitcher-auth-user')).toBeDisabled();
      await expect(page.locator('#m-layerswitcher-auth-password')).toBeDisabled();

      await page.fill('#m-layerswitcher-auth-token', jwt(-60));
      await expect(save).toBeDisabled();
      await expect(status).toContainText('El token ha caducado');

      await page.fill('#m-layerswitcher-auth-token', jwt(3600));
      await expect(save).toBeEnabled();
      await expect(status).toContainText('Token válido hasta');

      await page.click('.m-layerswitcher-auth-cancel');
      await expect(page.locator('.m-layerswitcher-auth-modal')).toHaveCount(0);
    });

    test('DataIDEE con token: se comprueba con /auth-api/auth/me y se usa como Bearer', async ({ page }) => {
      const token = jwt(3600);
      const calls = await mockService(page, { login: true });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });
      await page.click(AUTH_BUTTON);
      await page.fill('#m-layerswitcher-auth-token', token);
      await page.click('.m-layerswitcher-auth-save');

      await expect(page.locator(AUTH_BUTTON)).toHaveClass(/m-layerswitcher-auth-locked/);
      expect(calls.some((c) => c.path === `${AUTH_API}/me` && c.authorization === `Bearer ${token}`))
        .toBe(true);
      expect(calls.some((c) => c.path === `${AUTH_API}/login`)).toBe(false);
      await expect(page.locator(`${LAYER_SELECT} option[value="local:privada"]`)).toHaveCount(1);
      expect((await readStorage(page))[ROOT].session).toEqual({ accessToken: token });
    });

    test('DataIDEE con token rechazado por el servicio: avisa y no inicia sesión', async ({ page }) => {
      await mockService(page, { login: true, rejectToken: true });
      await openService(page, impl, `${ROOT}/collections`, { [ROOT]: { mode: 'dataidee' } });
      await page.click(AUTH_BUTTON);
      await page.fill('#m-layerswitcher-auth-token', jwt(3600));
      await page.click('.m-layerswitcher-auth-save');

      await expect(page.locator(AUTH_BUTTON)).toHaveClass(/m-layerswitcher-auth-unlocked/);
      await expect(page.locator('div.m-dialog.error')).toContainText('El servicio no ha aceptado el token');
      expect((await readStorage(page))[ROOT].session).toBeUndefined();
    });

    test('DataIDEE con token caducado: se renueva antes de listar las colecciones', async ({ page }) => {
      const expired = jwt(-60);
      const refreshed = jwt(3600);
      const calls = await mockService(page, { login: true, tokens: { refresh: refreshed } });
      await openService(page, impl, `${ROOT}/collections`, {
        [ROOT]: { mode: 'dataidee', session: { accessToken: expired } },
      });

      await expect(page.locator(AUTH_BUTTON)).toHaveClass(/m-layerswitcher-auth-locked/);
      // La API de autenticación de DataIDEE renueva por GET con el token actual
      const refreshCall = calls.find((c) => c.path === `${AUTH_API}/refresh`);
      expect(refreshCall.method).toBe('GET');
      expect(refreshCall.authorization).toBe(`Bearer ${expired}`);
      await expect(page.locator(`${LAYER_SELECT} option[value="local:privada"]`)).toHaveCount(1);
      expect(calls.some((c) => c.path === '/api/collections' && c.authorization === `Bearer ${refreshed}`)).toBe(true);
      expect((await readStorage(page))[ROOT].session.accessToken).toBe(refreshed);
    });

    test('DataIDEE con renovación fallida: se cierra la sesión y se avisa al usuario', async ({ page }) => {
      await mockService(page, { login: true, refreshOk: false });
      await openService(page, impl, `${ROOT}/collections`, {
        [ROOT]: { mode: 'dataidee', session: { accessToken: jwt(-60) } },
      });

      await expect(page.locator(AUTH_BUTTON)).toHaveClass(/m-layerswitcher-auth-unlocked/);
      await expect(page.locator('div.m-dialog.error')).toContainText('La sesión del servicio ha caducado');
      expect((await readStorage(page))[ROOT].session).toBeUndefined();
    });

    test('Resultados de un servicio: «Añadir» va en el pie junto a «Cerrar» y se quita con una búsqueda nueva', async ({ page }) => {
      await mockWMS(page);
      await page.route('https://unreachable.test/**', (route) => route.abort());
      await openService(page, impl, WMS_URL);

      await expect(page.locator('#m-layerswitcher-all')).toBeVisible();
      await expect(page.locator(FOOTER_BUTTONS)).toHaveText(['Añadir', 'Cerrar']);
      const destination = page.locator('select.m-layerswitcher-groups-fields');
      await expect(destination).toBeVisible();
      await expect(destination.locator('option')).toHaveText(['Añadir al mapa']);

      // Una búsqueda nueva quita la acción; un servicio sin respuesta muestra un aviso claro
      await searchService(page, 'https://unreachable.test/collections');
      await expect(page.locator('div.m-dialog.error')).toContainText('No se ha podido acceder al servicio');
      await page.click('div.m-dialog.error div.m-button > button');
      await expect(page.locator(FOOTER_BUTTONS)).toHaveText(['Cerrar']);

      await searchService(page, WMS_URL);
      await page.check('#capa1');
      await page.click('#m-layerswitcher-addservices-add-btn');
      await expect(page.locator('div.m-dialog.info')).toHaveCount(0);
      expect(await page.evaluate(() => window.mapjs.getWMS().map((l) => l.name))).toEqual(['capa1']);
    });

    test('Selector de destino: siempre visible con «Añadir al mapa» y con los grupos del mapa si los hay', async ({ page }) => {
      const destination = page.locator('select.m-layerswitcher-groups-fields');
      await mockWMS(page);

      // Sin grupos: solo «Añadir al mapa», visible y habilitado
      await openMap(page, impl);
      await page.click('#layerswitcher-add-layer');
      await searchService(page, WMS_URL);
      await expect(destination).toBeVisible();
      await expect(destination).toBeEnabled();
      await expect(destination.locator('option')).toHaveText(['Añadir al mapa']);

      // Con un grupo: también el grupo
      await openMap(page, impl, () => {
        window.mapjs.addLayers(new IDEE.layer.LayerGroup({ name: 'grupo', legend: 'Grupo de prueba' }));
      });
      await page.click('#layerswitcher-add-layer');
      await searchService(page, WMS_URL);
      await expect(destination.locator('option')).toHaveText(['Añadir al mapa', 'Grupo de prueba']);
    });
  });
};
