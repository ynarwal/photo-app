import { formatCount, formatEventDate } from "../../core/html";
import { parseThemeJson } from "../../core/theme";

export function counted(count: number, one: string, many: string): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

export function Swatches({ theme }: { theme: string | null }) {
  const parsed = theme === null ? null : parseThemeJson(theme);
  const colours = parsed?.ok ? [parsed.theme.colours.light.brand, parsed.theme.colours.light.background, parsed.theme.colours.dark.background] : [];
  return (
    <span class="swatches" aria-hidden="true">
      {colours.map((colour) => (
        <i style={`background: ${colour}`} />
      ))}
    </span>
  );
}

type TextFieldProps = { id: string; label: string; name: string; value: string; errors: string[]; hint?: string; type?: string; maxlength?: number; placeholder?: string };

export function TextField({ id, label, name, value, errors, hint, type = "text", maxlength, placeholder }: TextFieldProps) {
  const described = errors.length > 0 ? { "aria-invalid": "true", "aria-describedby": `${id}-error`, autofocus: true } : {};
  return (
    <>
      <label>
        {label}
        <input id={id} type={type} name={name} value={value} maxlength={maxlength} placeholder={placeholder} required autocomplete="off" autocapitalize="off" spellcheck={false} {...described} />
      </label>
      {errors.length > 0 ? (
        <p id={`${id}-error`} class="field-error" role="alert">
          {errors.join(" ")}
        </p>
      ) : null}
      {hint ? <p class="hint">{hint}</p> : null}
    </>
  );
}

export function savedOn(at: number): string {
  return formatEventDate(new Date(at).toISOString().slice(0, 10));
}
