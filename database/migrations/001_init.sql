CREATE TABLE IF NOT EXISTS admins(id SERIAL PRIMARY KEY,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'admin',created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS categories(id SERIAL PRIMARY KEY,name TEXT UNIQUE NOT NULL,slug TEXT UNIQUE NOT NULL,created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS apps(id SERIAL PRIMARY KEY,app_name TEXT NOT NULL,package_name TEXT UNIQUE NOT NULL,description TEXT,short_description TEXT,icon_url TEXT,
 category_id INT REFERENCES categories(id) ON DELETE SET NULL,developer TEXT,current_version TEXT,current_version_code BIGINT,apk_url TEXT,file_size BIGINT,sha256 CHAR(64),whats_new TEXT,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','published','unpublished')),featured BOOLEAN NOT NULL DEFAULT false,total_downloads BIGINT NOT NULL DEFAULT 0,
 created_at TIMESTAMPTZ DEFAULT now(),updated_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS app_versions(id SERIAL PRIMARY KEY,app_id INT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,version_name TEXT NOT NULL,version_code BIGINT NOT NULL,
 apk_url TEXT NOT NULL,file_size BIGINT,sha256 CHAR(64),whats_new TEXT,created_at TIMESTAMPTZ DEFAULT now(),UNIQUE(app_id,version_code));
CREATE TABLE IF NOT EXISTS screenshots(id SERIAL PRIMARY KEY,app_id INT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,image_url TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS downloads(id SERIAL PRIMARY KEY,app_id INT NOT NULL REFERENCES apps(id) ON DELETE CASCADE,version_id INT REFERENCES app_versions(id) ON DELETE CASCADE,ip_hash TEXT,downloaded_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS i_apps_status ON apps(status,created_at DESC);
CREATE INDEX IF NOT EXISTS i_apps_cat ON apps(category_id);
CREATE INDEX IF NOT EXISTS i_ver_app ON app_versions(app_id);
CREATE INDEX IF NOT EXISTS i_dl_rate ON downloads(version_id,ip_hash,downloaded_at);
INSERT INTO categories(name,slug) VALUES('MOD APK','mod-apk'),('Premium Apps','premium-apps'),('Games','games'),('Tools','tools'),('Entertainment','entertainment'),('Social Media','social-media'),('Productivity','productivity'),('Other Apps','other-apps') ON CONFLICT DO NOTHING;
