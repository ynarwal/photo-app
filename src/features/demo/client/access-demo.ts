import { accessNews, parseWay } from "./_access-demo";
import { find } from "./dom/find";

const section = find<HTMLElement>(document, ".access");
const news = find<HTMLElement>(section, ".demo-news");

find<HTMLElement>(section, ".ways").addEventListener("change", (event) => {
  if (event.target instanceof HTMLInputElement) news.textContent = accessNews(parseWay(event.target.value));
});
