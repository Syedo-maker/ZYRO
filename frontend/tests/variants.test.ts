import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import * as v from '../src/lib/variants.ts'
import type { OwnerProduct } from '../src/types/api.ts'

const shirt = {
  actualPrice: 1000,
  options: [{ name: 'Size', values: ['S', 'M'] }, { name: 'Colour', values: ['Rad', 'Blue'] }],
  variants: [
    { id: 'a', title: 'S, Rad', values: ['S', 'Rad'], actualPrice: 1000, salePrice: 1000, sku: 'S-R', image: null, stock: 4, costPrice: 400, stockElsewhere: 0 },
    { id: 'b', title: 'M, Rad', values: ['M', 'Rad'], actualPrice: 1200, salePrice: 1200, sku: null, image: null, stock: 0, costPrice: null, stockElsewhere: 0 },
    { id: 'c', title: 'M, Blue', values: ['M', 'Blue'], actualPrice: 1200, salePrice: 1200, sku: null, image: null, stock: 7, costPrice: null, stockElsewhere: 0 },
  ],
} as unknown as OwnerProduct
const mug = { actualPrice: 500, sku: 'MUG', costPrice: 200, stock: 9, options: [], variants: [] } as unknown as OwnerProduct
const titles = (m: v.Matrix) => v.variantsOf(m).map((x) => x.title)

describe('the options of a product in its form', () => {
  it('opens as saved, without the combination that is not sold', () => {
    const m = v.matrixOf(shirt)
    assert.deepEqual(titles(m), ['S, Rad', 'M, Rad', 'M, Blue'])
    assert.equal(m.removed.length, 1)
    assert.equal(v.matrixProblem(m), null)
  })

  it('saves nothing about stock that was not changed', () => {
    const m = v.matrixOf(shirt)
    assert.ok(v.matrixInput(m).variants!.every((x) => !('stock' in x)))
    const changed = v.matrixInput(v.setRow(m, v.variantsOf(m)[2].key, { stock: '6' })).variants!
    assert.deepEqual(changed.map((x) => x.stock), [undefined, undefined, 6])
    assert.equal('stock' in v.matrixInput(v.matrixOf(mug)), false)
  })

  it('keeps a variant when its value is spelt again', () => {
    const m = v.matrixOf(shirt)
    const colour = m.options[1]
    const input = v.matrixInput(v.setValue(m, colour.id, colour.values[0].id, 'Red'))
    assert.deepEqual(input.variants!.map((x) => [x.id, x.values.join('/')]), [['a', 'S/Red'], ['b', 'M/Red'], ['c', 'M/Blue']])
    assert.deepEqual(input.options![1].values, ['Red', 'Blue'])
  })

  it('gives the first value of a first option what the product had, and sends its stock again', () => {
    let m = v.addOption(v.matrixOf(mug), 'Colour')
    m = v.addValues(m, m.options[0].id, 'White, Black, white')
    const input = v.matrixInput(m)
    assert.deepEqual(input.variants!.map((x) => [x.values[0], x.actualPrice, x.sku, x.stock, x.costPrice]), [['White', 500, 'MUG', 9, 200], ['Black', 500, null, 0, 200]])
    assert.equal(input.actualPrice, 500)
    const back = v.matrixInput(v.removeOption(m, m.options[0].id))
    assert.deepEqual([back.actualPrice, back.sku, back.stock, back.variants], [500, 'MUG', 9, []])
  })

  it('keeps the variants when an option is added or taken away', () => {
    let m = v.matrixOf(shirt)
    m = v.addOption(m, 'Fabric')
    m = v.addValues(m, m.options[2].id, 'Cotton, Linen')
    assert.deepEqual(v.matrixInput(m).variants!.filter((x) => x.id).map((x) => [x.id, x.values[2]]), [['a', 'Cotton'], ['b', 'Cotton'], ['c', 'Cotton']])
    // Without the colour, M/Rad and M/Blue are the same thing: the first one stays.
    const less = v.removeOption(v.matrixOf(shirt), v.matrixOf(shirt).options[1].id)
    assert.ok(less)
    const own = v.matrixOf(shirt)
    assert.deepEqual(v.matrixInput(v.removeOption(own, own.options[1].id)).variants!.map((x) => x.id), ['a', 'b'])
  })

  it('leaves out a value that nothing uses, and can bring a combination back', () => {
    let m = v.matrixOf(shirt)
    m = v.removeRow(m, v.variantsOf(m)[2].key)
    assert.deepEqual(v.matrixInput(m).options![1].values, ['Rad'])
    assert.equal(titles(v.restoreRows(m)).length, 4)
  })

  it('sets one price for all, and says what is wrong in words', () => {
    let m = v.setAll(v.matrixOf(shirt), 'price', '900')
    assert.equal(v.lowestPrice(m), 900)
    m = v.setRow(m, v.variantsOf(m)[0].key, { price: '' })
    assert.equal(v.matrixProblem(m), 'Give S, Rad a price')
    const bare = v.addOption(v.matrixOf(mug), 'Size')
    assert.equal(v.matrixProblem(bare), 'Add at least one value to Size')
    assert.equal(v.matrixProblem(v.renameOption(bare, bare.options[0].id, ' ')), 'Give every option a name, such as Size')
  })
})

describe('choosing an option', () => {
  it('finds the one chosen and says what cannot be had', () => {
    assert.equal(v.chosenVariant(shirt.variants, ['M', 'Blue'])?.id, 'c')
    assert.equal(v.chosenVariant(shirt.variants, ['M', undefined]), null)
    assert.equal(v.valueState(shirt.variants, ['S', undefined], 1, 'Blue'), 'gone')
    assert.equal(v.valueState(shirt.variants, ['M', undefined], 1, 'Rad'), 'out')
    assert.equal(v.valueState(shirt.variants, ['M', undefined], 1, 'Blue'), 'ok')
  })
})
