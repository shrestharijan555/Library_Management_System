-- 0000_reservation_lifecycle_and_copy_allocation.sql
-- Non-destructive baseline migration for reservation lifecycle and copy allocation

-- 1. Ensure 'ready_for_pickup' exists in reservation_status enum
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'reservation_status' AND e.enumlabel = 'ready_for_pickup'
  ) THEN
    ALTER TYPE reservation_status ADD VALUE 'ready_for_pickup' BEFORE 'fulfilled';
  END IF;
END $$;
--> statement-breakpoint
-- 2. Ensure copy_id column exists on reservations table with foreign key and ON DELETE SET NULL
ALTER TABLE reservations 
ADD COLUMN IF NOT EXISTS copy_id uuid REFERENCES book_copies(id) ON DELETE SET NULL;
--> statement-breakpoint
-- 3. Create index on copy_id for high-performance reservation lookups
CREATE INDEX IF NOT EXISTS idx_reservations_copy_id ON reservations(copy_id);
--> statement-breakpoint
-- 4. Create composite index on (book_id, status, queue_position) for queue ordering
CREATE INDEX IF NOT EXISTS idx_reservations_queue_lookup ON reservations(book_id, status, queue_position);
