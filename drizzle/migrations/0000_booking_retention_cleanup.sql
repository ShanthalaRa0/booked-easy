CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE OR REPLACE FUNCTION public.run_booking_cleanup(
  p_dry_run boolean DEFAULT false,
  p_retention_months integer DEFAULT 3,
  p_timezone text DEFAULT 'Asia/Tokyo',
  p_today date DEFAULT NULL,
  p_only_on_first boolean DEFAULT false,
  p_batch_size integer DEFAULT 1000
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  v_start timestamptz := clock_timestamp();
  v_today date;
  v_cutoff date;
  v_examined bigint; v_r1 bigint; v_r2 bigint; v_null bigint;
  v_deleted bigint := 0; v_n bigint;
BEGIN
  IF p_retention_months IS NULL OR p_retention_months < 1 THEN
    RAISE EXCEPTION 'INVALID_RETENTION_MONTHS';
  END IF;
  v_today := COALESCE(p_today, (now() AT TIME ZONE p_timezone)::date);
  IF p_only_on_first AND extract(day FROM v_today) <> 1 THEN
    RETURN jsonb_build_object('status','skipped','reason','not first day of month','today',v_today);
  END IF;
  v_cutoff := (date_trunc('month', v_today) - make_interval(months => p_retention_months))::date;

  RAISE LOG 'Booking cleanup started. Cleanup date: %, Retention: % months, Cutoff: %, Dry run: %',
    v_today, p_retention_months, v_cutoff, p_dry_run;

  SELECT count(*) INTO v_examined FROM bookings;
  SELECT count(*) INTO v_null FROM bookings WHERE date IS NULL;
  SELECT count(*) FILTER (WHERE r.sort_order = 1), count(*) FILTER (WHERE r.sort_order <> 1)
    INTO v_r1, v_r2
    FROM bookings b LEFT JOIN rooms r ON r.id = b.room_id
    WHERE b.date IS NOT NULL AND b.date < v_cutoff;

  IF NOT p_dry_run THEN
    LOOP
      DELETE FROM bookings WHERE id IN (
        SELECT id FROM bookings WHERE date IS NOT NULL AND date < v_cutoff LIMIT p_batch_size);
      GET DIAGNOSTICS v_n = ROW_COUNT;
      v_deleted := v_deleted + v_n;
      EXIT WHEN v_n < p_batch_size;
    END LOOP;
  END IF;

  RAISE LOG 'Booking cleanup completed. Bookings deleted: %', v_deleted;
  RETURN jsonb_build_object(
    'status','success','dry_run',p_dry_run,'cleanup_date',v_today,'cutoff_date',v_cutoff,
    'retention_months',p_retention_months,'bookings_examined',v_examined,
    'would_delete_room1',v_r1,'would_delete_room2',v_r2,'bookings_deleted',v_deleted,
    'bookings_with_invalid_date',v_null,'dependent_records_deleted',0,
    'started_at',v_start,'finished_at',clock_timestamp());
EXCEPTION WHEN OTHERS THEN
  RAISE LOG 'Booking cleanup failed. Reason: %', SQLERRM;
  RAISE;
END $$;

REVOKE ALL ON FUNCTION public.run_booking_cleanup(boolean,integer,text,date,boolean,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_booking_cleanup(boolean,integer,text,date,boolean,integer) TO service_role;

COMMENT ON FUNCTION public.run_booking_cleanup IS 'Deletes bookings older than N calendar months before the 1st of the current month. Permanent deletion: production backups must be configured independently.';