import { isDrinkItem } from './cravingMatch.js'
import { isPresentableDish } from './menuPresentation.js'

export const MIN_FOOD_DISHES = 5

export function isRealFoodDish(item) {
  if (!isPresentableDish(item) || isDrinkItem(item)) return false
  const category = String(item?.category || '')
  if (/\b(beer|wine|cocktail|coffee|tea|lager|ale)\b/i.test(`${category} ${item?.name || ''}`)) return false
  return true
}

export function realFoodDishes(items) {
  return (Array.isArray(items) ? items : []).filter((item) => isRealFoodDish(item))
}

export function foodMenuConfidence(items) {
  const list = Array.isArray(items) ? items : []
  const food = realFoodDishes(list)
  const drinks = list.filter((item) => isDrinkItem(item)).length
  return {
    foodCount: food.length,
    drinkCount: drinks,
    drinkOnly: food.length === 0 && drinks > 0,
    valid: food.length >= MIN_FOOD_DISHES
  }
}

export function isValidFoodMenu(items) {
  return foodMenuConfidence(items).valid
}
