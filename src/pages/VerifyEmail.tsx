import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/i18n/useLanguage";
import LanguageSwitcher from "@/components/LanguageSwitcher";

type Result = "checking" | "success" | "expired" | "used" | "invalid";

const VerifyEmail = () => {
  const [params] = useSearchParams();
  const { t } = useLanguage();
  const [result, setResult] = useState<Result>("checking");
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const token = params.get("token");
    if (!token) { setResult("invalid"); return; }
    supabase.functions
      .invoke("verify-email", { body: { token } })
      .then(({ data }) => {
        const r = data?.result;
        setResult(["success", "expired", "used", "invalid"].includes(r) ? r : "invalid");
      })
      .catch(() => setResult("invalid"));
  }, [params]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="absolute top-4 right-4"><LanguageSwitcher /></div>
      <Card className="w-full max-w-md shadow-lg border-border/50">
        <CardHeader className="text-center">
          <CardTitle className="font-display">{t("verify.title")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-4 text-center">
          {result === "checking" ? (
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
          ) : result === "success" ? (
            <CheckCircle2 className="h-10 w-10 text-primary" />
          ) : (
            <XCircle className="h-10 w-10 text-destructive" />
          )}
          <p>{t(`verify.${result}`)}</p>
          {result !== "checking" && (
            <Button asChild><Link to="/auth">{t("verify.goToLogin")}</Link></Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default VerifyEmail;
