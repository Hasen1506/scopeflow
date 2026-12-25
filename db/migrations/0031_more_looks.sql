-- Two more looks: 'c' Plain and 'd' Ledger, next to 'a' Etched and 'b' the original.
ALTER TABLE scopeflow.account_settings DROP CONSTRAINT IF EXISTS account_settings_theme_style_check;
ALTER TABLE scopeflow.account_settings ADD CONSTRAINT account_settings_theme_style_check
  CHECK (theme_style IS NULL OR theme_style IN ('a','b','c','d'));
