const pad = (n: number) => String(n).padStart(2, "0");
const now = new Date();
const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

for (const input of document.querySelectorAll<HTMLInputElement>("input[data-default-today]")) {
  input.value = today;
}
