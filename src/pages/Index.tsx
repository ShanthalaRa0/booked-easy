import { useState, useEffect, useCallback } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { supabase } from "@/integrations/supabase/client";
import CalendarGrid from "@/components/CalendarGrid";
import BookingDialog from "@/components/BookingDialog";
import { Button } from "@/components/ui/button";
import { LogOut, CalendarDays, UserCog } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { startOfMonth, endOfMonth, format } from "date-fns";
import { toast } from "sonner";

const Index = () => {
  const { user, loading, signOut } = useAuth();
  const { profile, isAdmin, loading: profileLoading } = useProfile(user?.id);
  const navigate = useNavigate();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [bookings, setBookings] = useState<Tables<"bookings">[]>([]);
  const [roomId, setRoomId] = useState<string>("");
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  // If user is deleted, sign out
  useEffect(() => {
    if (profile?.is_deleted) {
      toast.error("Your account has been disabled.");
      signOut();
    }
  }, [profile, signOut]);

  const fetchBookings = useCallback(async () => {
    if (!roomId) return;
    const start = format(startOfMonth(currentMonth), "yyyy-MM-dd");
    const end = format(endOfMonth(currentMonth), "yyyy-MM-dd");
    const { data } = await supabase
      .from("bookings")
      .select("*")
      .eq("room_id", roomId)
      .gte("date", start)
      .lte("date", end)
      .order("start_time");
    if (data) setBookings(data);
  }, [roomId, currentMonth]);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("rooms")
      .select("id")
      .limit(1)
      .then(({ data }) => {
        if (data?.[0]) setRoomId(data[0].id);
      });
  }, [user]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  if (loading || profileLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (!user) return <Navigate to="/auth" replace />;

  const canEdit = isAdmin || (profile?.can_edit ?? false);

  const handleDateClick = (date: Date) => {
    setSelectedDate(date);
    setDialogOpen(true);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border/50 bg-card/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10">
              <CalendarDays className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold leading-tight">Room Bookings</h1>
              <p className="text-xs text-muted-foreground">
                {profile?.username || user.email}
                {profile?.company_name ? ` • ${profile.company_name}` : ""}
                {!canEdit && " (View Only)"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <Button variant="outline" size="sm" onClick={() => navigate("/admin/users")} className="gap-2">
                <UserCog className="h-4 w-4" />
                Users
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={signOut} className="gap-2">
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <CalendarGrid
          currentMonth={currentMonth}
          onMonthChange={setCurrentMonth}
          onDateClick={handleDateClick}
          bookings={bookings}
          userId={user.id}
        />
      </main>

      <BookingDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        selectedDate={selectedDate}
        bookings={bookings}
        roomId={roomId}
        userId={user.id}
        userEmail={user.email || ""}
        userName={profile?.username || ""}
        userCompany={profile?.company_name || ""}
        canEdit={canEdit}
        onBookingChange={fetchBookings}
      />
    </div>
  );
};

export default Index;
