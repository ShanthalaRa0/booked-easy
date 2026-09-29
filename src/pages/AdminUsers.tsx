import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import { ArrowLeft, Plus, UserCog, Trash2, LogOut, ShieldAlert, Mail, Pencil } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "@/i18n/useLanguage";
import LanguageSwitcher from "@/components/LanguageSwitcher";

interface ManagedUser {
  user_id: string;
  username: string;
  company_name: string;
  can_edit: boolean;
  is_deleted: boolean;
  email: string;
  role: string;
  account_status?: "PENDING_EMAIL_VERIFICATION" | "ACTIVE";
}

const AdminUsers = () => {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ManagedUser | null>(null);
  const [togglingUsers, setTogglingUsers] = useState<Set<string>>(new Set());
  const [deletingUser, setDeletingUser] = useState(false);
  const [emailTarget, setEmailTarget] = useState<ManagedUser | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [busyEmail, setBusyEmail] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [canEdit, setCanEdit] = useState(true);
  const [role, setRole] = useState<"user" | "admin">("user");

  const handleSignOut = async () => {
    await signOut();
    navigate("/auth");
  };

  const callAdmin = async (body: Record<string, unknown>) => {
    try {
      const { data, error } = await supabase.functions.invoke("admin-manage-users", { body: { ...body, origin: window.location.origin } });
      if (error) {
        let message = error.message || String(error);
        try {
          // FunctionsHttpError has a context (Response) we can parse
          const ctx = (error as any).context;
          if (ctx && typeof ctx.json === 'function') {
            const parsed = await ctx.json();
            if (parsed?.error) message = parsed.error;
          } else if (ctx && typeof ctx.text === 'function') {
            const text = await ctx.text();
            try {
              const parsed = JSON.parse(text);
              if (parsed?.error) message = parsed.error;
            } catch { message = text || message; }
          }
        } catch { /* ignore parse errors */ }
        return { data: { error: message }, error: null };
      }
      // Also check if the response itself contains an error field (for 200 responses with error body)
      if (data?.error) {
        return { data: { error: data.error }, error: null };
      }
      return { data, error: null };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return { data: { error: message }, error: null };
    }
  };

  const fetchUsers = async () => {
    const { data, error } = await callAdmin({ action: "list-users" });
    if (error) {
      toast.error(t("admin.failedLoad"));
    } else {
      setUsers(data.users || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const { data, error } = await callAdmin({
      action: "create-user",
      email,
      password,
      username,
      company_name: companyName,
      can_edit: canEdit,
      role,
    });
    setSubmitting(false);

    if (error || data?.error) {
      toast.error(data?.error || t("admin.failedCreate"));
    } else {
      if (data?.email_sent === false) toast.error(t("admin.emailSendFailed"));
      else toast.success(t("admin.verificationSent", { email }), { duration: 8000 });
      setEmail("");
      setPassword("");
      setUsername("");
      setCompanyName("");
      setCanEdit(true);
      setRole("user");
      setShowForm(false);
      fetchUsers();
    }
  };

  const handleToggle = async (
    userId: string,
    field: "can_edit" | "is_deleted",
    value: boolean
  ) => {
    const previousUsers = [...users];
    setUsers(prev => prev.map(u => u.user_id === userId ? { ...u, [field]: value } : u));
    setTogglingUsers(prev => new Set(prev).add(userId));

    const { data, error } = await callAdmin({
      action: "update-user",
      user_id: userId,
      [field]: value,
    });

    setTogglingUsers(prev => { const next = new Set(prev); next.delete(userId); return next; });

    if (error || data?.error) {
      setUsers(previousUsers);
      toast.error(data?.error || t("admin.failedUpdate"));
    } else {
      toast.success(field === "is_deleted"
        ? (value ? t("admin.userDisabledSuccess") : t("admin.userEnabledSuccess"))
        : t("admin.userUpdated")
      );
    }
  };

  const handleResend = async (u: ManagedUser) => {
    setBusyEmail(u.user_id);
    const { data } = await callAdmin({ action: "resend-verification", user_id: u.user_id });
    setBusyEmail(null);
    if (data?.error) toast.error(data.error);
    else toast.success(t("admin.verificationSent", { email: u.email }));
  };

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailTarget) return;
    const target = emailTarget;
    setBusyEmail(target.user_id);
    const { data } = await callAdmin({ action: "change-email", user_id: target.user_id, email: newEmail.trim() });
    setBusyEmail(null);
    if (data?.error) { toast.error(data.error); return; }
    setUsers(prev => prev.map(u => u.user_id === target.user_id ? { ...u, email: newEmail.trim().toLowerCase() } : u));
    setEmailTarget(null);
    toast.success(t("admin.changeEmailSuccess"));
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    const deletedUser = deleteTarget;
    setDeleteTarget(null);
    setDeletingUser(true);

    const previousUsers = [...users];
    setUsers(prev => prev.filter(u => u.user_id !== deletedUser.user_id));

    const { data, error } = await callAdmin({
      action: "delete-user",
      user_id: deletedUser.user_id,
    });

    setDeletingUser(false);

    if (error || data?.error) {
      setUsers(previousUsers);
      toast.error(data?.error || t("admin.failedDelete"));
    } else {
      toast.success(t("admin.userDeleted"));
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border/50 bg-card/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate("/")}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center gap-2">
              <UserCog className="h-5 w-5 text-primary" />
              <h1 className="font-display text-lg font-bold">{t("admin.userManagement")}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Button size="sm" onClick={() => setShowForm(!showForm)} className="gap-2">
              <Plus className="h-4 w-4" />
              {t("admin.newUser")}
            </Button>
            <Button variant="ghost" size="sm" onClick={handleSignOut} className="gap-2">
              <LogOut className="h-4 w-4" />
              {t("nav.signOut")}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 space-y-6">
        {showForm && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("admin.createNewUser")}</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>{t("admin.email")}</Label>
                  <Input value={email} onChange={(e) => setEmail(e.target.value)} required type="email" placeholder="user@company.com" />
                </div>
                <div className="space-y-2">
                  <Label>{t("admin.password")}</Label>
                  <Input value={password} onChange={(e) => setPassword(e.target.value)} required type="password" minLength={6} placeholder="••••••••" />
                </div>
                <div className="space-y-2">
                  <Label>{t("admin.username")}</Label>
                  <Input value={username} onChange={(e) => setUsername(e.target.value)} required placeholder="John Doe" />
                </div>
                <div className="space-y-2">
                  <Label>{t("admin.companyName")}</Label>
                  <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} required placeholder="Acme Inc" />
                </div>
                <div className="space-y-2">
                  <Label>{t("admin.role")}</Label>
                  <Select value={role} onValueChange={(v) => setRole(v as "user" | "admin")}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">{t("admin.roleUser")}</SelectItem>
                      <SelectItem value="admin">{t("admin.roleAdmin")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-3 sm:col-span-2">
                  <Switch checked={canEdit} onCheckedChange={setCanEdit} />
                  <Label>{t("admin.canEditDescription")}</Label>
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={submitting}>
                    {submitting ? t("admin.creating") : t("admin.createUser")}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {loading ? (
          <div className="text-center py-12 text-muted-foreground">{t("admin.loadingUsers")}</div>
        ) : users.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">{t("admin.noUsers")}</div>
        ) : (
          <div className="space-y-3">
          <TooltipProvider>
            {users.map((u) => {
              const isProtected = u.email.toLowerCase() === "techno.enon@gmail.com";
              return (
                <Card key={u.user_id} className={u.is_deleted ? "opacity-60" : ""}>
                  <CardContent className="flex items-center justify-between py-4">
                    <div className="flex items-center gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{u.username}</span>
                          {isProtected ? (
                            <Badge variant="default" className="text-[10px] px-1.5 py-0 gap-1">
                              <ShieldAlert className="h-3 w-3" />
                              {t("admin.systemAdmin")}
                            </Badge>
                          ) : (
                            <Badge variant={u.role === "admin" ? "default" : "secondary"} className="text-[10px] px-1.5 py-0">
                              {u.role === "admin" ? t("admin.roleAdmin") : t("admin.roleUser")}
                            </Badge>
                          )}
                          {!isProtected && (
                            <Badge variant="outline" className={`text-[10px] px-1.5 py-0 ${u.account_status === "PENDING_EMAIL_VERIFICATION" ? "border-destructive text-destructive" : "border-primary text-primary"}`}>
                              {u.account_status === "PENDING_EMAIL_VERIFICATION" ? t("admin.statusPending") : t("admin.statusActive")}
                            </Badge>
                          )}
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {u.email} • {u.company_name}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-6">
                      {u.account_status === "PENDING_EMAIL_VERIFICATION" && !isProtected && (
                        <div className="flex items-center gap-1">
                          <Button variant="outline" size="sm" className="gap-1 h-8" disabled={busyEmail === u.user_id} onClick={() => handleResend(u)}>
                            <Mail className="h-3.5 w-3.5" />{t("admin.resend")}
                          </Button>
                          <Button variant="ghost" size="sm" className="gap-1 h-8" disabled={busyEmail === u.user_id} onClick={() => { setEmailTarget(u); setNewEmail(u.email); }}>
                            <Pencil className="h-3.5 w-3.5" />{t("admin.changeEmail")}
                          </Button>
                        </div>
                      )}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={u.can_edit}
                              onCheckedChange={(v) => handleToggle(u.user_id, "can_edit", v)}
                              disabled={isProtected || togglingUsers.has(u.user_id)}
                            />
                            <Label className="text-xs whitespace-nowrap">{t("admin.canEdit")}</Label>
                          </div>
                        </TooltipTrigger>
                        {isProtected && <TooltipContent>{t("admin.protectedAdmin")}</TooltipContent>}
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={u.is_deleted}
                              onCheckedChange={(v) => handleToggle(u.user_id, "is_deleted", v)}
                              disabled={isProtected || togglingUsers.has(u.user_id)}
                            />
                            <Label className="text-xs whitespace-nowrap text-destructive">{t("admin.disabled")}</Label>
                          </div>
                        </TooltipTrigger>
                        {isProtected && <TooltipContent>{t("admin.protectedAdmin")}</TooltipContent>}
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:text-destructive"
                              onClick={() => setDeleteTarget(u)}
                              disabled={isProtected || deletingUser}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </span>
                        </TooltipTrigger>
                        {isProtected && <TooltipContent>{t("admin.protectedAdmin")}</TooltipContent>}
                      </Tooltip>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </TooltipProvider>
          </div>
        )}
      </main>

      <AlertDialog open={!!emailTarget} onOpenChange={(open) => !open && setEmailTarget(null)}>
        <AlertDialogContent>
          <form onSubmit={handleChangeEmail} className="space-y-4">
            <AlertDialogHeader>
              <AlertDialogTitle>{t("admin.changeEmailTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("admin.changeEmailDesc")}</AlertDialogDescription>
            </AlertDialogHeader>
            <Input type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            <AlertDialogFooter>
              <AlertDialogCancel type="button">{t("dayView.cancel")}</AlertDialogCancel>
              <Button type="submit" disabled={busyEmail === emailTarget?.user_id}>{t("admin.save")}</Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("admin.deleteUser")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("admin.deleteConfirm", { userName: deleteTarget?.username || "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("dayView.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteUser} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {t("admin.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminUsers;
