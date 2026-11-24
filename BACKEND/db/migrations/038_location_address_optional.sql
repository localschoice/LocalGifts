-- address is no longer required; location is identified via geocoded coordinates or address search
ALTER TABLE locations ALTER COLUMN address DROP NOT NULL;
