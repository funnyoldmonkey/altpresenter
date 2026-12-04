import { useI18n } from "@renderer/lib/i18n/i18n-provider";
import { Wordmark } from "@renderer/components/ui";

/** About page: AltPresenter branding and Revival Christian Ministry / Jall Fiel attribution. */
export function AboutSection() {
  const { t } = useI18n();

  return (
    <div className="flex flex-col items-start gap-5 py-4">
      <Wordmark className="text-5xl" />
      <div className="flex flex-col gap-1.5 text-sm text-foreground">
        <p className="select-text font-medium">{t("settings.aboutMinistry")}</p>
        <p className="select-text text-muted-foreground">{t("settings.aboutBuiltBy")}</p>
      </div>
    </div>
  );
}
