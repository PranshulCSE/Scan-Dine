// Sample data used by "npm run seed:demo".
// Edit freely - it is only a starting point so the app does not look empty.

export const demoCategories = [
  { name: "Starters", displayOrder: 1 },
  { name: "Main Course", displayOrder: 2 },
  { name: "Breads", displayOrder: 3 },
  { name: "Desserts", displayOrder: 4 },
  { name: "Beverages", displayOrder: 5 },
];

// "category" is the category NAME; the seed script converts it to an id.
export const demoItems = [
  // Starters
  { category: "Starters", name: "Paneer Tikka", description: "Char-grilled cottage cheese with spices", price: 220, isVeg: true, isBestseller: true, prepTime: 20 },
  { category: "Starters", name: "Veg Spring Rolls", description: "Crispy rolls stuffed with vegetables", price: 150, isVeg: true, prepTime: 15 },
  { category: "Starters", name: "Chicken Tikka", description: "Tandoor-cooked marinated chicken", price: 260, isVeg: false, isBestseller: true, prepTime: 25 },
  { category: "Starters", name: "Fish Fingers", description: "Golden fried fish strips with tartar dip", price: 280, isVeg: false, prepTime: 20 },

  // Main Course
  { category: "Main Course", name: "Dal Makhani", description: "Slow-cooked black lentils in butter gravy", price: 210, isVeg: true, isBestseller: true, prepTime: 20 },
  { category: "Main Course", name: "Paneer Butter Masala", description: "Soft paneer in rich tomato gravy", price: 250, isVeg: true, prepTime: 20 },
  { category: "Main Course", name: "Veg Biryani", description: "Fragrant rice cooked with vegetables", price: 200, isVeg: true, prepTime: 25 },
  { category: "Main Course", name: "Butter Chicken", description: "Creamy tomato gravy with tender chicken", price: 320, isVeg: false, isBestseller: true, prepTime: 25 },
  { category: "Main Course", name: "Chicken Biryani", description: "Dum biryani with raita", price: 300, isVeg: false, prepTime: 30 },
  // Sold out on purpose, to show the greyed-out state in the UI
  { category: "Main Course", name: "Mutton Rogan Josh", description: "Kashmiri style slow-cooked mutton", price: 380, isVeg: false, isAvailable: false, prepTime: 35 },

  // Breads
  { category: "Breads", name: "Butter Naan", description: "Soft tandoori bread with butter", price: 50, isVeg: true, prepTime: 10 },
  { category: "Breads", name: "Garlic Naan", description: "Naan topped with garlic and coriander", price: 60, isVeg: true, prepTime: 10 },
  { category: "Breads", name: "Tandoori Roti", description: "Whole wheat bread from the tandoor", price: 25, isVeg: true, prepTime: 8 },

  // Desserts
  { category: "Desserts", name: "Gulab Jamun", description: "Two warm milk dumplings in sugar syrup", price: 90, isVeg: true, prepTime: 5 },
  { category: "Desserts", name: "Brownie with Ice Cream", description: "Hot chocolate brownie with vanilla scoop", price: 160, isVeg: true, isBestseller: true, prepTime: 10 },

  // Beverages
  { category: "Beverages", name: "Masala Chai", description: "Hot Indian spiced tea", price: 40, isVeg: true, prepTime: 5 },
  { category: "Beverages", name: "Sweet Lassi", description: "Thick chilled yogurt drink", price: 80, isVeg: true, prepTime: 5 },
  { category: "Beverages", name: "Fresh Lime Soda", description: "Sweet or salted, as you like", price: 70, isVeg: true, prepTime: 5 },
  { category: "Beverages", name: "Cold Coffee", description: "Chilled coffee blended with ice cream", price: 120, isVeg: true, prepTime: 7 },
];

// Tables 1 to 8
export const demoTableCount = 8;

export const demoCoupons = [
  {
    code: "WELCOME10",
    description: "10% off on orders above Rs.300 (max Rs.100)",
    type: "percent",
    value: 10,
    minOrderValue: 300,
    maxDiscount: 100,
    perUserLimit: 1,
  },
  {
    code: "FLAT50",
    description: "Flat Rs.50 off on orders above Rs.500",
    type: "flat",
    value: 50,
    minOrderValue: 500,
    maxDiscount: null,
    perUserLimit: 1,
  },
];
