/**
 * Leyenda de una capa de un GeoPackage de visor: una muestra y el título de cada rango,
 * dibujados en un canvas del documento inyectado. No depende del motor del mapa: la
 * leyenda automática de IDEE.style.Generic falla con las tramas (fill.pattern).
 */

/**
 * Medidas de la leyenda, en píxeles.
 * @const
 * @type {Object<String, Number|String>}
 */
export const LEGEND_LAYOUT = Object.freeze({
  rowHeight: 22,
  swatchWidth: 28,
  swatchHeight: 16,
  padding: 4,
  gap: 8,
  maxWidth: 360,
  hatchSpacing: 5,
  font: '12px sans-serif',
  textColor: '#333333',
});

/**
 * Aplica un color con su opacidad al contexto.
 * @param {CanvasRenderingContext2D} context Contexto.
 * @param {String} property fillStyle o strokeStyle.
 * @param {{color: String, opacity: Number}} paint Color.
 */
const applyPaint = (context, property, paint) => {
  const ctx = context;
  ctx[property] = paint.color;
  ctx.globalAlpha = typeof paint.opacity === 'number' ? paint.opacity : 1;
};

/**
 * Dibuja un trazo con su grosor (limitado al tamaño de la muestra) y discontinuidad.
 * @param {CanvasRenderingContext2D} context Contexto.
 * @param {Object} stroke Opciones de trazo.
 * @param {function(): void} drawPath Traza la geometría.
 */
const drawStroke = (context, stroke, drawPath) => {
  const ctx = context;
  if (stroke && stroke.color) {
    ctx.save();
    applyPaint(ctx, 'strokeStyle', stroke);
    ctx.lineWidth = Math.min(stroke.width || 1, 3);
    ctx.setLineDash((stroke.linedash || []).map((value) => value / 2));
    drawPath();
    ctx.stroke();
    ctx.restore();
  }
};

/**
 * Dibuja una trama dentro de un rectángulo: líneas para hatch y cross, y puntos para el
 * resto. La rotación sigue el criterio de las tramas de la API: 0 son líneas verticales
 * y 90 horizontales.
 * @param {CanvasRenderingContext2D} context Contexto.
 * @param {Object} pattern Opciones de la trama.
 * @param {{x: Number, y: Number, width: Number, height: Number}} box Rectángulo.
 */
const drawPattern = (context, pattern, box) => {
  const ctx = context;
  const spacing = LEGEND_LAYOUT.hatchSpacing;
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.width, box.height);
  ctx.clip();
  applyPaint(ctx, 'strokeStyle', { color: pattern.color || '#000000', opacity: pattern.opacity });
  applyPaint(ctx, 'fillStyle', { color: pattern.color || '#000000', opacity: pattern.opacity });
  ctx.lineWidth = Math.min(pattern.size || 1, 2);
  if (pattern.name === 'hatch' || pattern.name === 'cross') {
    const angles = pattern.name === 'cross' ? [pattern.rotation || 0, (pattern.rotation || 0) + 90]
      : [pattern.rotation || 0];
    const centerX = box.x + (box.width / 2);
    const centerY = box.y + (box.height / 2);
    const reach = box.width + box.height;
    angles.forEach((degrees) => {
      const radians = (degrees * Math.PI) / 180;
      const direction = { x: Math.sin(radians), y: -Math.cos(radians) };
      const normal = { x: Math.cos(radians), y: Math.sin(radians) };
      for (let offset = -reach; offset <= reach; offset += spacing) {
        ctx.beginPath();
        ctx.moveTo(
          centerX + (normal.x * offset) - (direction.x * reach),
          centerY + (normal.y * offset) - (direction.y * reach),
        );
        ctx.lineTo(
          centerX + (normal.x * offset) + (direction.x * reach),
          centerY + (normal.y * offset) + (direction.y * reach),
        );
        ctx.stroke();
      }
    });
  } else {
    for (let x = box.x + 2; x < box.x + box.width; x += spacing) {
      for (let y = box.y + 2; y < box.y + box.height; y += spacing) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
  }
  ctx.restore();
};

/**
 * Dibuja la muestra de un rango.
 * @param {CanvasRenderingContext2D} context Contexto.
 * @param {{options: Object, primary: String}} entry Entrada de la leyenda.
 * @param {{x: Number, y: Number, width: Number, height: Number}} box Rectángulo.
 */
const drawSwatch = (context, entry, box) => {
  const ctx = context;
  if (entry.primary === 'lines') {
    const middle = box.y + (box.height / 2);
    drawStroke(ctx, entry.options.line?.stroke, () => {
      ctx.beginPath();
      ctx.moveTo(box.x, middle);
      ctx.lineTo(box.x + box.width, middle);
    });
  } else if (entry.primary === 'points') {
    const point = entry.options.point || {};
    const radius = Math.min(point.radius || 5, box.height / 2);
    const traceCircle = () => {
      ctx.beginPath();
      ctx.arc(box.x + (box.width / 2), box.y + (box.height / 2), radius - 1, 0, 2 * Math.PI);
    };
    if (point.fill?.color) {
      ctx.save();
      applyPaint(ctx, 'fillStyle', point.fill);
      traceCircle();
      ctx.fill();
      ctx.restore();
    }
    drawStroke(ctx, point.stroke, traceCircle);
  } else {
    const polygon = entry.options.polygon || {};
    if (polygon.fill?.pattern) {
      drawPattern(ctx, polygon.fill.pattern, box);
    } else if (polygon.fill?.color) {
      ctx.save();
      applyPaint(ctx, 'fillStyle', polygon.fill);
      ctx.fillRect(box.x, box.y, box.width, box.height);
      ctx.restore();
    }
    drawStroke(ctx, polygon.stroke, () => {
      ctx.beginPath();
      ctx.rect(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1);
    });
  }
};

/**
 * Recorta un texto con puntos suspensivos para que quepa en un ancho.
 * @param {CanvasRenderingContext2D} context Contexto con la fuente aplicada.
 * @param {String} text Texto.
 * @param {Number} width Ancho disponible.
 * @returns {String} Texto que cabe.
 */
const fitText = (context, text, width) => {
  let fitted = text;
  while (fitted.length > 1 && context.measureText(`${fitted}…`).width > width) {
    fitted = fitted.slice(0, -1);
  }
  return fitted === text ? text : `${fitted}…`;
};

/**
 * Dibuja leyendas de rangos.
 */
export default class RangeLegendRenderer {
  /**
   * @param {Document} targetDocument Documento en el que se crea el canvas.
   */
  constructor(targetDocument) {
    this.document_ = targetDocument;
  }

  /**
   * Dibuja la leyenda.
   * @param {Array<{title: String, options: Object, primary: String}>} entries Entradas.
   * @returns {String|null} URL data: de la imagen, o null si no hay entradas o el
   * navegador no permite dibujar.
   */
  render(entries) {
    const canvas = entries.length > 0 ? this.document_.createElement('canvas') : null;
    const context = canvas ? canvas.getContext('2d') : null;
    let url = null;
    if (context) {
      const {
        rowHeight, swatchWidth, swatchHeight, padding, gap, maxWidth, font, textColor,
      } = LEGEND_LAYOUT;
      const textX = padding + swatchWidth + gap;
      context.font = font;
      const textWidth = Math.max(...entries.map(({ title }) => context.measureText(title).width));
      canvas.width = Math.ceil(Math.min(maxWidth, textX + textWidth + padding));
      canvas.height = (padding * 2) + (entries.length * rowHeight);
      const available = canvas.width - textX - padding;
      context.font = font;
      context.textBaseline = 'middle';
      entries.forEach((entry, index) => {
        const top = padding + (index * rowHeight);
        drawSwatch(context, entry, {
          x: padding,
          y: top + ((rowHeight - swatchHeight) / 2),
          width: swatchWidth,
          height: swatchHeight,
        });
        context.globalAlpha = 1;
        context.fillStyle = textColor;
        context.fillText(fitText(context, entry.title, available), textX, top + (rowHeight / 2));
      });
      url = canvas.toDataURL('image/png');
    }
    return url;
  }
}
