import { useLanguage } from "@/i18n/useLanguage";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Globe } from "lucide-react";

const LanguageSwitcher = () => {
  const { language, setLanguage, t } = useLanguage();

  return (
    <Select value={language} onValueChange={(v) => setLanguage(v as "en" | "ja")}>
      <SelectTrigger className="w-auto gap-1.5 h-8 text-xs border-none bg-transparent hover:bg-accent px-2">
        <Globe className="h-3.5 w-3.5" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="en">{t("language.en")}</SelectItem>
        <SelectItem value="ja">{t("language.ja")}</SelectItem>
      </SelectContent>
    </Select>
  );
};

export default LanguageSwitcher;
