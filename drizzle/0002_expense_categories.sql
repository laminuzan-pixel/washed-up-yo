-- Starting expense categories by group. Owners can add, rename and regroup them.
INSERT INTO "expense_category" ("name", "group") VALUES
  ('Salaries', 'Salaries'),
  ('Electricity', 'Utilities'),
  ('Water', 'Utilities'),
  ('Internet', 'Utilities'),
  ('Other utilities', 'Utilities'),
  ('Equipment', 'Capital expenditures'),
  ('Renovation', 'Capital expenditures'),
  ('Detergent', 'Inventories'),
  ('Fabric conditioner', 'Inventories'),
  ('Plastic bags', 'Inventories'),
  ('Supplies', 'Supplies'),
  ('LPG', 'Supplies'),
  ('Rent', 'Other / SGA'),
  ('Repairs and maintenance', 'Other / SGA'),
  ('Transportation', 'Other / SGA'),
  ('Permits and fees', 'Other / SGA'),
  ('Customer compensation', 'Other / SGA'),
  ('Other', 'Other / SGA')
ON CONFLICT ("name") DO NOTHING;
