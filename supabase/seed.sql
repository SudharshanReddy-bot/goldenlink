-- ============================================================================
-- GoldenLink — sample hospital directory
-- ============================================================================
-- Run after schema.sql. Safe to re-run: rows are upserted by id.
--
-- These are illustrative sites built for the demo map, not a live directory.
-- x/y use the app's 720 × 420 SVG coordinate space. lat/lng are approximate
-- Chennai coordinates for a future real-map integration.
-- ============================================================================

insert into public.hospitals (
  id, name, short_name, area, x, y, lat, lng, trauma, level, level_short,
  bays, bays_free, teams, team, avg_accept, phone, blood_bank, capacity,
  colour, active, sort_order
) values
(
  'city', 'City Trauma Centre', 'City Trauma', 'Central · Anna Salai',
  566, 112, 13.0604, 80.2496, true,
  'Level I trauma centre', 'Level I',
  6, 2, 2, 'Trauma Team Alpha', 42, 'Ext. 1100',
  '{"O−": 14, "O+": 22, "A+": 11, "A−": 4, "B+": 9, "B−": 3, "AB+": 2, "AB−": 1}'::jsonb,
  'ED 78% · ICU 2 beds', '#f2c14e', true, 10
),
(
  'sunrise', 'Sunrise Multispeciality', 'Sunrise', 'North · Perambur',
  268, 92, 13.1143, 80.2329, true,
  'Level II trauma centre', 'Level II',
  3, 1, 1, 'Trauma Team Bravo', 58, 'Ext. 2204',
  '{"O−": 7, "O+": 12, "A+": 6, "A−": 2, "B+": 5, "B−": 1, "AB+": 1, "AB−": 0}'::jsonb,
  'ED 64% · ICU 1 bed', '#68a8ff', true, 20
),
(
  'district', 'District Hospital', 'District', 'West · NH-48 edge',
  152, 332, 13.0473, 80.1180, true,
  'Level II trauma centre', 'Level II',
  2, 1, 1, 'Trauma Team Charlie', 76, 'Ext. 3301',
  '{"O−": 3, "O+": 8, "A+": 4, "A−": 1, "B+": 3, "B−": 0, "AB+": 1, "AB−": 0}'::jsonb,
  'ED 82% · ICU full', '#40d9ad', true, 30
),
(
  'metro', 'Metro Care Clinic', 'Metro Care', 'East · Ring road',
  468, 342, 13.0400, 80.2337, false,
  'Clinic · no trauma unit', 'Clinic',
  0, 0, 0, 'Not trauma-ready', null, '—',
  '{"O−": 0, "O+": 0, "A+": 0, "A−": 0, "B+": 0, "B−": 0, "AB+": 0, "AB−": 0}'::jsonb,
  'Walk-in only', '#8ca0b2', true, 40
)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  area = excluded.area,
  x = excluded.x,
  y = excluded.y,
  lat = excluded.lat,
  lng = excluded.lng,
  trauma = excluded.trauma,
  level = excluded.level,
  level_short = excluded.level_short,
  bays = excluded.bays,
  bays_free = excluded.bays_free,
  teams = excluded.teams,
  team = excluded.team,
  avg_accept = excluded.avg_accept,
  phone = excluded.phone,
  blood_bank = excluded.blood_bank,
  capacity = excluded.capacity,
  colour = excluded.colour,
  active = excluded.active,
  sort_order = excluded.sort_order;

-- The pilot calculator's starting point. The app keeps its own copy in
-- localStorage until Phase 6 moves the calculator to the database.
insert into public.cost_settings (id, vehicles, sensors)
values ('pilot', 100, false)
on conflict (id) do nothing;
