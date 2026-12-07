const quantities = [
  'un', 'una', 'dos', 'tres', 'cuatro', 'cinco',
  'seis', 'siete', 'ocho', 'nueve', 'diez',
];

export const menuVoiceAliases = {
  'cold brew': ['café filtrado en frío', 'café de extracción en frío'],
  'caramel macchiato': ['maquiato de caramelo'],
};

const phrase = (value = '') => value.toLocaleLowerCase('es').trim().replace(/\s+/g, ' ');
const plural = (word) => word + (/[aeiouáéó]$/u.test(word) ? 's' : 'es');

function variants(name) {
  const [first, ...rest] = phrase(name).split(' ');
  return [phrase(name), [plural(first), ...rest].join(' ')];
}

const followUpPrefixes = ['', 'con ', 'ponle ', 'sí con ', 'sí ponle ', 'agrégale '];

function extrasFor(product) {
  return [...new Set((product.extras_web || []).filter(({ unidades }) => unidades == null || unidades <= 1)
    .flatMap(({ grupo, variante, nombre, unidades }) => {
      const label = phrase(variante || nombre);
      if (grupo !== 'Leche' || unidades === 0 || label.startsWith('leche ')) return [label];
      return label === 'avena' ? [label, 'leche de avena'] : [label, 'leche ' + label];
    }).filter(Boolean))];
}

export function kioskSpeechGrammar(products, recentProduct) {
  const phrases = new Set([
    'pagar en efectivo', 'pago en efectivo', 'pagar con qr', 'pago con qr',
    'pagar con código cu erre', 'pagar con código', 'ver pedido', 'ver mi pedido', 'ver el pedido', 'ir a caja', 'terminar mi pedido',
    'léeme mi pedido', 'leer mi pedido', 'quita el último', 'quitar el último', 'enviar pedido', 'sí enviar', 'no enviar', 'cancelar envío', 'aceptar', 'acepto mi pedido', 'aceptar pedido', 'confirmar pedido', 'dime todos los productos', 'dime los productos', 'qué productos tienen', 'qué tienen', 'leer la carta', 'dime la carta', 'mostrar la carta',
    'listo', 'nada más', 'no gracias', 'gracias', 'sin extras', 'así está bien',
    'por favor', 'quiero', 'dame', 'no quiero', 'no me pongas', 'con', 'sin', 'y', 'cero', '[unk]',
  ]);

  phrases.add('mesa uno').add('mesa una');
  for (const amount of quantities.slice(2)) phrases.add('mesa ' + amount);
  for (const product of products) {
    const name = phrase(product.nombre);
    if (!name) continue;
    const options = extrasFor(product);
    for (const label of [name, ...(menuVoiceAliases[name] || [])]) {
      const [single, multiple] = variants(label);
      phrases.add(single).add(multiple).add('quiero un ' + single).add('quiero una ' + single)
        .add('dame un ' + single).add('un ' + single + ' por favor').add('no quiero un ' + single);
      if (recentProduct) {
        for (const prefix of ['cámbialo por ', 'cambia por ', 'cambia el último por ', 'mejor quiero ', 'mejor ']) {
          phrases.add(prefix + single).add(prefix + 'un ' + single).add(prefix + 'una ' + single);
        }
      }
      for (const [index, amount] of quantities.entries()) {
        const item = index < 2 ? single : multiple;
        phrases.add(amount + ' ' + item);
        phrases.add('dame ' + amount + ' ' + item);
        if (recentProduct) phrases.add('cámbialo por ' + amount + ' ' + item);
      }
      for (const option of options) {
        const addition = option.startsWith('sin ') ? option : 'con ' + option;
        phrases.add(single + ' ' + addition).add(multiple + ' ' + addition)
          .add('un ' + single + ' ' + addition).add('dame dos ' + multiple + ' ' + addition);
      }
    }
  }

  if (recentProduct) {
    const options = extrasFor(recentProduct);
    for (const option of options) {
      if (option.startsWith('sin ')) phrases.add(option).add('sí ' + option);
      else for (const prefix of followUpPrefixes) phrases.add(prefix + option);
    }
    const additions = options.filter((option) => !option.startsWith('sin '));
    for (const first of additions) {
      for (const second of additions) {
        if (second !== first) phrases.add('con ' + first + ' y ' + second);
      }
    }
  }
  return JSON.stringify([...phrases]);
}

export function completeRecognition(text) {
  return text && !text.includes('[unk]') ? text.trim() : '';
}
