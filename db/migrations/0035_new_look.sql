-- 'e' is the new look (app/look). The other four stay; one press switches between them.
ALTER TABLE scopeflow.account_settings DROP CONSTRAINT IF EXISTS account_settings_theme_style_check;
ALTER TABLE scopeflow.account_settings ADD CONSTRAINT account_settings_theme_style_check
  CHECK (theme_style IS NULL OR theme_style IN ('a','b','c','d','e'));
