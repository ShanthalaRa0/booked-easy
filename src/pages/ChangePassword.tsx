import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Eye, EyeOff, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { useLanguage } from "@/i18n/useLanguage";
import LanguageSwitcher from "@/components/LanguageSwitcher";

const PROTECTED_ADMIN_EMAIL = "techno.enon@gmail.com";

const ChangePassword = () => {
  const { user, loading } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">{t("app.loading")}</div>
      </div>
    );
  }

  if (!user) return <Navigate to="/auth" replace />;

  // Block protected admin
  if (user.email?.toLowerCase() === PROTECTED_ADMIN_EMAIL) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md shadow-lg border-border/50">
          <CardContent className="pt-6 text-center space-y-4">
            <p className="text-destructive font-medium">{t("changePassword.protectedAdmin")}</p>
            <Button variant="outline" onClick={() => navigate("/")} className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              {t("notFound.returnHome")}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    const trimmedCurrent = currentPassword.trim();
    const trimmedNew = newPassword.trim();
    const trimmedConfirm = confirmPassword.trim();

    if (!trimmedCurrent) errs.currentPassword = t("changePassword.required");
    if (!trimmedNew) errs.newPassword = t("changePassword.required");
    else if (trimmedNew.length < 8) errs.newPassword = t("changePassword.tooShort");
    else if (trimmedNew === trimmedCurrent) errs.newPassword = t("changePassword.same");
    if (!trimmedConfirm) errs.confirmPassword = t("changePassword.required");
    else if (trimmedConfirm !== trimmedNew) errs.confirmPassword = t("changePassword.mismatch");
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const clearError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);

    try {
      // Verify current password by re-authenticating
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: user.email!,
        password: currentPassword,
      });

      if (signInErr) {
        setErrors({ currentPassword: t("changePassword.incorrect") });
        setSubmitting(false);
        return;
      }

      // Update password
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateErr) {
        toast.error(t("changePassword.failed"));
        setSubmitting(false);
        return;
      }

      toast.success(t("changePassword.success"));
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setErrors({});
      navigate("/");
    } catch {
      toast.error(t("changePassword.failed"));
    } finally {
      setSubmitting(false);
    }
  };

  const PasswordToggle = ({ show, onToggle }: { show: boolean; onToggle: () => void }) => (
    <button type="button" onClick={onToggle} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="absolute top-4 right-4">
        <LanguageSwitcher />
      </div>
      <Card className="w-full max-w-md shadow-lg border-border/50">
        <CardHeader className="text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            <KeyRound className="h-7 w-7 text-primary" />
          </div>
          <CardTitle className="font-display text-2xl">{t("changePassword.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="currentPassword">{t("changePassword.currentPassword")}</Label>
              <div className="relative">
                <Input id="currentPassword" type={showCurrent ? "text" : "password"} value={currentPassword} onChange={(e) => { setCurrentPassword(e.target.value); clearError("currentPassword"); }} className={errors.currentPassword ? "border-destructive" : ""} />
                <PasswordToggle show={showCurrent} onToggle={() => setShowCurrent(!showCurrent)} />
              </div>
              {errors.currentPassword && <p className="text-sm text-destructive">{errors.currentPassword}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="newPassword">{t("changePassword.newPassword")}</Label>
              <div className="relative">
                <Input id="newPassword" type={showNew ? "text" : "password"} value={newPassword} onChange={(e) => { setNewPassword(e.target.value); clearError("newPassword"); }} className={errors.newPassword ? "border-destructive" : ""} />
                <PasswordToggle show={showNew} onToggle={() => setShowNew(!showNew)} />
              </div>
              {errors.newPassword && <p className="text-sm text-destructive">{errors.newPassword}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">{t("changePassword.confirmPassword")}</Label>
              <div className="relative">
                <Input id="confirmPassword" type={showConfirm ? "text" : "password"} value={confirmPassword} onChange={(e) => { setConfirmPassword(e.target.value); clearError("confirmPassword"); }} className={errors.confirmPassword ? "border-destructive" : ""} />
                <PasswordToggle show={showConfirm} onToggle={() => setShowConfirm(!showConfirm)} />
              </div>
              {errors.confirmPassword && <p className="text-sm text-destructive">{errors.confirmPassword}</p>}
            </div>

            <div className="flex gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => navigate("/")} className="flex-1 gap-2">
                <ArrowLeft className="h-4 w-4" />
                {t("dayView.cancel")}
              </Button>
              <Button type="submit" className="flex-1" disabled={submitting}>
                {submitting ? t("changePassword.updating") : t("changePassword.update")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default ChangePassword;
