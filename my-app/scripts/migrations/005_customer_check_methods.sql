-- Run before deploying per-check methods on customer check lists (exact text, figures written the same, manual).
-- JSON {"methods": {"<check id>": "<method>"}, "headings": [{"title": "<SI heading>", "method": "present" | "manual"}]}; NULL reads as defaults.
ALTER TABLE tb_customer_check_profile ADD COLUMN check_methods TEXT NULL AFTER forbidden_phrases;
