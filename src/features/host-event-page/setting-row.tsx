import { raw } from "../../core/html";
import type { Setting } from "../../core/setting";
import { CHEVRON_ICON } from "../../icons";

export function SettingRow({ setting }: { setting: Setting }) {
  const { sheet, icon, title, hint, value, id, isPaidOnly, isDestructive, isHidden } = setting;
  const classes = ["secondary setting-row", isPaidOnly ? "paid-only" : "", isDestructive ? "destructive" : ""];
  return (
    <button type="button" class={classes.filter(Boolean).join(" ")} data-sheet={sheet} id={id} hidden={isHidden}>
      {raw(icon)}
      <span class="about">
        <span class="title">{title}</span>
        <span class="hint">{hint}</span>
      </span>
      {isPaidOnly ? <span class="plan-stamp">Paid plan</span> : <span class="value">{value}</span>}
      {raw(CHEVRON_ICON)}
    </button>
  );
}
