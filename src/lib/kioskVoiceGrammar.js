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

function extrasFor(product) {
  return [...new Set((product.extras_web || []).filter(({ unidades }) => unidades == null || unidades <= 1)
    .map(({ variante, nombre }) => phrase(variante || nombre)).filter(Boolean))];
}

export function kioskSpeechGrammar(products, recentProduct) {
  const phrases = new Set([
    'ver pedido', 'ver mi pedido', 'ver el pedido', 'ir a caja', 'terminar mi pedido',
    'listo', 'nada más', 'no gracias', 'gracias', 'sin extras', 'así está bien',
    'por favor', 'quiero', 'dame', 'no quiero', 'no me pongas', 'con', 'sin', 'y', 'cero', '[unk]',
  ]);

  for (const product of products) {
    const name = phrase(product.nombre);
    if (!name) continue;
    const options = extrasFor(product);
    for (const label of [name, ...(menuVoiceAliases[name] || [])]) {
      const [single, multiple] = variants(label);
      phrases.add(single).add(multiple).add('quiero un ' + single).add('quiero una ' + single)
        .add('dame un ' + single).add('un ' + single + ' por favor').add('no quiero un ' + single);
      for (const [index, amount] of quantities.entries()) {
        const item = index < 2 ? single : multiple;
        phrases.add(amount + ' ' + item);
        phrases.add('dame ' + amount + ' ' + item);
      }
      for (const option of options) {
        const addition = option.startsWith('sin ') ? option : 'con ' + option;
        phrases.add(single + ' ' + addition).add(multiple + ' ' + addition)
          .add('un ' + single + ' ' + addition).add('dame dos ' + multiple + ' ' + addition);
      }
    }
  }

  if (recentProduct) {
    for (const option of extrasFor(recentProduct)) {
      phrases.add(option).add(option.startsWith('sin ') ? option : 'con ' + option);
    }
  }
  return JSON.stringify([...phrases]);
}

export function completeRecognition(text) {
  return text && !text.includes('[unk]') ? text.trim() : '';
}
