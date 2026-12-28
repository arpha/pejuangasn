-- Allow FREE_ALL_USERS mode on packages.group_access_mode
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'packages_group_access_mode_check'
      AND conrelid = 'public.packages'::regclass
  ) THEN
    ALTER TABLE public.packages DROP CONSTRAINT packages_group_access_mode_check;
  END IF;

  ALTER TABLE public.packages
    ADD CONSTRAINT packages_group_access_mode_check
    CHECK (group_access_mode IN ('TICKET_ONLY', 'INCLUDED_IN_MEMBERSHIP', 'MEMBER_DISCOUNT', 'FREE_ALL_USERS'));
END $$;
