import { completeRecognition, kioskSpeechGrammar } from './kioskVoiceGrammar.js';
import { speakableKioskText } from './kioskPronunciation.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { interpretVoiceOrder, kioskVoiceCommand, voiceExtraSuggestions } from './kioskVoiceOrder.js';

const oat = { id: 'avena', variante: 'Avena', grupo: 'Leche', unidades: 1 };
const capuchino = { nombre: 'Capuchino', extras_web: [oat] };
const brownie = { nombre: 'Brownie' };
const menu = [capuchino, brownie];

test('reconoce plurales, cantidades y extras sin confundirlos con el producto', () => {
  assert.deepEqual(interpretVoiceOrder('Quiero dos capuchinos con avena', menu), {
    product: capuchino, extras: [oat], quantity: 2,
  });
  assert.equal(interpretVoiceOrder('3 brownies', menu).quantity, 3);
});

test('pide aclarar varios productos o una corrección', () => {
  assert.match(interpretVoiceOrder('Un capuchino y un brownie', menu).message, /varios/);
  assert.match(interpretVoiceOrder('Un capuchino, perdón', menu).message, /producto final/);
});

test('rechaza cero unidades y cantidades fuera del rango del carrito', () => {
  for (const phrase of ['Cero capuchinos', '0 capuchinos', '100 capuchinos']) {
    assert.match(interpretVoiceOrder(phrase, menu).message, /cantidad/);
  }
});


test('un extra negado no se preselecciona como si se hubiera pedido', () => {
  assert.match(interpretVoiceOrder('Dos capuchinos sin avena', menu).message, /quitar/);
});

test('entiende extras combinables como seguimiento del último producto', () => {
  const pesto = { id: 'pesto', variante: 'Pesto', grupo: 'Aderezo pesto', unidades: 1 };
  const mayo = { id: 'mayo', variante: 'Mayonesa', grupo: 'Aderezo mayonesa', unidades: 1 };
  const noPesto = { ...pesto, id: 'sin-pesto', unidades: 0, nombre: 'Sin pesto' };
  const sandwich = { nombre: 'Tostado de jamón y queso', extras_web: [noPesto, pesto, mayo] };
  assert.deepEqual(interpretVoiceOrder('Con pesto y mayonesa', [sandwich], sandwich), {
    extras: [pesto, mayo], product: sandwich, updating: true,
  });
  assert.deepEqual(interpretVoiceOrder('Sin pesto', [sandwich], sandwich).extras, [noPesto]);
});

test('las sugerencias de voz omiten variantes agotadas, seleccionadas y de cero porciones', () => {
  const caramel = { id: 'caramel', variante: 'Caramelo', unidades: 1 };
  const chocolate = { id: 'chocolate', variante: 'Chocolate', unidades: 1 };
  const dessert = {
    ...brownie,
    exhaustedOptions: ['caramel'],
    extras_web: [caramel, chocolate, { id: 'none', variante: 'Sin salsa', unidades: 0 }, oat],
  };
  assert.equal(voiceExtraSuggestions(dessert, [chocolate]), 'Avena');
});

test('los comandos de navegación no se confunden con productos ni con extras', () => {
  assert.equal(kioskVoiceCommand('Ver mi pedido, por favor'), 'checkout');
  assert.equal(kioskVoiceCommand('No, nada más'), 'stop');
  assert.equal(kioskVoiceCommand('Listo'), 'stop');
  assert.equal(kioskVoiceCommand('Brownie sin helado'), null);
  assert.equal(kioskVoiceCommand('Con caramelo'), null);
});

test('reconoce pronunciaciones en español sin cambiar el producto ni la cantidad', () => {
  const oatLatte = { nombre: 'Latte de vainilla', extras_web: [oat] };
  const cold = { nombre: 'Cold brew' };
  const caramel = { nombre: 'Caramel macchiato' };
  const catalog = [oatLatte, cold, caramel, brownie];
  assert.equal(interpretVoiceOrder('Un col brú', catalog).product, cold);
  assert.equal(interpretVoiceOrder('Caramelo maquiato', catalog).product, caramel);
  assert.deepEqual(interpretVoiceOrder('Dos látes de vainilla con avena', catalog), {
    quantity: 2, product: oatLatte, extras: [oat],
  });
  assert.equal(interpretVoiceOrder('Dos bráunis', catalog).quantity, 2);
});

test('ajusta solo palabras completas del texto que se envía a la voz', () => {
  assert.equal(speakableKioskText('¿Cold brew, brownies o croissants?'),
    '¿cóld brú, bráunis o cruasanes?');
  assert.equal(speakableKioskText('Capuchino y Tres leches'), 'Capuchino y Tres leches');
});

test('el vocabulario sale de la carta y descarta resultados desconocidos', () => {
  const vocabulary = JSON.parse(kioskSpeechGrammar(menu, capuchino));
  for (const phrase of ['brownie', 'dos capuchinos', 'con avena', 'ver mi pedido', '[unk]']) {
    assert.ok(vocabulary.includes(phrase), phrase);
  }
  assert.equal(completeRecognition('un brownie [unk]'), '');
});

test('un pedido negado o con un extra desconocido queda pendiente de aclaración', () => {
  assert.match(interpretVoiceOrder('No quiero un brownie', menu).message, /gustaría pedir/);
  assert.match(interpretVoiceOrder('Un capuchino con cualquier cosa', menu).message, /extra/);
});

test('si la voz pierde el número de un producto plural pide aclararlo', () => {
  assert.match(interpretVoiceOrder('Dame capuchinos con avena', menu).message, /Cuántos/);
});
