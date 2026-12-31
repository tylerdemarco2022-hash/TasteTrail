import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanMenuText, formatPublishedPrice, groupPublishedSections, isNonMenuSection, menuTitle, priceLevelFromPrices } from './menuPresentation.js'

test('published prices stay as printed and missing prices stay empty', () => {
  assert.equal(formatPublishedPrice(16), '$16')
  assert.equal(formatPublishedPrice('$22.00'), '$22')
  assert.equal(formatPublishedPrice(6), '$6')
  assert.equal(formatPublishedPrice(14.5), '$14.50')
  assert.equal(formatPublishedPrice('14.5'), '$14.50')
  assert.equal(formatPublishedPrice('Market Price'), 'Market Price')
  assert.equal(formatPublishedPrice(null), null)
  assert.equal(formatPublishedPrice(0), null)
  assert.equal(formatPublishedPrice(''), null)
  assert.equal(priceLevelFromPrices([18, 22, 28, 40]), 3)
  assert.equal(priceLevelFromPrices([10]), null)
})

test('menu text drops leaders and all-caps names become title case', () => {
  assert.equal(cleanMenuText('  Caesar   Salad ...... '), 'Caesar Salad')
  assert.equal(cleanMenuText('Soup\nof   the day'), 'Soup of the day')
  assert.equal(menuTitle('CAST IRON CORN BREAD'), 'Cast Iron Corn Bread')
  assert.equal(menuTitle('Caesar Salad'), 'Caesar Salad')
  assert.equal(menuTitle('BBQ BLT'), 'BBQ BLT')
  assert.equal(menuTitle('NY STRIP'), 'NY Strip')
  assert.equal(menuTitle('PB&J'), 'PB&J')
  assert.equal(menuTitle('TUNA TARTARE* GF'), 'Tuna Tartare* GF')
  assert.equal(menuTitle('WAGYU BURGER'), 'WAGYU Burger')
  assert.equal(menuTitle('SOUP & SALADS'), 'Soup & Salads')
  assert.equal(menuTitle('&lsquo;NDUJA E SALSICCIA'), '‘Nduja E Salsiccia')
  assert.equal(menuTitle('* Sleeping Beauty'), 'Sleeping Beauty')
  assert.equal(menuTitle('* SLEEPING BEAUTY'), 'Sleeping Beauty')
  assert.equal(cleanMenuText('Mac &amp; cheese &quot;special&quot; &#39;pie&#39;'), 'Mac & cheese "special" \'pie\'')
  assert.equal(cleanMenuText('Caff&egrave;&nbsp;latte'), 'Caffè latte')
  assert.equal(cleanMenuText('<span>Baked&nbsp;Ziti</span>'), 'Baked Ziti')
  assert.equal(menuTitle('SAUTÉED VEGETABLES'), 'Sautéed Vegetables')
  assert.equal(formatPublishedPrice(null), null)
  assert.equal(formatPublishedPrice(''), null)
})

test('menu sections keep the restaurant order and separate lunch from dinner', () => {
  const sections = groupPublishedSections([
    { name: 'Tuna', category: 'Starters', sourceUrl: 'https://example.com/menu/dinner/' },
    { name: 'Steak', category: 'Entrees', sourceUrl: 'https://example.com/menu/dinner/' },
    { name: 'Soup', category: 'Starters', sourceUrl: 'https://example.com/menu/lunch/' },
    { name: 'Cake', category: null, sourceUrl: 'https://example.com/dessert.pdf' }
  ])
  assert.deepEqual(sections.map((section) => section.name), ['Dinner · Starters', 'Dinner · Entrees', 'Lunch · Starters', 'Desserts'])
  assert.deepEqual(sections[0].items.map((item) => item.name), ['Tuna'])
  assert.equal(sections[1].items[0].name, 'Steak')
})

test('an Info section shows as Menu and real section names stay', () => {
  assert.equal(isNonMenuSection('Info'), true)
  assert.equal(isNonMenuSection('Hours of Operation'), true)
  assert.equal(isNonMenuSection('Order Online'), true)
  assert.equal(isNonMenuSection('Tacos'), false)
  assert.equal(isNonMenuSection('Entrees'), false)
  const sections = groupPublishedSections([
    { name: 'Ceviche Mexicano', category: 'INFO', price: 18.99 },
    { name: 'Burrito Fajita', category: 'INFO', price: 11.99 },
    { name: 'Street Tacos', category: 'Tacos', price: 12 },
    { name: 'Roast Chicken', category: 'Entrees', price: 22 }
  ])
  assert.deepEqual(sections.map((section) => section.name), ['Menu', 'Tacos', 'Entrees'])
  assert.deepEqual(sections.find((section) => section.name === 'Menu').items.map((item) => item.name), ['Ceviche Mexicano', 'Burrito Fajita'])
  assert.equal(sections.some((section) => /info/i.test(section.name)), false)
  assert.equal(sections.find((section) => section.name === 'Tacos').items[0].name, 'Street Tacos')
  assert.equal(sections.find((section) => section.name === 'Entrees').items[0].name, 'Roast Chicken')
})
