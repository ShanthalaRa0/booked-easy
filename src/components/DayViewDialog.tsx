import { useState, useMemo, useCallback, useRef } from "react";
import { format, isToday, isBefore, startOfDay } from "date-fns";
import { ja, enUS } from "date-fns/locale";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { CalendarDays, Trash2, Clock } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useLanguage } from "@/i18n/useLanguage";

interface DayViewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate: Date | null;
  bookings: Tables<"bookings">[];
  roomId: string;
  userId: string;
  userEmail: string;
  userName: string;
  userCompany: string;
  canEdit: boolean;
  onBookingChange: () => void;
}

const SLOT_START_HOUR = 6;
const SLOT_END_HOUR = 23;
const TOTAL_SLOTS = (SLOT_END_HOUR - SLOT_START_HOUR) * 4;
const MIN_SLOTS = 2;
const MAX_SLOTS = 16;

function slotToTime(index: number): string {
  const totalMinutes = (SLOT_START_HOUR * 60) + (index * 15);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function slotToTimeWithSeconds(index: number): string {
  return `${slotToTime(index)}:00`;
}

function timeToSlot(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h - SLOT_START_HOUR) * 4 + Math.floor(m / 15);
}

const COMPANY_COLORS = [
  { bg: "hsl(172 66% 90%)", text: "hsl(172 66% 25%)", border: "hsl(172 66% 70%)" },
  { bg: "hsl(220 70% 90%)", text: "hsl(220 70% 25%)", border: "hsl(220 70% 65%)" },
  { bg: "hsl(340 65% 90%)", text: "hsl(340 65% 25%)", border: "hsl(340 65% 65%)" },
  { bg: "hsl(45 80% 88%)", text: "hsl(45 80% 25%)", border: "hsl(45 80% 60%)" },
  { bg: "hsl(280 55% 90%)", text: "hsl(280 55% 25%)", border: "hsl(280 55% 65%)" },
  { bg: "hsl(15 75% 90%)", text: "hsl(15 75% 28%)", border: "hsl(15 75% 65%)" },
  { bg: "hsl(140 50% 88%)", text: "hsl(140 50% 22%)", border: "hsl(140 50% 60%)" },
  { bg: "hsl(200 60% 90%)", text: "hsl(200 60% 25%)", border: "hsl(200 60% 65%)" },
];

function getCompanyColor(company: string, companyMap: Map<string, number>) {
  if (!companyMap.has(company)) {
    companyMap.set(company, companyMap.size % COMPANY_COLORS.length);
  }
  return COMPANY_COLORS[companyMap.get(company)!];
}

const DayViewDialog = ({
  open,
  onOpenChange,
  selectedDate,
  bookings,
  roomId,
  userId,
  userEmail,
  userName,
  userCompany,
  canEdit,
  onBookingChange,
}: DayViewDialogProps) => {
  const { t, language } = useLanguage();
  const dateLocale = language === "ja" ? ja : enUS;
  const [dragStart, setDragStart] = useState<number | null>(null);
  const [dragEnd, setDragEnd] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isDragging = useRef(false);
  const [manualStart, setManualStart] = useState("");
  const [manualEnd, setManualEnd] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);

  const dateStr = selectedDate ? format(selectedDate, "yyyy-MM-dd") : "";
  const dayBookings = bookings.filter((b) => b.date === dateStr);
  const isPast = selectedDate ? isBefore(startOfDay(selectedDate), startOfDay(new Date())) : false;
  const isDateToday = selectedDate ? isToday(selectedDate) : false;

  const companyColorMap = useMemo(() => new Map<string, number>(), [dayBookings]);

  const occupancy = useMemo(() => {
    const map = new Map<number, Tables<"bookings">>();
    dayBookings.forEach((b) => {
      const start = timeToSlot(b.start_time);
      const end = timeToSlot(b.end_time);
      for (let i = start; i < end; i++) {
        map.set(i, b);
      }
    });
    return map;
  }, [dayBookings]);

  const currentSlotIndex = useMemo(() => {
    if (!isDateToday) return -1;
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    return Math.floor((mins - SLOT_START_HOUR * 60) / 15);
  }, [isDateToday]);

  const isSlotInPast = (idx: number) => {
    if (isPast) return true;
    if (isDateToday && idx <= currentSlotIndex) return true;
    return false;
  };

  const selectionRange = useMemo(() => {
    if (dragStart === null || dragEnd === null) return null;
    const start = Math.min(dragStart, dragEnd);
    const end = Math.max(dragStart, dragEnd);
    return { start, end };
  }, [dragStart, dragEnd]);

  const selectionError = useMemo(() => {
    if (!selectionRange) return null;
    const { start, end } = selectionRange;
    const count = end - start + 1;
    if (count < MIN_SLOTS) return t("dayView.minBooking");
    if (count > MAX_SLOTS) return t("dayView.maxBooking");
    for (let i = start; i <= end; i++) {
      if (occupancy.has(i)) return t("dayView.overlapError");
      if (isSlotInPast(i)) return t("dayView.pastError");
    }
    return null;
  }, [selectionRange, occupancy, currentSlotIndex, isPast, isDateToday, t]);

  const handleMouseDown = (idx: number) => {
    if (!canEdit || occupancy.has(idx) || isSlotInPast(idx)) return;
    isDragging.current = true;
    setDragStart(idx);
    setDragEnd(idx);
  };

  const handleMouseEnter = (idx: number) => {
    if (!isDragging.current) return;
    let newEnd = idx;
    if (newEnd < 0) newEnd = 0;
    if (newEnd >= TOTAL_SLOTS) newEnd = TOTAL_SLOTS - 1;
    setDragEnd(newEnd);
  };

  const handleMouseUp = () => {
    isDragging.current = false;
  };

  const clearSelection = () => {
    setDragStart(null);
    setDragEnd(null);
    setManualStart("");
    setManualEnd("");
    setManualError(null);
  };

  const handleBook = async () => {
    if (!selectionRange || selectionError || !selectedDate) return;
    const { start, end } = selectionRange;
    const startTime = slotToTimeWithSeconds(start);
    const endTime = slotToTimeWithSeconds(end + 1);

    setSubmitting(true);
    const { error } = await supabase.from("bookings").insert({
      user_id: userId,
      room_id: roomId,
      date: dateStr,
      start_time: startTime,
      end_time: endTime,
      booked_by_email: userEmail,
      booked_by_name: userName,
      booked_by_company: userCompany,
    });
    setSubmitting(false);

    if (error) {
      if (error.code === "23505") {
        toast.error(t("dayView.slotAlreadyBooked"));
      } else {
        toast.error(error.message);
      }
    } else {
      toast.success(t("dayView.bookingCreated"));
      clearSelection();
      onBookingChange();
    }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("bookings").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success(t("dayView.bookingCancelled"));
      onBookingChange();
    }
  };

  const validateAndBookManual = async () => {
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (!timeRegex.test(manualStart) || !timeRegex.test(manualEnd)) {
      setManualError(t("dayView.invalidTimeFormat"));
      return;
    }
    const [sh, sm] = manualStart.split(":").map(Number);
    const [eh, em] = manualEnd.split(":").map(Number);
    if (sm % 15 !== 0 || em % 15 !== 0) {
      setManualError(t("dayView.notAligned"));
      return;
    }
    const startMins = sh * 60 + sm;
    const endMins = eh * 60 + em;
    if (endMins <= startMins) {
      setManualError(t("dayView.endBeforeStart"));
      return;
    }
    if (sh < SLOT_START_HOUR || eh > SLOT_END_HOUR || (eh === SLOT_END_HOUR && em > 0)) {
      setManualError(t("dayView.outsideHours"));
      return;
    }
    const durationSlots = (endMins - startMins) / 15;
    if (durationSlots < MIN_SLOTS) {
      setManualError(t("dayView.minBooking"));
      return;
    }
    if (durationSlots > MAX_SLOTS) {
      setManualError(t("dayView.maxBooking"));
      return;
    }
    const mStartSlot = (sh - SLOT_START_HOUR) * 4 + sm / 15;
    const mEndSlot = (eh - SLOT_START_HOUR) * 4 + em / 15;
    for (let i = mStartSlot; i < mEndSlot; i++) {
      if (occupancy.has(i)) {
        setManualError(t("dayView.overlapError"));
        return;
      }
      if (isSlotInPast(i)) {
        setManualError(t("dayView.pastError"));
        return;
      }
    }
    setManualError(null);
    setSubmitting(true);
    const startTime = `${manualStart}:00`;
    const endTime = `${manualEnd}:00`;
    const { error } = await supabase.from("bookings").insert({
      user_id: userId,
      room_id: roomId,
      date: dateStr,
      start_time: startTime,
      end_time: endTime,
      booked_by_email: userEmail,
      booked_by_name: userName,
      booked_by_company: userCompany,
    });
    setSubmitting(false);
    if (error) {
      if (error.code === "23505") {
        toast.error(t("dayView.slotAlreadyBooked"));
      } else {
        toast.error(error.message);
      }
    } else {
      toast.success(t("dayView.bookingCreated"));
      clearSelection();
      onBookingChange();
    }
  };

  if (!selectedDate) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) clearSelection(); onOpenChange(v); }}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-2">
          <DialogTitle className="font-display flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-primary" />
            {format(selectedDate, "EEEE, MMMM d, yyyy", { locale: dateLocale })}
          </DialogTitle>
          <DialogDescription>
            {canEdit && !isPast
              ? t("dayView.dragHint")
              : t("dayView.viewOnly")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-1 overflow-hidden gap-0">
          <div
            className="flex-1 overflow-y-auto px-4 pb-4 select-none"
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <div className="relative">
              {Array.from({ length: TOTAL_SLOTS }, (_, idx) => {
                const isHourStart = idx % 4 === 0;
                const booked = occupancy.get(idx);
                const inSelection = selectionRange && idx >= selectionRange.start && idx <= selectionRange.end;
                const past = isSlotInPast(idx);
                const time = slotToTime(idx);

                const isBookingStart = booked && timeToSlot(booked.start_time) === idx;
                const bookingSlotCount = booked ? timeToSlot(booked.end_time) - timeToSlot(booked.start_time) : 0;

                if (booked && !isBookingStart) return null;

                if (booked && isBookingStart) {
                  const color = booked.user_id === userId
                    ? { bg: "hsl(var(--primary) / 0.12)", text: "hsl(var(--primary))", border: "hsl(var(--primary) / 0.4)" }
                    : getCompanyColor(booked.booked_by_company || "Unknown", companyColorMap);

                  return (
                    <Tooltip key={idx}>
                      <TooltipTrigger asChild>
                        <div
                          className="flex items-start gap-2 rounded-lg border-l-[3px] px-3 py-1.5 relative"
                          style={{
                            height: `${bookingSlotCount * 28}px`,
                            backgroundColor: color.bg,
                            color: color.text,
                            borderLeftColor: color.border,
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-semibold leading-tight">
                              {booked.start_time.slice(0, 5)} – {booked.end_time.slice(0, 5)}
                            </div>
                            <div className="text-[11px] leading-tight truncate">
                              {booked.booked_by_name || booked.booked_by_email}
                              {booked.booked_by_company ? ` (${booked.booked_by_company})` : ""}
                            </div>
                          </div>
                          {canEdit && booked.user_id === userId && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 shrink-0 text-destructive hover:text-destructive"
                              onClick={() => handleDelete(booked.id)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      </TooltipTrigger>
                      <TooltipContent side="right" className="text-xs">
                        <p className="font-semibold">{booked.booked_by_name || booked.booked_by_email}</p>
                        {booked.booked_by_company && <p>{booked.booked_by_company}</p>}
                        <p>{booked.start_time.slice(0, 5)} – {booked.end_time.slice(0, 5)}</p>
                      </TooltipContent>
                    </Tooltip>
                  );
                }

                return (
                  <div
                    key={idx}
                    className={`
                      flex items-center h-7 text-[10px] border-b cursor-pointer transition-colors
                      ${isHourStart ? "border-border" : "border-border/30"}
                      ${past ? "bg-muted/50 cursor-not-allowed opacity-50" : ""}
                      ${inSelection && !selectionError ? "bg-primary/20" : ""}
                      ${inSelection && selectionError ? "bg-destructive/15" : ""}
                      ${!past && !inSelection ? "hover:bg-accent/50" : ""}
                    `}
                    onMouseDown={() => handleMouseDown(idx)}
                    onMouseEnter={() => handleMouseEnter(idx)}
                  >
                    <span className={`w-14 shrink-0 text-right pr-2 font-medium ${isHourStart ? "text-foreground" : "text-muted-foreground/50"}`}>
                      {isHourStart ? time : ""}
                    </span>
                    <div className="flex-1 h-full" />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {canEdit && !isPast && (
          <div className="border-t px-6 py-3 bg-card">
            <div className="flex items-center gap-2 mb-2 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              {t("dayView.manualBookHint")}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Input
                type="text"
                placeholder="HH:mm"
                value={manualStart}
                onChange={(e) => { setManualStart(e.target.value); setManualError(null); }}
                className="w-24 h-8 text-sm"
                aria-label={t("dayView.startTime")}
              />
              <span className="text-muted-foreground text-sm">–</span>
              <Input
                type="text"
                placeholder="HH:mm"
                value={manualEnd}
                onChange={(e) => { setManualEnd(e.target.value); setManualError(null); }}
                className="w-24 h-8 text-sm"
                aria-label={t("dayView.endTime")}
              />
              <Button size="sm" onClick={validateAndBookManual} disabled={submitting || !manualStart || !manualEnd}>
                {submitting ? t("dayView.booking") : t("dayView.book")}
              </Button>
            </div>
            {manualError && (
              <p className="text-destructive text-xs mt-1.5">{manualError}</p>
            )}
          </div>
        )}

        {selectionRange && canEdit && (
          <div className="border-t px-6 py-3 flex items-center justify-between gap-3 bg-card">
            <div className="text-sm">
              <span className="font-medium">
                {slotToTime(selectionRange.start)} – {slotToTime(selectionRange.end + 1)}
              </span>
              {selectionError && (
                <span className="ml-2 text-destructive text-xs">{selectionError}</span>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={clearSelection}>
                {t("dayView.cancel")}
              </Button>
              <Button size="sm" onClick={handleBook} disabled={!!selectionError || submitting}>
                {submitting ? t("dayView.booking") : t("dayView.book")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default DayViewDialog;
