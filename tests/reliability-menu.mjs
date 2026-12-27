// One small menu for both reliability files. They are two because one process holds one database.
const place = (id, name, cuisine, rating) => ({ id, name, city: 'Pune', cuisine, rating, lat: 18.53, lng: 73.85, description: 'x', is_open: true, open_hours: 'Always', price_band: 2 });
const food = (id, restaurant_id, name, price, extra = {}) => ({ id, restaurant_id, name, price, spice_level: 2, allergens: [], veg_type: 'veg', jain_friendly: false, rating: 4.2, prep_minutes: 15, ...extra });
export const menu = { restaurants: [place('R801', 'Lake Kitchen', 'North Indian', 4.6), place('R802', 'Hill Kitchen', 'South Indian', 4.2), place('R803', 'River Kitchen', 'Chinese', 3.9), place('R804', 'Sweet Kitchen', 'Desserts', 4.8)],
  dishes: [food('D8001', 'R801', 'Kadai Paneer', 240, { allergens: ['dairy'], spice_level: 4 }), food('D8002', 'R801', 'Dal Makhani', 180, { allergens: ['dairy'], spice_level: 1 }), food('D8003', 'R802', 'Masala Dosa', 120, { rating: 4.4 }), food('D8004', 'R802', 'Idli Sambar', 80, { spice_level: 1 }),
    food('D8005', 'R803', 'Schezwan Fried Rice', 200, { spice_level: 4, allergens: ['soy'] }), food('D8006', 'R803', 'Chilli Paneer', 210, { spice_level: 5, allergens: ['dairy', 'soy'] }), food('D8007', 'R803', 'Veg Hakka Noodles', 190, { spice_level: 3, allergens: ['soy'] }),
    food('D8008', 'R804', 'Gulab Jamun', 90, { spice_level: 0, allergens: ['dairy'], rating: 4.9 }), food('D8009', 'R802', 'Medu Vada', 90, { spice_level: 1 })] };

/** The cart and the orders as the database holds them, not as a reply tells them. */
export const kept = async user => ({ cart: (await user.cart()).items.map(i => [i.dish_id, i.quantity]), orders: (await user.read('orders')).orders.length });

