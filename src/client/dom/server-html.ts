// Parses HTML that this site's own server rendered and escaped. Never pass it text from a person.
export function fromServer(html: string): DocumentFragment {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content;
}
