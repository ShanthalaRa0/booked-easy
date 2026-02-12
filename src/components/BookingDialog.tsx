import { useState, useMemo } from "react";
import { format, isToday, isBefore } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { Tables } from "@/integrations/supabase/types";
import { Clock, CalendarDays, Trash2 } from "lucide-react";

interface BookingDialogProps {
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

const generateTimeSlots = () => {
  const slots: { label: string; start: string; end: string }[] = [];
  for (let h = 6; h < 23; h++) {
    for (let m = 0; m < 60; m += 15) {
      const endMin = m + 15;
      const endH = endMin >= 60 ? h + 1 : h;
      const endM = endMin >= 60 ? 0 : endMin;
      if (endH > 23 || (endH === 23 && endM > 0)) continue;
      const start = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      const end = `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
      slots.push({ label: `${start} - ${end}`, start: `${start}:00`, end: `${end}:00` });
    }
  }
  return slots;
};

const ALL_SLOTS = generateTimeSlots();

const BookingDialog = ({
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
}: BookingDialogProps) => {
  const [selectedSlot, setSelectedSlot] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const dateStr = selectedDate ? format(selectedDate, "yyyy-MM-dd") : "";
  const dayBookings = bookings.filter((b) => b.date === dateStr);
  const bookedStarts = new Set(dayBookings.map((b) => b.start_time));

  const availableSlots = useMemo(() => {
    const now = new Date();
    return ALL_SLOTS.filter((slot) => {
      if (bookedStarts.has(slot.start)) return false;
      if (selectedDate && isToday(selectedDate)) {
        const [h, m] = slot.start.split(":").map(Number);
        const slotTime = new Date(selectedDate);
        slotTime.setHours(h, m, 0, 0);
        if (isBefore(slotTime, now)) return false;
      }
      return true;
    });
  }, [selectedDate, bookedStarts]);

  const handleBook = async () => {
    if (!selectedSlot || !selectedDate) return;
    const slot = ALL_SLOTS.find((s) => s.start === selectedSlot);
    if (!slot) return;

    setSubmitting(true);
    const { error } = await supabase.from("bookings").insert({
      user_id: userId,
      room_id: roomId,
      date: dateStr,
      start_time: slot.start,
      end_time: slot.end,
      booked_by_email: userEmail,
      booked_by_name: userName,
      booked_by_company: userCompany,
    });
    setSubmitting(false);

    if (error) {
      if (error.code === "23505") {
        toast.error("This slot is already booked!");
      } else {
        toast.error(error.message);
      }
    } else {
      toast.success("Slot booked successfully!");
      setSelectedSlot("");
      onBookingChange();
    }
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("bookings").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Booking cancelled.");
      onBookingChange();
    }
  };

  if (!selectedDate) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-primary" />
            {format(selectedDate, "EEEE, MMMM d, yyyy")}
          </DialogTitle>
          <DialogDescription>
            {canEdit ? "Book a 15-minute slot or view existing bookings." : "View existing bookings for this day."}
          </DialogDescription>
        </DialogHeader>

        {/* Existing bookings */}
        {dayBookings.length > 0 && (
          <div className="space-y-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">
              Booked Slots
            </Label>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {dayBookings.map((b) => (
                <div
                  key={b.id}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm ${
                    b.user_id === userId
                      ? "bg-primary/10 text-primary"
                      : "bg-secondary text-secondary-foreground"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5" />
                    <span className="font-medium">
                      {b.start_time.slice(0, 5)} - {b.end_time.slice(0, 5)}
                    </span>
                    <span className="text-xs opacity-70">
                      {b.user_id === userId ? "You" : (b as any).booked_by_name || b.booked_by_email}
                      {(b as any).booked_by_company ? ` (${(b as any).booked_by_company})` : ""}
                    </span>
                  </div>
                  {canEdit && b.user_id === userId && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive hover:text-destructive"
                      onClick={() => handleDelete(b.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Book new - only if canEdit */}
        {canEdit && (
          <div className="space-y-3 pt-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">
              Book a New Slot
            </Label>
            {availableSlots.length === 0 ? (
              <p className="text-sm text-muted-foreground">No available slots for this day.</p>
            ) : (
              <div className="flex gap-2">
                <Select value={selectedSlot} onValueChange={setSelectedSlot}>
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder="Select a time slot" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSlots.map((slot) => (
                      <SelectItem key={slot.start} value={slot.start}>
                        {slot.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button onClick={handleBook} disabled={!selectedSlot || submitting}>
                  {submitting ? "..." : "Book"}
                </Button>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default BookingDialog;
