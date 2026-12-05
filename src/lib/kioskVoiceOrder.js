import { menuVoiceAliases } from './kioskVoiceGrammar.js';
import { normalize, normalizeSpokenTerms } from './kioskPronunciation.js';

const contains = (phrase, term) => term && (' ' + phrase + ' ').includes(' ' + term + ' ');
const numberWords = ('cero un dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince ' +
  'dieciseis diecisiete dieciocho diecinueve veinte').split(' ');
const spanishList = new Intl.ListFormat('es', { type: 'disjunction' });

function nameForms(name) {
  const words = name.split(' ');
  const plural = (word) => /[aeiou]$/.test(word) ? word + 's' : word + 'es';
  return [...new Set([
    name,
    [plural(words[0]), ...words.slice(1)].join(' '),
    [...words.slice(0, -1), plural(words.at(-1))].join(' '),
  ])];
}

function findExtras(phrase, product) {
  const options = product.extras_web || [];
  const extras = options.filter((option) => {
    const name = normalizeSpokenTerms(option.nombre);
    const variant = normalizeSpokenTerms(option.variante || option.nombre);
    const without = variant.startsWith('sin ') ? variant : 'sin ' + variant;
    if (option.unidades === 0) {
      return contains(phrase, without) || (name.startsWith('sin ') && contains(phrase, name));
    }
    return (option.unidades == null || option.unidades === 1) && contains(phrase, variant)
      && (variant.startsWith('sin ') || !contains(phrase, without));
  });
  if (/\bsin\b/.test(phrase) && !extras.some(({ unidades, nombre }) => unidades === 0 || /^sin /i.test(nombre))) {
    return { message: 'Escuché una opción que quieres quitar. Puedes ajustarla en el carrito.' };
  }
  const groups = extras.map((option) => option.grupo).filter(Boolean);
  if (new Set(groups).size !== groups.length) {
    return { message: 'Escuché dos opciones del mismo grupo. Dime solo una o ajusta las opciones en el carrito.' };
  }
  return { extras };
}

export function kioskVoiceCommand(value) {
  const words = normalize(value).replace(/^(?:si|no|por favor) /, '').replace(/ por favor$/, '');
  if (/^(?:(?:quiero )?ver (?:mi |el )?pedido|ir a caja|terminar (?:mi |el )?pedido)$/.test(words)) return 'checkout';
  if (/^(?:listo|gracias|nada|nada mas|no gracias|no|sin extras|asi esta bien|dejar de escuchar|cancelar escucha)$/.test(words)) return 'stop';
  return null;
}

export function interpretVoiceOrder(value, products, previousProduct) {
  const words = normalizeSpokenTerms(value);
  if (!words) return { message: 'Di el nombre de un producto de la carta.' };
  if (/^no (?:quiero|me pongas|me agregues|deseo)\b/.test(words)) {
    return { message: 'De acuerdo. Dime qué te gustaría pedir.' };
  }
  if (/\b(perdon|mejor|cambia|corrige)\b/.test(words)) {
    return { message: 'Dime el producto final en una nueva frase, por ejemplo: un capuchino.' };
  }

  const matches = products.flatMap((product) => {
    const labels = [product.nombre, ...(menuVoiceAliases[product.nombre.toLocaleLowerCase('es')] || [])];
    const name = labels.flatMap((label) => nameForms(normalizeSpokenTerms(label)))
      .filter((form) => contains(words, form)).sort((a, b) => b.length - a.length)[0];
    return name ? [{ product, name }] : [];
  }).filter(({ name }, _, all) => !all.some((other) => other.name !== name && contains(other.name, name)));
  if (matches.length > 1) return { message: 'Escuché varios productos. Agrega uno por vez.' };
  if (!matches.length) {
    if (previousProduct) {
      const choices = findExtras(words, previousProduct);
      if (choices.message) return choices;
      if (choices.extras.length) return { ...choices, product: previousProduct, updating: true };
    }
    return { message: 'No reconocí esa opción. Di el nombre de la carta o de un extra que te ofrecí.' };
  }

  const [{ product, name }] = matches;
  const position = (' ' + words + ' ').indexOf(' ' + name + ' ');
  const before = words.slice(0, position).trimEnd().split(' ').at(-1);
  const after = words.slice(position + name.length).trim();
  const quantity = /^\d+$/.test(before) ? Number(before) : Math.max(1, numberWords.indexOf(before));
  if (before === 'cero' || quantity < 1 || quantity > 99) {
    return { message: 'Elige una cantidad entre 1 y 99.' };
  }
  const knownQuantity = /^\d+$/.test(before) || numberWords.includes(before) || ['una', 'uno'].includes(before);
  const singularNames = [product.nombre, ...(menuVoiceAliases[product.nombre.toLocaleLowerCase('es')] || [])];
  if (!knownQuantity && !singularNames.some((label) => normalizeSpokenTerms(label) === name)) {
    return { message: '¿Cuántos quieres? Dime la cantidad y el nombre del producto.' };
  }
  const choices = findExtras(after, product);
  if (choices.message) return choices;
  if (/\bcon\b/.test(after) && !choices.extras.length) return { message: 'No entendí el extra. ¿Me repites el producto y el extra?' };
  return { ...choices, product, quantity };
}

export function voiceExtraSuggestions(product, selected) {
  const unavailable = new Set(product.exhaustedOptions || []);
  const chosenLabels = new Set(selected
    .filter((option) => option.unidades !== 0)
    .map((option) => option.variante || option.nombre));
  const choices = new Set();
  for (const option of product.extras_web || []) {
    const label = option.variante || option.nombre;
    if (unavailable.has(option.id) || option.unidades === 0 || option.unidades > 1
      || option.predeterminado || chosenLabels.has(label) || /^sin /i.test(label)) continue;
    choices.add(label);
    if (choices.size === 3) break;
  }
  return spanishList.format([...choices]);
}
