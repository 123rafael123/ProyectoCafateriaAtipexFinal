import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustCart, cartTotal, normalizeCart } from './format.js';

test('cartTotal suma precios y cantidades', () => {
  assert.equal(cartTotal([{ precio: 12.5, cantidad: 2 }, { precio: 8, cantidad: 1 }]), 33);
});

test('normalizeCart conserva solo los datos permitidos', () => {
  assert.deepEqual(normalizeCart([{ id: 'p1', nombre: 'Latte', precio: '15', cantidad: 2, stock: 10 }]), [
    { producto_id: 'p1', nombre: 'Latte', precio_unitario: 15, cantidad: 2 },
  ]);
});

test('el carrito respeta el stock y permite quitar la última unidad', () => {
  const product = { id: 'p1', stock: 2 };
  const full = adjustCart(adjustCart([], product, 1), product, 1);
  assert.equal(adjustCart(full, product, 1)[0].cantidad, 2);
  assert.equal(adjustCart(full, product, -1)[0].cantidad, 1);
  assert.deepEqual(adjustCart(full, product, -2), []);
  assert.deepEqual(adjustCart([], { ...product, stock: 0 }, 1), []);
});
