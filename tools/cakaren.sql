-- Čakací zoznam na spustenie predaja (api/ucet/[akcia].js).
-- Spustiť raz pod vlastníkom databázy (nie pod web_klient).
-- Odstránenie: DROP TABLE cakaren;

-- Jeden riadok na e-mail. Riadok vzniká až po zaškrtnutí súhlasu vo formulári
-- (suhlas_cas je dôkaz súhlasu) a zmaže sa odhlásením jedným klikom.
CREATE TABLE IF NOT EXISTS cakaren (
  email      text        PRIMARY KEY,
  suhlas_cas timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON cakaren TO web_klient;
