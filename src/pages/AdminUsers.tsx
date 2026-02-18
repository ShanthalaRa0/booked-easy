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
import { toast } from "sonner";
import { ArrowLeft, Plus, UserCog, Trash2, LogOut } from "lucide-react";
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

interface ManagedUser {
  user_id: string;
  username: string;
  company_name: string;
  can_edit: boolean;
  is_deleted: boolean;
  email: string;
  role: string;
}

const AdminUsers = () => {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ManagedUser | null>(null);

  // Form state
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
    return supabase.functions.invoke("admin-manage-users", { body });
  };

  const fetchUsers = async () => {
    const { data, error } = await callAdmin({ action: "list-users" });
    if (error) {
      toast.error("Failed to load users");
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
      toast.error(data?.error || "Failed to create user");
    } else {
      toast.success("User created successfully!");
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
    const { data, error } = await callAdmin({
      action: "update-user",
      user_id: userId,
      [field]: value,
    });
    if (error || data?.error) {
      toast.error("Failed to update user");
    } else {
      toast.success("User updated");
      fetchUsers();
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    const { data, error } = await callAdmin({
      action: "delete-user",
      user_id: deleteTarget.user_id,
    });
    if (error || data?.error) {
      toast.error(data?.error || "Failed to delete user");
    } else {
      toast.success("User deleted successfully");
      fetchUsers();
    }
    setDeleteTarget(null);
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
              <h1 className="font-display text-lg font-bold">User Management</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => setShowForm(!showForm)} className="gap-2">
              <Plus className="h-4 w-4" />
              New User
            </Button>
            <Button variant="ghost" size="sm" onClick={handleSignOut} className="gap-2">
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 space-y-6">
        {showForm && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Create New User</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input value={email} onChange={(e) => setEmail(e.target.value)} required type="email" placeholder="user@company.com" />
                </div>
                <div className="space-y-2">
                  <Label>Password</Label>
                  <Input value={password} onChange={(e) => setPassword(e.target.value)} required type="password" minLength={6} placeholder="••••••••" />
                </div>
                <div className="space-y-2">
                  <Label>Username</Label>
                  <Input value={username} onChange={(e) => setUsername(e.target.value)} required placeholder="John Doe" />
                </div>
                <div className="space-y-2">
                  <Label>Company Name</Label>
                  <Input value={companyName} onChange={(e) => setCompanyName(e.target.value)} required placeholder="Acme Inc" />
                </div>
                <div className="space-y-2">
                  <Label>Role</Label>
                  <Select value={role} onValueChange={(v) => setRole(v as "user" | "admin")}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">User</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-3 sm:col-span-2">
                  <Switch checked={canEdit} onCheckedChange={setCanEdit} />
                  <Label>Can edit calendar (book/cancel slots)</Label>
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={submitting}>
                    {submitting ? "Creating..." : "Create User"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {loading ? (
          <div className="text-center py-12 text-muted-foreground">Loading users...</div>
        ) : users.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">No users yet. Create one above.</div>
        ) : (
          <div className="space-y-3">
            {users.map((u) => (
              <Card key={u.user_id} className={u.is_deleted ? "opacity-60" : ""}>
                <CardContent className="flex items-center justify-between py-4">
                  <div className="flex items-center gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{u.username}</span>
                        <Badge variant={u.role === "admin" ? "default" : "secondary"} className="text-[10px] px-1.5 py-0">
                          {u.role === "admin" ? "Admin" : "User"}
                        </Badge>
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {u.email} • {u.company_name}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-6">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={u.can_edit}
                        onCheckedChange={(v) => handleToggle(u.user_id, "can_edit", v)}
                      />
                      <Label className="text-xs whitespace-nowrap">Can Edit</Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={u.is_deleted}
                        onCheckedChange={(v) => handleToggle(u.user_id, "is_deleted", v)}
                      />
                      <Label className="text-xs whitespace-nowrap text-destructive">Disabled</Label>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget(u)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete User</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure to delete the selected user - {deleteTarget?.username}?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteUser} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminUsers;
