import { useLanguage } from "../lib/Language";
import { resetButtonClass } from "../lib/Styles";

export default function ResetButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={t("Reset to default")}
      className={resetButtonClass}
    >
      {t("Reset") + " "}</button>
  );
}
