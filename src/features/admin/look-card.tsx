import type { SiteFileField } from "../../core/site-setup";
import { APP_NAME_MAX, HEADER_SCRIM, type Corners, type HeaderStyle, type Theme } from "../../core/theme";
import type { SiteDetails } from "./site-details";
import { COLOUR_ROLES, MODES, colourField, filesOf, headerBackground, previewCss, type Mode, type ReadField } from "./theme-form";

const MODE_NAMES: Record<Mode, string> = { light: "Light", dark: "Dark" };
const CORNER_NAMES: Record<Corners, string> = { square: "Square", soft: "Soft", round: "Round" };
const HEADER_NAMES: Record<HeaderStyle, string> = { rule: "Thin line", filled: "Filled", image: "Photo" };

const FILES: { field: SiteFileField; label: string; hint: string; accept: string }[] = [
  { field: "headerImage", label: "Header photo", hint: `PNG or JPEG under 2 MB. The brand colour covers ${HEADER_SCRIM * 100}% of it, so text stays readable.`, accept: "image/png,image/jpeg" },
  { field: "logo", label: "Logo", hint: "PNG, JPEG, WebP or GIF under 2 MB.", accept: "image/png,image/jpeg,image/webp,image/gif" },
  { field: "icon", label: "App icon", hint: "A square PNG, 512 by 512 pixels, under 1 MB. Without one, guests see ours.", accept: "image/png" },
  { field: "preview", label: "Link preview", hint: "PNG or JPEG, 1200 by 630 pixels, under 300 KB. Chat apps show it when a guest link is pasted.", accept: "image/png,image/jpeg" },
  { field: "headingFont", label: "Heading font", hint: "A woff2 file under 2 MB that the company may use on the web.", accept: ".woff2" },
  { field: "bodyFont", label: "Text font", hint: "A woff2 file under 2 MB. It can be the same file.", accept: ".woff2" },
];

type LookCardProps = { site: SiteDetails; theme: Theme; brokenTheme: string[]; read: ReadField; errors: string[] };

export function LookCard({ site, theme, brokenTheme, read, errors }: LookCardProps) {
  const files = filesOf(theme);
  const hasLiveLook = site.themes.length > 0 && brokenTheme.length === 0;
  return (
    <form id="look" class="card wide" method="post" enctype="multipart/form-data" action={`/admin/sites/${site.id}/theme`} data-files={`/admin/sites/${site.id}/files/`} data-live-files={JSON.stringify(files)} novalidate>
      <h2 class="section-label">Look</h2>
      {brokenTheme.length > 0 ? (
        <p class="field-error">The saved look no longer passes the checks, so guests see ours. Publishing here replaces it. {brokenTheme.join(" ")}</p>
      ) : null}
      {site.themes.length === 0 ? <p class="hint">Guests see our own look until you publish one.</p> : null}
      <div class="look">
        <div class="look-fields">
          <label>
            App name
            <input type="text" name="appName" value={read("appName")} maxlength={APP_NAME_MAX} autocomplete="off" />
          </label>
          <h3>Colours</h3>
          <div class="colours">
            {MODES.map((mode) => (
              <Colours mode={mode} read={read} />
            ))}
          </div>
          <Choice legend="Corners" name="corners" names={CORNER_NAMES} chosen={read("corners")} />
          <Choice legend="Header" name="header" names={HEADER_NAMES} chosen={read("header")} />
          <h3>Images and fonts</h3>
          {FILES.map(({ field, label, hint, accept }) => (
            <FileField field={field} label={label} hint={hint} accept={accept} file={files[field]} base={`/admin/sites/${site.id}/files/`} />
          ))}
          <label>
            The company’s privacy policy, if it has one
            <input type="url" name="privacyUrl" value={read("privacyUrl")} autocomplete="off" />
          </label>
          <div class="publish">
            <button type="submit">Publish</button>
            <p class="hint">{hasLiveLook ? "Every paid event of the company changes at once." : "Paid events of the company use it at once. Free events keep our look."}</p>
          </div>
        </div>
        <div class="mocks">
          {MODES.map((mode) => (
            <Mock mode={mode} theme={theme} base={`/admin/sites/${site.id}/files/`} />
          ))}
          <ul id="theme-errors" class="theme-errors" role="status" tabindex={-1}>
            {errors.map((error) => (
              <li>{error}</li>
            ))}
          </ul>
        </div>
      </div>
    </form>
  );
}

function Colours({ mode, read }: { mode: Mode; read: ReadField }) {
  return (
    <fieldset>
      <legend>{MODE_NAMES[mode]}</legend>
      {COLOUR_ROLES.map(({ role, label }) => {
        const name = colourField(mode, role);
        return (
          <div class="colour">
            <label for={name}>{label}</label>
            <span>
              <input type="color" value={read(name)} data-colour={name} autocomplete="off" aria-label={`Pick ${label.toLowerCase()}, ${mode}`} />
              <input id={name} type="text" name={name} value={read(name)} maxlength={7} autocomplete="off" autocapitalize="off" spellcheck={false} />
            </span>
          </div>
        );
      })}
    </fieldset>
  );
}

function Choice({ legend, name, names, chosen }: { legend: string; name: string; names: Record<string, string>; chosen: string }) {
  return (
    <fieldset class="choice">
      <legend>{legend}</legend>
      <div>
        {Object.entries(names).map(([value, label]) => (
          <label>
            <input type="radio" name={name} value={value} checked={value === chosen} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type FileFieldProps = { field: SiteFileField; label: string; hint: string; accept: string; file: string | null; base: string };

function FileField({ field, label, hint, accept, file, base }: FileFieldProps) {
  const isFont = field === "headingFont" || field === "bodyFont";
  return (
    <div class="file" data-field={field}>
      {file && !isFont ? <img src={`${base}${file}`} alt="" /> : <span class="no-file">{file ? "Own font" : isFont ? "Our font" : "None"}</span>}
      <div>
        <label for={field}>{label}</label>
        <p class="hint">{hint}</p>
        <input id={field} type="file" name={field} accept={accept} />
        <p class="field-error" role="alert" hidden></p>
        {file ? (
          <label class="remove">
            <input type="checkbox" name={`${field}-remove`} /> Remove
          </label>
        ) : null}
      </div>
    </div>
  );
}

// The page's own rules with a theme's variables, so the preview has the same colours and corners a guest gets.
function Mock({ mode, theme, base }: { mode: Mode; theme: Theme; base: string }) {
  return (
    <figure class="mock" data-mode={mode} data-header={theme.header}>
      <div class="screen" style={previewCss(theme.colours[mode], theme.corners)} role="img" aria-label={`Preview of an event page in ${mode} mode`}>
        <div class="top" style={theme.headerImage ? `background-image: ${headerBackground(`${base}${theme.headerImage}`)}` : ""}>
          <img alt="" src={theme.logo ? `${base}${theme.logo}` : undefined} hidden={theme.logo === null} />
          <strong>Summer party</strong>
          <small>Sat 12 Jun, 128 photos</small>
        </div>
        <div class="tabs">
          <span>All photos</span>
          <span>Mine</span>
        </div>
        <div class="photos">
          {Array.from({ length: 6 }, () => (
            <i />
          ))}
        </div>
        <div class="form">
          <strong>Your name</strong>
          <small>So people know whose photos they are.</small>
          <b>Ann</b>
          <em>Save</em>
        </div>
      </div>
      <figcaption>{MODE_NAMES[mode]}</figcaption>
    </figure>
  );
}
