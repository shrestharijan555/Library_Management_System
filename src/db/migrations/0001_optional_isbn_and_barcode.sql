-- 0001_optional_isbn_and_barcode.sql
-- Make ISBN on books and physical barcode on book_copies optional (nullable)
-- Preserves all existing records and unique constraints (PostgreSQL allows multiple NULLs in UNIQUE columns)

ALTER TABLE books ALTER COLUMN isbn DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE book_copies ALTER COLUMN barcode DROP NOT NULL;
