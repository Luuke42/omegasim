-- OmegaSim Zeiten & Telemetrie (Cloudflare D1 / SQLite)
-- Drop-in-Ersatz fuer tools/challenges-apps-script.gs (Challenges, Community, Streckenzeiten, Spuren/Drivatare, Studie)

CREATE TABLE IF NOT EXISTS zeiten (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  zeitpunkt   TEXT    NOT NULL,
  challenge   TEXT    NOT NULL,
  modus       TEXT    NOT NULL,
  preset      TEXT    NOT NULL,
  zeit_ms     INTEGER NOT NULL,
  runden_ms   TEXT    NOT NULL DEFAULT '[]',
  auto        TEXT    NOT NULL DEFAULT '',
  fahrer      TEXT    NOT NULL DEFAULT '',
  geraet      TEXT    NOT NULL,
  version     TEXT    NOT NULL DEFAULT '',
  fahrt       TEXT    NOT NULL DEFAULT '',
  fahrgefuehl TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_zeiten_liste ON zeiten(challenge, modus, preset, fahrt, zeit_ms);

CREATE TABLE IF NOT EXISTS community_strecken (
  id          TEXT PRIMARY KEY,
  zeitpunkt   TEXT NOT NULL,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  geraet      TEXT NOT NULL,
  preset      TEXT NOT NULL DEFAULT 'pro'
);

CREATE TABLE IF NOT EXISTS community_zeiten (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  zeitpunkt   TEXT    NOT NULL,
  strecke_id  TEXT    NOT NULL,
  zeit_ms     INTEGER NOT NULL,
  fahrer      TEXT    NOT NULL DEFAULT '',
  geraet      TEXT    NOT NULL,
  runden_ms   TEXT    NOT NULL DEFAULT '[]',
  fahrt       TEXT    NOT NULL DEFAULT '',
  fahrgefuehl TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_cz_strecke ON community_zeiten(strecke_id, fahrt, zeit_ms);

CREATE TABLE IF NOT EXISTS strecken_zeiten (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  zeitpunkt    TEXT    NOT NULL,
  fahrer       TEXT    NOT NULL DEFAULT '',
  strecke      TEXT    NOT NULL,
  zeit_ms      INTEGER NOT NULL,
  runden_ms    TEXT    NOT NULL DEFAULT '[]',
  teile        INTEGER NOT NULL,
  version      TEXT    NOT NULL DEFAULT '',
  geraet       TEXT    NOT NULL,
  auto         TEXT    NOT NULL DEFAULT '',
  quote        REAL    NOT NULL DEFAULT 1.0,
  streckenname TEXT    NOT NULL DEFAULT '',
  fahrgefuehl  TEXT    NOT NULL DEFAULT 'unbekannt',
  code         TEXT    NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_st_strecke ON strecken_zeiten(strecke, zeit_ms);

CREATE TABLE IF NOT EXISTS strecken_virtuell (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  zeitpunkt    TEXT    NOT NULL,
  fahrer       TEXT    NOT NULL DEFAULT '',
  strecke      TEXT    NOT NULL,
  zeit_ms      INTEGER NOT NULL,
  runden_ms    TEXT    NOT NULL DEFAULT '[]',
  version      TEXT    NOT NULL DEFAULT '',
  geraet       TEXT    NOT NULL,
  auto         TEXT    NOT NULL DEFAULT '',
  streckenname TEXT    NOT NULL DEFAULT '',
  fahrgefuehl  TEXT    NOT NULL DEFAULT 'vf-gt3'
);
CREATE INDEX IF NOT EXISTS idx_sv_strecke ON strecken_virtuell(strecke, zeit_ms);

CREATE TABLE IF NOT EXISTS spuren (
  liste     TEXT    NOT NULL,
  geraet    TEXT    NOT NULL,
  zeitpunkt TEXT    NOT NULL,
  fahrer    TEXT    NOT NULL DEFAULT '',
  zeit_ms   INTEGER NOT NULL,
  code      TEXT    NOT NULL,
  spur_json TEXT    NOT NULL,
  PRIMARY KEY (liste, geraet)
);
CREATE INDEX IF NOT EXISTS idx_spuren_liste ON spuren(liste, zeit_ms);
CREATE INDEX IF NOT EXISTS idx_spuren_code  ON spuren(code, zeit_ms);

CREATE TABLE IF NOT EXISTS studie_teilnahmen (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  zeitpunkt  TEXT    NOT NULL,
  geraet     TEXT    NOT NULL,
  daten_json TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_studie_geraet ON studie_teilnahmen(geraet, id);

CREATE TABLE IF NOT EXISTS rate_limits (
  schluessel TEXT    PRIMARY KEY,
  bis_ms     INTEGER NOT NULL
);
