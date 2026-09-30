ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS sort_order int NOT NULL DEFAULT 0;
UPDATE public.rooms SET name='Room 1', sort_order=1 WHERE id='7100b918-0e1b-4ce5-958e-6457a0a5f863';
INSERT INTO public.rooms (name, sort_order) SELECT 'Room 2', 2 WHERE NOT EXISTS (SELECT 1 FROM public.rooms WHERE name='Room 2');

CREATE OR REPLACE FUNCTION public.is_user_active(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE user_id=_user_id AND is_deleted=false)
$$;

DROP POLICY IF EXISTS "Authenticated users can view all bookings" ON public.bookings;
CREATE POLICY "View bookings of active users" ON public.bookings FOR SELECT TO authenticated
USING (public.is_user_active(user_id));

DROP POLICY IF EXISTS "Users can insert own bookings" ON public.bookings;
CREATE POLICY "Active users can insert own bookings" ON public.bookings FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id AND public.is_user_active(auth.uid())
  AND (public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid() AND p.can_edit)));

CREATE OR REPLACE FUNCTION public.check_booking_overlap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.end_time <= NEW.start_time THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;
  IF EXISTS (SELECT 1 FROM public.bookings b WHERE b.room_id=NEW.room_id AND b.date=NEW.date
      AND b.id<>NEW.id AND b.start_time < NEW.end_time AND b.end_time > NEW.start_time
      AND public.is_user_active(b.user_id)) THEN
    RAISE EXCEPTION 'BOOKING_OVERLAP' USING ERRCODE='23505';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS bookings_overlap_check ON public.bookings;
CREATE TRIGGER bookings_overlap_check BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.check_booking_overlap();