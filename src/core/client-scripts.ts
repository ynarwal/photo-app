import { CLIENT_SCRIPTS } from "./client-scripts.generated";

export function clientScriptUrl(name: string): string {
  return `/assets/${name}.${CLIENT_SCRIPTS[name]!.hash}.js`;
}
