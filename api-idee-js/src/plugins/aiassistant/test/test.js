import AIAssistant from 'facade/aiassistant';

// El switcher recrea los plugins buscando su clase en IDEE.plugin
IDEE.plugin.AIAssistant = AIAssistant;

// El núcleo de Cesium y los plugins se cargan del build local servido en /api-idee/
IDEE.config('API_IDEE_URL', `${window.location.origin}/api-idee/`);
IDEE.config('CESIUM_URL', `${window.location.origin}/api-idee/cesium/`);

// El asistente para Cesium sale del build del propio plugin (npm run build)
IDEE.config(IDEE.control.ImplementationSwitcher.NAME, IDEE.config.implementationswitcher
  .map((implementation) => (implementation.type !== 'cesium' ? implementation : {
    ...implementation,
    plugins: {
      aiassistant: {
        js: '/dist/aiassistant.cesium.min.js',
        css: '/dist/aiassistant.cesium.min.css',
      },
    },
  })));

IDEE.language.setLang('es');

let map = IDEE.map({
  container: 'mapjs',
  controls: ['implementationswitcher'],
});
window.map = map;

const mp = new AIAssistant({
  position: 'right', // left | right
  collapsed: true,
  // tooltip: 'Mi asistente',
  // serviceUrl: 'https://servicio-asistente.example.org',
});

const layerswitcher = new IDEE.plugin.Layerswitcher({
  position: 'left',
  collapsed: true,
  collapsible: true,
});

map.addPlugin(mp);
map.addPlugin(layerswitcher);
window.mp = mp;
window.layerswitcher = layerswitcher;

// Tras cambiar de implementación el mapa y los plugins son otros
window.addEventListener('idee:implementationchange', ({ detail }) => {
  map = detail.map;
  window.map = map;
  window.mp = map.getPlugins().find((plugin) => plugin.name === 'aiassistant');
  window.layerswitcher = map.getPlugins().find((plugin) => plugin.name === 'layerswitcher');
});
