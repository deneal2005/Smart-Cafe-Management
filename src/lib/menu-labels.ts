/** Allergen and tag vocabularies. Only shown when the restaurant has declared them. */
export const ALLERGENS = {
  gluten: "Gluten",
  dairy: "Milk / dairy",
  egg: "Egg",
  nuts: "Tree nuts",
  peanuts: "Peanuts",
  soy: "Soy",
  sesame: "Sesame",
  fish: "Fish",
  shellfish: "Shellfish",
  mustard: "Mustard",
  celery: "Celery",
  sulphites: "Sulphites",
} as const;

export const TAGS = {
  spicy: "Spicy",
  jain: "Jain",
  gluten_free: "Gluten-free",
  sugar_free: "No added sugar",
  chef_special: "Chef's special",
  new: "New",
} as const;

export const DIET = {
  veg: "Vegetarian",
  non_veg: "Non-vegetarian",
  egg: "Contains egg",
  vegan: "Vegan",
} as const;
