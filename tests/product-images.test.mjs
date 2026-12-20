import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { demoProducts, productImageFor } from '../src/data.js';

const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));

test('every demo product resolves to an available local photo', async () => {
  for (const product of demoProducts) {
    const image = productImageFor(product);
    assert.match(image, /^\/product-images\/[\w-]+\.jpg$/);
    await access(path.join(publicDirectory, image.slice(1)));
  }
});

test('legacy products resolve specific photos and custom HTTPS images are preserved', () => {
  assert.equal(productImageFor({ name: 'Free-Range Chicken', category: 'meat' }), '/product-images/whole-chicken.jpg');
  assert.equal(productImageFor({ category: 'fish', image_url: 'https://cdn.example.test/fish.jpg' }), 'https://cdn.example.test/fish.jpg');
  assert.equal(productImageFor({ category: 'fish', image_url: 'http://cdn.example.test/fish.jpg' }), '/product-images/whole-fish.jpg');
  assert.equal(productImageFor({ category: 'meat', image_url: 'javascript:alert(1)' }), '/product-images/beef.jpg');
});
