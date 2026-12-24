CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('buyer','supplier','editor','admin','company_admin')),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('tenders','news','research','marketplace','recycling','companies')),title TEXT NOT NULL,category TEXT NOT NULL,location TEXT NOT NULL,organisation TEXT NOT NULL,summary TEXT NOT NULL,body TEXT NOT NULL,meta TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','published','rejected','draft')),demo INTEGER NOT NULL DEFAULT 0,owner_id TEXT REFERENCES users(id),verified INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS records_kind_status ON records(kind,status,category,location);
CREATE TABLE IF NOT EXISTS saved(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,PRIMARY KEY(user_id,record_id));
CREATE TABLE IF NOT EXISTS alerts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,category TEXT NOT NULL,created_at TEXT NOT NULL,UNIQUE(user_id,category));
CREATE TABLE IF NOT EXISTS enquiries(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),record_id TEXT REFERENCES records(id),subject TEXT NOT NULL,message TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'new',created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS newsletter(email TEXT PRIMARY KEY,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,actor_id TEXT REFERENCES users(id),action TEXT NOT NULL,target_id TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visitor_surveys (
 id TEXT PRIMARY KEY, role TEXT NOT NULL, sector TEXT NOT NULL, interest TEXT NOT NULL,
 challenge TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'home',
 consent INTEGER NOT NULL CHECK(consent IN (0,1)), name TEXT NOT NULL DEFAULT '',
 company TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
 CHECK(consent=1 OR (name='' AND company='' AND email=''))
);
CREATE INDEX IF NOT EXISTS visitor_surveys_created ON visitor_surveys(created_at);
