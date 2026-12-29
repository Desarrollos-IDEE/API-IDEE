<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8"%>
<%@ page import="es.api_idee.plugins.PluginsManager"%>
<%@ page import="java.util.Map"%>

<!DOCTYPE html>
<html lang="en">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=0">
    <meta http-equiv="X-UA-Compatible" content="IE=edge" />
    <meta name="idee" content="yes">
    <title>Visor base</title>
    <link type="text/css" rel="stylesheet" href="assets/css/apiidee.ol.min.css">
    <link href="plugins/sharemap/sharemap.ol.min.css" rel="stylesheet" />
    <link href="plugins/mousesrs/mousesrs.ol.min.css" rel="stylesheet" />
    <link href="plugins/backimglayer/backimglayer.ol.min.css" rel="stylesheet" />
    <link href="plugins/selectionzoom/selectionzoom.ol.min.css" rel="stylesheet" />
    <link href="plugins/contactlink/contactlink.ol.min.css" rel="stylesheet" />
    <link href="plugins/locator/locator.ol.min.css" rel="stylesheet" />
    <link href="plugins/layerswitcher/layerswitcher.ol.min.css" rel="stylesheet" />
    <link href="plugins/viewmanagement/viewmanagement.ol.min.css" rel="stylesheet" />
    <link href="plugins/help/help.ol.min.css" rel="stylesheet" />
    <link href="plugins/vectorsmanagement/vectorsmanagement.ol.min.css" rel="stylesheet" />
    <link href="plugins/printviewmanagement/printviewmanagement.ol.min.css" rel="stylesheet" />
    <link href="plugins/comparators/comparators.ol.min.css" rel="stylesheet" />


    </link>
    <style type="text/css">
        html,
        body {
            margin: 0;
            padding: 0;
            height: 100%;
            overflow: hidden;
        }
    </style>
    <%
      Map<String, String[]> parameterMap = request.getParameterMap();
      PluginsManager.init (getServletContext());
      String[] cssfiles = PluginsManager.getCSSFiles(parameterMap);
      for (int i = 0; i < cssfiles.length; i++) {
         String cssfile = cssfiles[i];
   %>
    <link type="text/css" rel="stylesheet" href="plugins/<%=cssfile%>">
    </link>
    <%
      } %>
</head>

<body>
    <div id="mapjs" class="m-container"></div>
    <script type="text/javascript" src="vendor/browser-polyfill.js"></script>
    <script type="text/javascript" src="js/apiidee.ol.min.js"></script>
    <script type="text/javascript" src="js/configuration.js"></script>
    <script type="text/javascript" src="plugins/sharemap/sharemap.ol.min.js"></script>
    <script type="text/javascript" src="plugins/mousesrs/mousesrs.ol.min.js"></script>
    <script type="text/javascript" src="plugins/backimglayer/backimglayer.ol.min.js"></script>
    <script type="text/javascript" src="plugins/selectionzoom/selectionzoom.ol.min.js"></script>
    <script type="text/javascript" src="plugins/contactlink/contactlink.ol.min.js"></script>
    <script type="text/javascript" src="plugins/locator/locator.ol.min.js"></script>
    <script type="text/javascript" src="plugins/layerswitcher/layerswitcher.ol.min.js"></script>
    <script type="text/javascript" src="plugins/viewmanagement/viewmanagement.ol.min.js"></script>
    <script type="text/javascript" src="plugins/help/help.ol.min.js"></script>
    <script type="text/javascript" src="plugins/vectorsmanagement/vectorsmanagement.ol.min.js"></script>
    <script type="text/javascript" src="plugins/printviewmanagement/printviewmanagement.ol.min.js"></script>
    <script type="text/javascript" src="plugins/comparators/comparators.ol.min.js"></script>
    <%
      String[] jsfiles = PluginsManager.getJSFiles(parameterMap);
      for (int i = 0; i < jsfiles.length; i++) {
         String jsfile = jsfiles[i];
   %>
    <script type="text/javascript" src="plugins/<%=jsfile%>"></script>

    <%
      }
   %>
    <script type="text/javascript">
        const map = IDEE.map({
            container: 'mapjs',
            controls: ['panzoom', 'scale*true', 'scaleline', 'rotate', 'location', 'getfeatureinfo'],
            zoom: 5,
            maxZoom: 20,
            minZoom: 4,
            center: [-467062.8225, 4683459.6216],
        });

        let wmts = new IDEE.layer.WMTS({
            url: "https://www.ign.es/wmts/mapa-raster?",
            name: "MTN",
            matrixSet: "GoogleMapsCompatible",
            legend: "Mapa ráster"
        }, {
            format: 'image/png'
        });
        // map.addWMTS(wmts);

        const wms = new IDEE.layer.WMS({
            url: 'http://www.ign.es/wms-inspire/unidades-administrativas?',
            name: 'AU.AdministrativeBoundary',
            legend: 'Limite administrativo',
            tiled: false,
        }, {});
        map.addWMS(wms);

        const layerinicial = new IDEE.layer.WMS({
            url: 'https://www.ign.es/wms-inspire/unidades-administrativas?',
            name: 'AU.AdministrativeBoundary',
            legend: 'Limite administrativo',
            tiled: false,
        }, {});

        const layerUA = new IDEE.layer.WMS({
            url: 'https://www.ign.es/wms-inspire/unidades-administrativas?',
            name: 'AU.AdministrativeUnit',
            legend: 'Unidad administrativa',
            tiled: false
        }, {});

        map.addLayers([layerinicial, layerUA]);

        // IGNSearch, XYLocator, IGNSearchLocator e InfoCatastro (obsoletos) -> Locator
        const mp = new IDEE.plugin.Locator({
            collapsed: false,
            position: 'left',
            byPlaceAddressPostal: {
                maxResults: 10,
                noProcess: 'poblacion',
                countryCode: 'es',
                reverse: true,
                urlCandidates: 'http://servicios-de-busqueda-publico.desarrollo.guadaltel.es/geocoder/api/geocoder/candidatesJsonp',
                urlFind: 'http://servicios-de-busqueda-publico.desarrollo.guadaltel.es/geocoder/api/geocoder/findJsonp',
                urlReverse: 'http://servicios-de-busqueda-publico.desarrollo.guadaltel.es/geocoder/api/geocoder/reverseGeocode',
            },
            byCoordinates: true,
            byParcelCadastre: true,
        });
        // Attributions (obsoleto como plugin) -> control del núcleo
        const mp2 = new IDEE.control.Attributions({
            scale: 10000,
        });

        const mp3 = new IDEE.plugin.ShareMap({
            baseUrl: window.location.href.substring(0, window.location.href.indexOf('api-idee')) + "api-idee/",
            position: 'BR',
        });
        // ZoomExtent, ZoomPanel, PredefinedZoom y ViewHistory (obsoletos) -> ViewManagement
        const mp6 = new IDEE.plugin.ViewManagement({
            position: 'left',
            collapsible: true,
            collapsed: true,
            predefinedZoom: [{
                name: 'Zoom a la extensión del mapa',
                bbox: [-2563852.2025329857, 3178130.5783665525, 567008.4760278338, 5443112.600512895],
            }],
            zoomExtent: true,
            zoompanel: true,
            viewhistory: true,
        });
        const mp7 = new IDEE.plugin.MouseSRS({
            srs: 'EPSG:4326',
            label: 'WGS84',
            precision: 6,
            geoDecimalDigits: 4,
            utmDecimalDigits: 2,
        });

        // TOC y BeautyTOC (obsoletos) -> Layerswitcher
        const mp8 = new IDEE.plugin.Layerswitcher({
            collapsed: true,
        });

        const mp9 = new IDEE.plugin.BackImgLayer({
            position: 'TR',
            collapsible: true,
            collapsed: true,
            layerId: 0,
            layerVisibility: true,
            layerOpts: [{
                    id: 'mapa',
                    preview: 'plugins/backimglayer/images/svqmapa.png',
                    title: 'Mapa',
                    layers: [new IDEE.layer.WMTS({
                        url: 'http://www.ign.es/wmts/ign-base?',
                        name: 'IGNBaseTodo',
                        legend: 'Mapa IGN',
                        matrixSet: 'GoogleMapsCompatible',
                        isBase: true,
                        displayInLayerSwitcher: false,
                        queryable: false,
                        visible: true,
                        format: 'image/jpeg',
                    })],
                },
                {
                    id: 'imagen',
                    title: 'Imagen',
                    preview: 'plugins/backimglayer/images/svqimagen.png',
                    layers: [new IDEE.layer.WMTS({
                        url: 'http://www.ign.es/wmts/pnoa-ma?',
                        name: 'OI.OrthoimageCoverage',
                        legend: 'Imagen (PNOA)',
                        matrixSet: 'GoogleMapsCompatible',
                        isBase: true,
                        displayInLayerSwitcher: false,
                        queryable: false,
                        visible: true,
                        format: 'image/jpeg',
                    })],
                },
                {
                    id: 'hibrido',
                    title: 'Híbrido',
                    preview: 'plugins/backimglayer/images/svqhibrid.png',
                    layers: [new IDEE.layer.WMTS({
                            url: 'http://www.ign.es/wmts/pnoa-ma?',
                            name: 'OI.OrthoimageCoverage',
                            legend: 'Imagen (PNOA)',
                            matrixSet: 'GoogleMapsCompatible',
                            isBase: false,
                            displayInLayerSwitcher: false,
                            queryable: false,
                            visible: true,
                            format: 'image/jpeg',
                        }),
                        new IDEE.layer.WMTS({
                            url: 'http://www.ign.es/wmts/ign-base?',
                            name: 'IGNBaseOrto',
                            matrixSet: 'GoogleMapsCompatible',
                            legend: 'Mapa IGN',
                            isBase: true,
                            displayInLayerSwitcher: false,
                            queryable: false,
                            visible: true,
                            format: 'image/png',
                        })
                    ],
                },
                {
                    id: 'lidar',
                    preview: 'plugins/backimglayer/images/svqlidar.png',
                    title: 'LIDAR',
                    layers: [new IDEE.layer.WMTS({
                        url: 'https://wmts-mapa-lidar.idee.es/lidar?',
                        name: 'EL.GridCoverageDSM',
                        legend: 'Modelo Digital de Superficies LiDAR',
                        matrixSet: 'GoogleMapsCompatible',
                        isBase: true,
                        displayInLayerSwitcher: false,
                        queryable: false,
                        visible: true,
                        format: 'image/png',
                    })],
                },
            ],
        });

        const mp10 = new IDEE.plugin.SelectionZoom({
            position: 'TL',
            collapsible: true,
            collapsed: true,
            layerId: 0,
            layerVisibility: true,
            layerOpts: [{
                    id: 'peninsula',
                    preview: 'plugins/selectionzoom/images/espana.png',
                    title: 'Peninsula',
                    bbox: {
                        x: {
                            min: -1200091.444315327,
                            max: 365338.89496508264,
                        },
                        y: {
                            min: 4348955.797933925,
                            max: 5441088.058207252,
                        },
                    },
                    zoom: 7,
                },
                {
                    id: 'canarias',
                    title: 'Canarias',
                    preview: 'plugins/selectionzoom/images/canarias.png',
                    bbox: {
                        x: {
                            min: -2170190.6639824593,
                            max: -1387475.4943422542,
                        },
                        y: {
                            min: 3091778.038884449,
                            max: 3637844.1689537475,
                        },
                    },
                    zoom: 8,
                },
                {
                    id: 'baleares',
                    title: 'Baleares',
                    preview: 'plugins/selectionzoom/images/baleares.png',
                    bbox: {
                        x: {
                            min: 115720.89020469127,
                            max: 507078.4750247937,
                        },
                        y: {
                            min: 4658411.436032817,
                            max: 4931444.501067467,
                        },
                    },
                    zoom: 9,
                },
                {
                    id: 'ceuta',
                    preview: 'plugins/selectionzoom/images/ceuta.png',
                    title: 'Ceuta',
                    bbox: {
                        x: {
                            min: -599755.2558583047,
                            max: -587525.3313326766,
                        },
                        y: {
                            min: 4281734.817081453,
                            max: 4290267.100363785,
                        },
                    },
                    zoom: 14,
                },
                {
                    id: 'melilla',
                    preview: 'plugins/selectionzoom/images/melilla.png',
                    title: 'Melilla',
                    bbox: {
                        x: {
                            min: -334717.4178261766,
                            max: -322487.4933005484,
                        },
                        y: {
                            min: 4199504.016876071,
                            max: 4208036.300158403,
                        },
                    },
                    zoom: 14,
                },
            ],
        });


        const mp23 = new IDEE.plugin.ContactLink({
            position: 'BR',
        });

        // FototecaHelp e IberpixHelp (obsoletos) -> Help, con sus enlaces de ayuda como contenido extra
        const mp24 = new IDEE.plugin.Help({
            position: 'right',
            finalExtraContents: [
                {
                    title: 'Ayuda de Fototeca',
                    content: '<p><a href="http://fototeca.cnig.es/help_es.pdf" target="_blank">Manual de ayuda de Fototeca</a></p><p>Contacto: <a href="mailto:fototeca@cnig.es">fototeca@cnig.es</a></p>',
                },
                {
                    title: 'Ayuda de Iberpix',
                    content: '<p><a href="https://www.ign.es/iberpix2/visor/help/Manual%20de%20Usuario.html?1Introduccion.html" target="_blank">Manual de usuario de Iberpix</a></p>',
                },
            ],
        });

        // GeometryDraw y SelectionDraw (obsoletos) -> VectorsManagement
        const mp25 = new IDEE.plugin.VectorsManagement({
            collapsed: true,
            collapsible: true,
            position: 'right',
        });

        // MeasureBar y OverviewMap (obsoletos como plugin) -> controles del núcleo
        const mp31 = new IDEE.control.MeasureBar();

        const mp32 = new IDEE.control.OverviewMap({
            position: 'right',
            fixed: true,
            zoom: 4,
            baseLayer: 'WMTS*http://www.ign.es/wmts/ign-base?*IGNBaseTodo*GoogleMapsCompatible*Mapa IGN*false*image/jpeg*false*false*true',
            collapsed: false,
            collapsible: true,
        });

        // PrinterMap y Georefimage (obsoletos) -> PrintViewManagement
        const mp34 = new IDEE.plugin.PrintViewManagement({
            collapsed: true,
            collapsible: true,
            position: 'right',
            printermap: true,
            georefImage: true,
            georefImageEpsg: false,
        });

        // Transparency (obsoleto) -> Comparators, solo con el comparador zonal y las mismas capas
        const mp38 = new IDEE.plugin.Comparators({
            position: 'left',
            collapsible: false,
            listLayers: [wmts, wms],
            transparencyParams: {},
            lyrcompareParams: false,
            mirrorpanelParams: false,
            windowsyncParams: false,
        });

        map.addPlugin(mp);
        map.addControls(mp2);
        map.addPlugin(mp3);
        map.addPlugin(mp6);
        map.addPlugin(mp7);
        map.addPlugin(mp8);
        map.addPlugin(mp9);
        map.addPlugin(mp10);
        map.addPlugin(mp23);
        map.addPlugin(mp24);
        map.addPlugin(mp25);
        map.addControls(mp31);
        map.addControls(mp32);
        map.addPlugin(mp34);
        map.addPlugin(mp38);
    </script>
</body>

<!-- Global site tag (gtag.js) - Google Analytics -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-19NTRSBP21"></script>
<script>
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-19NTRSBP21');
</script>

</html>
