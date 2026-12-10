-- ReliefSwarm demo seed (mirrors backend/app/region_config.py — edit that file
-- for a new region and regenerate equivalents here).
-- Center: Guwahati sector, Brahmaputra river belt (26.1445, 91.7362).

insert into incidents (id, title, type, center_lat, center_lng, population_affected)
values ('11111111-1111-1111-1111-111111111111', 'Brahmaputra Flood — River Belt Sector', 'flood', 26.1445, 91.7362, 7390)
on conflict do nothing;

insert into shelters (incident_id, name, lat, lng, population, needs, priority) values
('11111111-1111-1111-1111-111111111111','Shelter 1 — Riverside School', 26.1445-0.018, 91.7362-0.030, 1250, '{"food":900,"water":1400,"medicine":60,"blankets":500,"hygiene":300}', 2),
('11111111-1111-1111-1111-111111111111','Shelter 2 — North Bank Stadium', 26.1445+0.028, 91.7362-0.012, 2100, '{"food":1500,"water":2200,"medicine":90,"blankets":800,"hygiene":450}', 3),
('11111111-1111-1111-1111-111111111111','Shelter 3 — Ferry Ghat Community Hall', 26.1445-0.006, 91.7362+0.022, 780, '{"food":600,"water":900,"medicine":140,"blankets":320,"hygiene":180}', 1),
('11111111-1111-1111-1111-111111111111','Shelter 4 — Hillview Ashram', 26.1445+0.045, 91.7362+0.030, 640, '{"food":450,"water":700,"medicine":40,"blankets":260,"hygiene":120}', 1),
('11111111-1111-1111-1111-111111111111','Shelter 5 — Railway Colony Block', 26.1445+0.012, 91.7362+0.048, 980, '{"food":700,"water":1100,"medicine":55,"blankets":380,"hygiene":210}', 2),
('11111111-1111-1111-1111-111111111111','Shelter 6 — Market Yard Relief Camp', 26.1445-0.024, 91.7362+0.038, 1640, '{"food":1200,"water":1800,"medicine":75,"blankets":650,"hygiene":330}', 2)
on conflict do nothing;

-- Suppliers + inventory (8 regional suppliers; see region_config.py for full table)
insert into suppliers (id, name, kind, lat, lng, reliability, lead_time_min) values
('22222222-2222-2222-2222-222222222201','Central Warehouse A','warehouse',26.1445+0.032,91.7362-0.045,0.97,25),
('22222222-2222-2222-2222-222222222202','North Depot','warehouse',26.1445+0.055,91.7362+0.010,0.93,40),
('22222222-2222-2222-2222-222222222203','MediStore Pharmacy','pharmacy',26.1445+0.006,91.7362-0.020,0.95,20),
('22222222-2222-2222-2222-222222222204','NGO Lifeline Hub','ngo',26.1445-0.012,91.7362+0.055,0.90,35),
('22222222-2222-2222-2222-222222222205','PetroPoint Fuel Depot','fuel',26.1445+0.020,91.7362+0.062,0.88,30),
('22222222-2222-2222-2222-222222222206','Wholesale Mandi','wholesaler',26.1445-0.030,91.7362-0.005,0.85,50),
('22222222-2222-2222-2222-222222222207','District Hospital Store','hospital',26.1445+0.038,91.7362+0.042,0.98,15),
('22222222-2222-2222-2222-222222222208','Boat Rescue Base','ngo',26.1445-0.034,91.7362+0.016,0.92,45)
on conflict do nothing;

insert into inventory (supplier_id, item, quantity) values
('22222222-2222-2222-2222-222222222201','food',6000),('22222222-2222-2222-2222-222222222201','water',8000),
('22222222-2222-2222-2222-222222222201','blankets',3000),('22222222-2222-2222-2222-222222222201','hygiene',2000),
('22222222-2222-2222-2222-222222222202','food',4000),('22222222-2222-2222-2222-2222-222222222202','water',5000),
('22222222-2222-2222-2222-222222222202','fuel',300),
('22222222-2222-2222-2222-222222222203','medicine',900),
('22222222-2222-2222-2222-222222222204','food',2500),('22222222-2222-2222-2222-222222222204','water',3000),
('22222222-2222-2222-2222-222222222204','hygiene',1800),('22222222-2222-2222-2222-222222222204','blankets',1200),
('22222222-2222-2222-2222-2222-222222222205','fuel',1500),
('22222222-2222-2222-2222-222222222206','food',5000),('22222222-2222-2222-2222-222222222206','water',3500),
('22222222-2222-2222-2222-2222-222222222206','blankets',1500),
('22222222-2222-2222-2222-2222-222222222207','medicine',700),('22222222-2222-2222-2222-222222222207','water',1500),
('22222222-2222-2222-2222-222222222207','hygiene',900),
('22222222-2222-2222-2222-222222222208','food',1800),('22222222-2222-2222-2222-222222222208','water',2400),
('22222222-2222-2222-2222-222222222208','medicine',250),('22222222-2222-2222-2222-222222222208','blankets',900)
on conflict do nothing;

insert into vehicles (name, type, capacity, lat, lng, fuel, driver) values
('Truck T-01','truck',550,26.1445+0.032,91.7362-0.045,92,'R. Das'),
('Truck T-02','truck',550,26.1445+0.055,91.7362+0.010,88,'M. Ali'),
('Truck T-03','truck',500,26.1445-0.030,91.7362-0.005,76,'S. Boro'),
('Van V-01','van',220,26.1445+0.006,91.7362-0.020,84,'K. Priya'),
('Van V-02','van',220,26.1445-0.012,91.7362+0.055,81,'J. Murmu'),
('Van V-03','van',200,26.1445+0.038,91.7362+0.042,90,'A. Rahman'),
('4x4 X-01','4x4',140,26.1445+0.020,91.7362+0.062,95,'D. Hazarika'),
('4x4 X-02','4x4',140,26.1445+0.055,91.7362+0.010,73,'P. Kalita'),
('Boat B-01','boat',320,26.1445-0.034,91.7362+0.016,100,'Rescue Crew 4'),
('Truck T-04','truck',520,26.1445+0.032,91.7362-0.045,79,'N. Saikia');
