-- Run before deploying forbidden BL wording on customer check lists (e.g. no TEL/FAX in the shipper box).
-- JSON array of {"field": "<field id>" | null, "phrase": "<text>"}; NULL reads as an empty list.
ALTER TABLE tb_customer_check_profile ADD COLUMN forbidden_phrases TEXT NULL AFTER required_phrases;
