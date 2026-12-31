import test from 'node:test'
import assert from 'node:assert/strict'
import { foodMenuConfidence, isRealFoodDish, isValidFoodMenu } from './menuQuality.js'
import { isPresentableDish } from './menuPresentation.js'

test('real dishes pass and option headings, sauces, and navigation lines do not', () => {
  assert.equal(isRealFoodDish({ name: 'Baked Ziti', category: 'Pasta' }), true)
  assert.equal(isRealFoodDish({ name: 'Smash Burger', category: 'Burgers' }), true)
  assert.equal(isRealFoodDish({ name: "Maker's Mark Cask Strength", category: 'Bourbon' }), false)
  assert.equal(isPresentableDish({ name: 'BURGER CHOICES' }), false)
  assert.equal(isPresentableDish({ name: 'CHEESES' }), false)
  assert.equal(isPresentableDish({ name: 'PREMIUM TOPPINGS' }), false)
  assert.equal(isPresentableDish({ name: 'SAUCE OPTIONS' }), false)
  assert.equal(isPresentableDish({ name: 'ADD-ONS' }), false)
  assert.equal(isPresentableDish({ name: 'SIDES' }), false)
  assert.equal(isPresentableDish({ name: 'DRESSINGS' }), false)
  assert.equal(isPresentableDish({ name: 'Alfredo Sauce' }), false)
  assert.equal(isPresentableDish({ name: 'Ranch' }), false)
  assert.equal(isPresentableDish({ name: 'Marinara' }), false)
  assert.equal(isPresentableDish({ name: 'Order Online' }), false)
  assert.equal(isPresentableDish({ name: 'Privacy Policy' }), false)
  assert.equal(isRealFoodDish({ name: 'Cabernet', category: 'Wine' }), false)
  assert.equal(isRealFoodDish({ name: 'Fettuccine Alfredo', category: 'Pasta' }), true)
})

test('a drink-only scrape or a short food list is not a valid saved menu', () => {
  const drinks = [
    { name: 'Cabernet', category: 'Wine' },
    { name: 'House Lager', category: 'Beer' },
    { name: 'Old Fashioned', category: 'Cocktails' },
    { name: 'Espresso', category: 'Coffee' },
    { name: 'Iced Tea', category: 'Tea' }
  ]
  assert.equal(foodMenuConfidence(drinks).drinkOnly, true)
  assert.equal(isValidFoodMenu(drinks), false)
  assert.equal(isValidFoodMenu([
    { name: 'Baked Ziti' },
    { name: 'Caesar Salad' },
    { name: 'Tomato Soup' },
    { name: 'Garlic Bread' }
  ]), false)
  assert.equal(isValidFoodMenu([
    { name: 'Baked Ziti' },
    { name: 'Caesar Salad' },
    { name: 'Tomato Soup' },
    { name: 'Roast Chicken' },
    { name: 'Apple Cake' },
    { name: 'Alfredo Sauce' },
    { name: 'Ranch' }
  ]), true)
})
