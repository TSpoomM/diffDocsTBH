-- Carrier templates (แม่แบบสายเรือ): a taught BL form also keeps the regions an admin covered on a sample SI
-- and BL and the rules of each. JSON {"siKeywords": [...], "regions": [{"id", "label", "si", "bl", "rules"}]};
-- NULL for forms taught before. The app also adds this column on first use when its database
-- account may; run this where it may not.
ALTER TABLE tb_bl_form ADD COLUMN template TEXT NULL AFTER boxes;
