// A shop on its own domain (src/lib/shopDomain.ts): the short addresses its customers see, and the app's own ones.
//
// Run: npm test
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { innerPath, isZyroHost, outerPath } from '../src/lib/shopDomain.ts'

const shop = { id: 'cmshop123', slug: 'my-shop', site: 'https://www.zyro.example' }

describe('addresses on a shop\'s own domain', () => {
  it('are the shop\'s pages without the part that names it', () => {
    for (const [seen, inside] of [['/', '/store/my-shop'], ['/products', '/store/my-shop/products'], ['/account/orders/9', '/store/my-shop/account/orders/9']]) {
      assert.equal(innerPath(seen, shop), inside)
      assert.equal(outerPath(inside, shop), seen)
    }
  })

  it('keep a tracking page and an old link to the shop as they are', () => {
    assert.equal(innerPath('/track/abc', shop), '/track/abc')
    assert.equal(outerPath('/track/abc', shop), '/track/abc')
    assert.equal(innerPath('/store/my-shop/cart', shop), '/store/my-shop/cart')
    assert.equal(outerPath('/store/cmshop123/cart', shop), '/cart')
    assert.equal(innerPath('/tracksuits', shop), '/store/my-shop/tracksuits')
  })

  it('lead to ZYRO for everything that is not this shop', () => {
    assert.equal(outerPath('/', shop), 'https://www.zyro.example/')
    assert.equal(outerPath('/admin/orders', shop), 'https://www.zyro.example/admin/orders')
    assert.equal(outerPath('/store/my-shop-2/products', shop), 'https://www.zyro.example/store/my-shop-2/products')
  })
})

describe('whose name it is', () => {
  it('is known without asking for ZYRO\'s own', () => {
    for (const host of ['localhost', '127.0.0.1', 'zyro.vercel.app']) assert.ok(isZyroHost(host, undefined))
    assert.ok(isZyroHost('www.zyro.example', 'https://www.zyro.example'))
    for (const host of ['yourshop.com', 'vercel.app.evil.com', 'localhost.evil.com']) assert.ok(!isZyroHost(host, 'https://www.zyro.example'))
  })
})
