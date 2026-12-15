import { SheetHeader, WRAPPERS, type Wrapper } from "./core/layout";
import type { OwnedEvent } from "./core/host-session";
import { badRequest } from "./core/html";

export const WRAPPER_PATH_PATTERN = /^\/host\/events\/(\d+)\/wrapper$/;

function isWrapper(value: unknown): value is Wrapper {
  return typeof value === "string" && Object.hasOwn(WRAPPERS, value);
}

export const WRAPPER_CSS = `
.swatch { flex: none; display: block; width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--line); }
#wrapper-sheet form { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-sm); margin: 0; }
#wrapper-sheet button.pick { display: flex; flex-direction: column; align-items: center; gap: var(--space-xs); width: 100%; min-height: 48px; margin: 0; padding: var(--space-sm) 0; border: 0; border-radius: var(--radius-control); background: transparent; color: var(--fg); font-weight: 600; font-size: 0.875rem; }
#wrapper-sheet button.pick .swatch { width: 48px; height: 48px; }
#wrapper-sheet button.pick[aria-pressed="true"] .swatch { outline: 3px solid var(--print-white); outline-offset: 2px; }
#wrapper-sheet button.pick:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; }
`;

function Swatch({ wrapper }: { wrapper: Wrapper }) {
  return <span class="swatch" style={`background: ${WRAPPERS[wrapper].fill}`} aria-hidden="true" />;
}

export function WrapperSheet({ eventId, wrapper }: { eventId: number; wrapper: Wrapper }) {
  return (
    <dialog id="wrapper-sheet" class="sheet" aria-labelledby="wrapper-title">
      <SheetHeader>
        <h2 id="wrapper-title">Colour</h2>
      </SheetHeader>
      <form method="post" action={`/host/events/${eventId}/wrapper`}>
        <input type="hidden" name="wrapper" value={wrapper} />
        {(Object.keys(WRAPPERS) as Wrapper[]).map((key) => (
          <button type="submit" class="secondary pick" data-wrapper={key} aria-pressed={key === wrapper ? "true" : "false"}>
            <Swatch wrapper={key} />
            {WRAPPERS[key].label}
          </button>
        ))}
      </form>
    </dialog>
  );
}

export async function setWrapper(request: Request, env: Env, event: OwnedEvent): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const wrapper = form?.get("wrapper");
  if (!isWrapper(wrapper)) return badRequest("Choose one of the colours.");
  await env.DB.prepare("UPDATE events SET wrapper = ? WHERE id = ?").bind(wrapper, event.id).run();
  return new Response(null, { status: 303, headers: { location: `/host/events/${event.id}` } });
}
