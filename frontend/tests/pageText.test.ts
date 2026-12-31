import assert from 'node:assert/strict'
import { test } from 'node:test'
import { textBlocks, withLinks } from '../src/lib/pageText.ts'
import { productData } from '../src/lib/productData.ts'

test('a page becomes headings, lists and paragraphs, and keeps the line breaks inside one', () => {
  assert.deepEqual(textBlocks('Hello\nthere\n\n# Sizes\n- S\n- M\n\n- L\nThen #1 and - more'), [
    { kind: 'text', text: 'Hello\nthere' },
    { kind: 'heading', text: 'Sizes' },
    { kind: 'list', items: ['S', 'M'] },
    { kind: 'list', items: ['L'] },
    { kind: 'text', text: 'Then #1 and - more' },
  ])
  assert.deepEqual(textBlocks(' \n\n'), [])
})

test('web addresses become links, without the full stop after them; nothing else does', () => {
  assert.deepEqual(withLinks('See https://example.com/a?b=1. Or javascript:alert(1)'), [
    { text: 'See ' },
    { text: 'https://example.com/a?b=1', href: 'https://example.com/a?b=1' },
    { text: '. Or javascript:alert(1)' },
  ])
})

test('search engines get each option with its own price and stock, and stars only when there are reviews', () => {
  const shirt = {
    id: 'p1', title: 'Shirt', description: '', images: ['/a.jpg'], category: 'Clothes', salePrice: 900, stock: 2, sku: null, reviewCount: 0, averageRating: null,
    variants: [{ id: 'v1', salePrice: 900, stock: 0, sku: 'S1' }, { id: 'v2', salePrice: 950.5, stock: 2, sku: null }],
  } as never
  const [product, crumbs] = productData(shirt, { name: 'Shop', currency: 'PKR', slug: 'shop' }, 'https://x.pk')['@graph'] as Record<string, never>[]
  const offers = product.offers as { price: string; availability: string; url: string }[]
  assert.deepEqual(offers.map((o) => [o.price, o.availability.split('/').pop(), o.url]), [
    ['900.00', 'OutOfStock', 'https://x.pk/store/shop/products/p1?variant=v1'],
    ['950.50', 'InStock', 'https://x.pk/store/shop/products/p1?variant=v2'],
  ])
  assert.equal('aggregateRating' in product, false)
  assert.deepEqual(product.image, ['https://x.pk/a.jpg'])
  assert.equal((crumbs.itemListElement as unknown[]).length, 3)
})
