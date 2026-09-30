import { useState, useEffect, useCallback } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { supabase } from "@/integrations/supabase/client";
import CalendarGrid from "@/components/CalendarGrid";
import DayViewDialog from "@/components/DayViewDialog";
import { Button } from "@/components/ui/button";
import { LogOut, CalendarDays, UserCog, KeyRound } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { startOfMonth, endOfMonth, format } from "date-fns";
import { toast } from "sonner";
import { useLanguage } from "@/i18n/useLanguage";
import LanguageSwitcher from "@/components/LanguageSwitcher";

const Index = () => {
  const { user, loading, signOut } = useAuth();
  const { profile, isAdmin, loading: profileLoading } = useProfile(user?.id);
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [bookings, setBookings] = useState<Tables<"bookings">[]>([]);
  const [rooms, setRooms] = useState<{ id: string; name: string }[]>([]);
  const [roomId, setRoomId] = useState<string>("");
  const roomIndex = Math.max(1, rooms.findIndex((r) => r.id === roomId) + 1);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    if (profile?.is_deleted) {
      toast.error(t("account.disabled"));
      signOut();
    }
  }, [profile, signOut, t]);

  const fetchBookings = useCallback(async () => {
    if (!roomId) return;
    setBookings([]);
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
      .select("id, name")
      .order("sort_order")
      .then(({ data }) => {
        if (data?.length) {
          setRooms(data);
          setRoomId(data[0].id);
        }
      });
  }, [user]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  if (loading || profileLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">{t("app.loading")}</div>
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
              <h1 className="font-display text-lg font-bold leading-tight">{t("app.title")}</h1>
              <p className="text-xs text-muted-foreground">
                {profile?.username || user.email}
                {profile?.company_name ? ` • ${profile.company_name}` : ""}
                {!canEdit && ` ${t("app.viewOnly")}`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            {user.email?.toLowerCase() !== "techno.enon@gmail.com" && (
              <Button variant="outline" size="sm" onClick={() => navigate("/change-password")} className="gap-2">
                <KeyRound className="h-4 w-4" />
                {t("changePassword.title")}
              </Button>
            )}
            {isAdmin && (
              <Button variant="outline" size="sm" onClick={() => navigate("/admin/users")} className="gap-2">
                <UserCog className="h-4 w-4" />
                {t("nav.users")}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={signOut} className="gap-2">
              <LogOut className="h-4 w-4" />
              {t("nav.signOut")}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div role="tablist" className="mb-4 flex gap-2">
          {rooms.map((r, i) => {
            const active = r.id === roomId;
            const tone = i === 0 ? "bg-room1 text-room1-foreground border-room1-foreground/40" : "bg-room2 text-room2-foreground border-room2-foreground/40";
            return (
              <button
                key={r.id}
                role="tab"
                aria-selected={active}
                onClick={() => setRoomId(r.id)}
                className={`rounded-xl border-2 px-5 py-2 text-sm font-semibold transition ${tone} ${active ? "shadow-sm" : "border-transparent opacity-60 hover:opacity-90"}`}
              >
                {t("app.room", { n: i + 1 })}
              </button>
            );
          })}
        </div>
        <CalendarGrid
          roomIndex={roomIndex}
          currentMonth={currentMonth}
          onMonthChange={setCurrentMonth}
          onDateClick={handleDateClick}
          bookings={bookings}
          userId={user.id}
        />
      </main>

      <DayViewDialog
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
