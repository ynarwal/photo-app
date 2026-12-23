import { photoAt } from "../features/demo";
import { landingSample } from "./landing-demo";

// Made-up companies: no real one can own a .example address.
const LOOKS = [
  { id: "harbour", name: "Harbour Hall", site: "photos.harbourhall.example", fill: "#0f4c5c", ink: "#ffffff", round: "6px" },
  { id: "northside", name: "Northside Events", site: "photos.northside.example", fill: "#7a1f3d", ink: "#ffffff", round: "0px" },
  { id: "field", name: "Field Day", site: "photos.fieldday.example", fill: "#f2c230", ink: "#1c1c1c", round: "22px" },
];
const WORK_PHOTOS = [0, 1, 2, 3, 4, 5, 6, 7];

const wornLooks = LOOKS.map(({ id, fill, ink, round }) => {
  const picked = `.company:has(input[value="${id}"]:checked)`;
  return `${picked} .company-phone { --fill: ${fill}; --ink: ${ink}; --round: ${round}; }
${picked} .worn.of-${id} { display: block; }`;
}).join("\n");

export const COMPANY_DEMO_CSS = `
.company-phone { position: relative; box-sizing: border-box; width: min(100%, 330px); margin: 0 auto; padding: 10px; border-radius: 44px; background: #151515; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.12), 0 30px 60px -20px rgb(0 0 0 / 0.4); overflow: hidden; }
.company-phone p { margin: 0; }
.company-phone .worn { display: none; }
.company-phone .address { padding: 12px 8px 10px; border-radius: 34px 34px 0 0; background: #efefef; color: #333333; font: 500 13px/1.2 var(--font); text-align: center; }
.company-phone .top { padding: 18px; background: var(--fill); color: var(--ink); }
.company-phone .worn b { font: 600 14px/1.3 var(--font); }
.company-phone .event { margin-top: 14px; font: 300 38px/1 var(--font-display); }
.company-phone .how-many { margin-top: 6px; font: 400 14px/1.3 var(--font); }
.company-phone .tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2px; padding: 2px 0 0; border-radius: 0 0 34px 34px; background: #ffffff; overflow: hidden; }
.company-phone .tiles img { display: block; width: 100%; aspect-ratio: 1 / 1.15; object-fit: cover; }
.company-phone .add { position: absolute; bottom: 30px; left: 50%; padding: 16px 26px; border-radius: var(--round); background: var(--fill); color: var(--ink); font: 600 16px/1 var(--font); white-space: nowrap; box-shadow: 0 6px 18px rgb(0 0 0 / 0.35); transform: translateX(-50%); }
@media (prefers-reduced-motion: no-preference) { .company-phone :is(.top, .add) { transition: background var(--dur-slow) var(--ease), color var(--dur-slow) var(--ease), border-radius var(--dur-slow) var(--ease); } }
${wornLooks}
`;

export function CompanyLooks({ legend }: { legend: string }) {
  return (
    <fieldset class="looks">
      <legend>{legend}</legend>
      {LOOKS.map(({ id, name, fill }, i) => (
        <label>
          <input type="radio" name="look" value={id} checked={i === 0} autocomplete="off" />
          <i style={`background: ${fill}`}></i>
          {name}
        </label>
      ))}
    </fieldset>
  );
}

export function CompanyPhone() {
  const tiles = [...WORK_PHOTOS.map((photo) => photoAt(landingSample("work"), `${photo}/thumb`)), photoAt(landingSample("street"), "1/thumb")];
  return (
    <div class="company-phone">
      <p class="address">
        {LOOKS.map(({ id, site }) => (
          <span class={`worn of-${id}`}>{site}</span>
        ))}
      </p>
      <div class="top">
        <p>
          {LOOKS.map(({ id, name }) => (
            <span class={`worn of-${id}`}>
              <b>{name}</b>
            </span>
          ))}
        </p>
        <p class="event">Summer party</p>
        <p class="how-many">148 photos</p>
      </div>
      <div class="tiles">
        {tiles.map((src) => (
          <img src={src} alt="" loading="lazy" />
        ))}
      </div>
      <span class="add" aria-hidden="true">
        Add photos
      </span>
    </div>
  );
}
