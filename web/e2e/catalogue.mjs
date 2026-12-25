// A small catalogue with invented kitchens, because the official dataset is not in the repository.
const kitchen = (id, name, cuisine, rating, lat) => ({ id, name, city: 'Pune', cuisine, rating, lat, lng: 73.8567, description: 'Test kitchen', is_open: true, open_hours: 'Always', price_band: 2 });
const restaurants = [kitchen('R901', 'Udupi Corner', 'South Indian', 4.4, 18.53), kitchen('R902', 'Chaat House', 'Street Food', 4.1, 18.55), kitchen('R903', 'Tandoor Lane', 'North Indian', 4.6, 18.57), kitchen('R904', 'Dosa Point', 'South Indian', 3.9, 18.56)];
let n = 9000;
const dish = (restaurant_id, name, price, spice_level, allergens = [], veg_type = 'veg', rating = 4.2, prep_minutes = 12) => ({ id: 'D' + ++n, restaurant_id, name, price, spice_level, allergens, veg_type, jain_friendly: false, rating, prep_minutes });
export const catalogue = { restaurants, dishes: [
  dish('R901', 'Masala Dosa', 120, 2, ['dairy']), dish('R901', 'Masala Dosa (Large)', 170, 2, ['dairy'], 'veg', 4.5), dish('R901', 'Mysore Masala Dosa', 150, 4, ['dairy']), dish('R901', 'Idli Sambar', 90, 1), dish('R901', 'Lemon Rice', 110, 3, ['peanut']),
  dish('R902', 'Bhel Puri', 80, 3, ['peanut']), dish('R902', 'Pav Bhaji', 140, 3, ['gluten', 'dairy']), dish('R902', 'Vada Pav', 60, 3, ['gluten']), dish('R902', 'Gulab Jamun', 90, 0, ['dairy', 'gluten']),
  dish('R903', 'Butter Chicken', 340, 2, ['dairy'], 'nonveg', 4.7, 20), dish('R903', 'Dal Makhani', 240, 2, ['dairy'], 'veg', 4.3, 18), dish('R903', 'Kadai Paneer', 280, 3, ['dairy'], 'veg', 4.4, 16),
  dish('R904', 'Masala Dosa', 95, 3, ['dairy'], 'veg', 3.8, 9), dish('R904', 'Medu Vada', 70, 1, [], 'veg', 4, 8)] };
