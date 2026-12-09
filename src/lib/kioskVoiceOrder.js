import { menuVoiceAliases, shotVoiceOptions } from './kioskVoiceGrammar.js';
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
  const matchingShots = shotVoiceOptions(product).flatMap(({ option, labels }) =>
    labels.map(normalizeSpokenTerms).filter((label) => contains(phrase, label) && !contains(phrase, 'sin ' + label))
      .map((label) => ({ option, label })));
  const shots = matchingShots.filter(({ label }) =>
    !matchingShots.some((other) => other.label !== label && contains(other.label, label)));
  const extras = [...new Set(shots.map(({ option }) => option))];
  const remaining = shots.reduce((text, { label }) =>
    (' ' + text + ' ').replace(' ' + label + ' ', ' ').trim(), phrase);
  extras.push(...options.filter((option) => {
    const name = normalizeSpokenTerms(option.nombre);
    const variant = normalizeSpokenTerms(option.variante || option.nombre);
    const without = variant.startsWith('sin ') ? variant : 'sin ' + variant;
    if (option.unidades === 0) {
      return contains(phrase, without) || (name.startsWith('sin ') && contains(phrase, name));
    }
    return option.grupo !== 'Shots extra' && (option.unidades == null || option.unidades === 1)
      && contains(remaining, variant) && (variant.startsWith('sin ') || !contains(remaining, without));
  }));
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
  const spoken = normalize(value).replace(/^por favor /, '').replace(/ por favor$/, '');
  const words = spoken.replace(/^(?:si|no) /, '');
  if (/^(?:quiero )?pag(?:ar|o) en efectivo$/.test(words)) return 'payment-cash';
  if (/^(?:quiero )?pag(?:ar|o) con (?:qr|q r|cu erre|codigo(?: qr| cu erre)?)$/.test(words)) return 'payment-qr';
  if (/^(?:necesito ayuda|llama al personal|avisar al personal)$/.test(words)) return 'staff-help';
  if (/^(?:ayuda|que puedo decir|como pido)$/.test(words)) return 'help';
  if (/^(?:repite|repetir|repite eso)$/.test(words)) return 'repeat';
  if (/^(?:mesas libres|que mesas hay libres|dime las mesas libres)$/.test(words)) return 'tables';
  if (/^(?:para llevar|quiero para llevar)$/.test(words)) return 'takeaway';
  if (/^(?:comer aqui|para comer aqui|quiero comer aqui)$/.test(words)) return 'dine-in';
  if (words === 'enviar pedido') return 'send';
  if (spoken === 'si enviar') return 'send-yes';
  if (/^(?:no enviar|cancelar envio)$/.test(spoken)) return 'send-no';
  if (/^(?:leeme|leer) (?:mi |el )?pedido$/.test(words)) return 'read';
  if (/^(?:quita|quitar) el ultimo(?: producto)?$/.test(words)) return 'remove';
  if (/^(?:(?:quiero )?ver (?:mi |el )?pedido|ir a caja|terminar (?:mi |el )?pedido|aceptar|(?:aceptar|acepto|confirmar) (?:(?:mi|el) )?pedido)$/.test(words)) return 'checkout';
  if (/^(?:dime (?:todos )?los productos|que (?:productos )?tienen|(?:dime|leer|mostrar) la carta)$/.test(words)) return 'menu';
  if (/^(?:listo|gracias|nada|nada mas|no gracias|no|sin extras|asi esta bien|dejar de escuchar|cancelar escucha)$/.test(words)) return 'stop';
  return null;
}

export function kioskVoiceTable(value) {
  const match = normalize(value).match(/^mesa (\w+)$/);
  if (!match) return null;
  const number = /^(una|uno|un)$/.test(match[1]) ? 1 : /^\d+$/.test(match[1]) ? Number(match[1]) : numberWords.indexOf(match[1]);
  return number >= 1 && number <= 999 ? number : null;
}

export function interpretVoiceOrder(value, products, previousProduct) {
  const transcript = normalizeSpokenTerms(value);
  const change = transcript.match(/^(?:(?:cambialo|cambia(?: lo| el(?: ultimo)?)?) por|mejor(?: quiero)?) (.+)$/);
  if (change && !previousProduct) return { message: 'Todavía no hay un producto de voz para cambiar. Dime qué quieres pedir.' };
  const words = change ? change[1] : transcript;
  if (!words) return { message: 'Di el nombre de un producto de la carta.' };
  if (/^no (?:quiero|me pongas|me agregues|deseo)\b/.test(words)) {
    return { message: 'De acuerdo. Dime qué te gustaría pedir.' };
  }
  if (/\b(perdon|mejor|cambia|corrige)\b/.test(words)) {
    return { message: 'Dime el producto final en una nueva frase, por ejemplo: un capuchino.' };
  }

  if (!change && previousProduct && /^(?:si )?(?:con|sin|ponle|agregale)\b/.test(words)) {
    const choices = findExtras(words, previousProduct);
    if (choices.message) return choices;
    if (choices.extras.length) return { ...choices, product: previousProduct, updating: true };
    return { message: 'No reconocí ese extra. Prueba con una de las opciones que te ofrecí.' };
  }

  const matches = products.flatMap((product) => {
    const labels = [product.nombre, ...(menuVoiceAliases[product.nombre.toLocaleLowerCase('es')] || [])];
    const name = labels.flatMap((label) => nameForms(normalizeSpokenTerms(label)))
      .filter((form) => contains(words, form)).sort((a, b) => b.length - a.length)[0];
    return name ? [{ product, name }] : [];
  }).filter(({ name }, _, all) => !all.some((other) => other.name !== name && contains(other.name, name)));
  if (matches.length > 1) return { message: 'Escuché varios productos. Agrega uno por vez.' };
  if (!matches.length) {
    if (!change && previousProduct) {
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
  return { ...choices, product, quantity, ...(change ? { replacing: true } : {}) };
}

export function voiceExtraSuggestions(product, selected, { withPrices = false } = {}) {
  const unavailable = new Set(product.exhaustedOptions || []);
  const chosenLabels = new Set(selected
    .filter((option) => option.unidades !== 0)
    .map((option) => option.variante || option.nombre));
  const choices = new Set();
  for (const option of product.extras_web || []) {
    const label = option.variante || option.nombre;
    if (unavailable.has(option.id) || option.unidades === 0 || option.unidades > 1
      || option.predeterminado || chosenLabels.has(label) || /^sin /i.test(label)) continue;
    choices.add(withPrices ? label + (Number(option.precio) > 0 ? ', más ' + Number(option.precio).toFixed(2) + ' bolivianos' : ', sin costo extra') : label);
    if (choices.size === 3) break;
  }
  return spanishList.format([...choices]);
}
