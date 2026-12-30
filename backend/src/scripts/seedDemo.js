// Fills the database with sample menu, tables and coupons.
// Run with:  npm run seed:demo
// It is safe to run many times: anything that already exists is left untouched,
// so it will never overwrite your real data or your settings.

import mongoose from "mongoose";
import { env } from "../config/env.js";
import { Settings } from "../models/Settings.js";
import { Category } from "../models/Category.js";
import { MenuItem } from "../models/MenuItem.js";
import { Table } from "../models/Table.js";
import { Coupon } from "../models/Coupon.js";
import { buildTableUrl } from "../utils/qr.js";
import { demoCategories, demoItems, demoTableCount, demoCoupons } from "./demoData.js";

// Creates a document only if no document matches "filter".
// Returns the document (old or new) and whether we created it.
export const createIfMissing = async (Model, filter, data) => {
  const existing = await Model.findOne(filter);
  if (existing) return { doc: existing, created: false };

  const doc = await Model.create({ ...filter, ...data });
  return { doc, created: true };
};

export const seedDemo = async () => {
  const counts = { categories: 0, items: 0, tables: 0, coupons: 0 };

  // Make sure the settings document exists (we never change it if it does)
  await Settings.getSettings();

  // 1. Categories (remember name -> id for the menu items)
  const categoryIds = {};
  for (const cat of demoCategories) {
    const { doc, created } = await createIfMissing(Category, { name: cat.name }, cat);
    categoryIds[cat.name] = doc._id;
    if (created) counts.categories++;
  }

  // 2. Menu items (an item is "the same" if name + category match)
  for (const item of demoItems) {
    const { category, ...rest } = item;
    const categoryId = categoryIds[category];
    const { created } = await createIfMissing(MenuItem, { name: item.name, category: categoryId }, rest);
    if (created) counts.items++;
  }

  // 3. Tables
  const tables = [];
  for (let number = 1; number <= demoTableCount; number++) {
    const { doc, created } = await createIfMissing(Table, { tableNumber: number }, {});
    tables.push(doc);
    if (created) counts.tables++;
  }

  // 4. Coupons
  for (const coupon of demoCoupons) {
    const { created } = await createIfMissing(Coupon, { code: coupon.code }, coupon);
    if (created) counts.coupons++;
  }

  return { counts, tables };
};

// Only run when started from the command line (not when imported by a test)
const isMain = process.argv[1] && process.argv[1].endsWith("seedDemo.js");

if (isMain) {
  try {
    await mongoose.connect(env.mongoUri);
    console.log("Connected to MongoDB");

    const { counts, tables } = await seedDemo();

    console.log(
      `Created: ${counts.categories} categories, ${counts.items} items, ` +
        `${counts.tables} tables, ${counts.coupons} coupons (existing ones were skipped)`
    );

    console.log("\nTable QR links (open these in a browser to test):");
    for (const t of tables) {
      console.log(`  Table ${t.tableNumber}: ${buildTableUrl(t.qrToken)}`);
    }
  } catch (error) {
    console.error("Demo seeding failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
