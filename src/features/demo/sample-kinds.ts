export type SceneKind = "dusk" | "lights" | "sea" | "peaks" | "petals" | "balloons" | "candles" | "rooftops" | "bunting";
export type SamplePhoto = {
  id: string;
  guest: string;
  album: number | null;
  likes: number;
  starred: boolean;
  scene: SceneKind;
  colors: [string, string, string];
  portrait: boolean;
  people: number;
  comments: { guest_name: string; body: string }[];
};
export type SamplePhotos = [SamplePhoto, ...SamplePhoto[]];

export const SAMPLE_KINDS = ["wedding", "birthday", "race", "conference", "trip", "work", "street"] as const;
export type SampleKind = (typeof SAMPLE_KINDS)[number];

export type SampleContent = {
  label: string;
  name: string;
  daysAgo: number;
  note: string;
  gap: string;
  wrapper: "cobalt" | "plum" | "terracotta" | "forest" | "rose" | "ink";
  albums: { id: number; name: string }[];
  challenges: [string, string, string];
  likers: string[];
  firstTen: string[];
  lookers: [string, string, string];
  guestbook: { voice: string; notes: [{ guest: string; body: string }, { guest: string; body: string }] };
  photos: SamplePhotos;
};

export function parseSampleKind(value: string | null | undefined): SampleKind {
  return SAMPLE_KINDS.find((kind) => kind === value) ?? "wedding";
}

function sampleId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

export const SAMPLE_PHOTOS: SamplePhotos = [
  { id: sampleId(1), guest: "Priya", album: 1, likes: 12, starred: true, scene: "dusk", colors: ["#f6a35b", "#e0566b", "#3b1d4a"], portrait: false, people: 2, comments: [{ guest_name: "Nana Rose", body: "My favourite of the whole day" }, { guest_name: "Leo", body: "Frame this one!" }] },
  { id: sampleId(2), guest: "Sam", album: 2, likes: 8, starred: true, scene: "lights", colors: ["#1a1430", "#ffcf7a", "#ff8a5c"], portrait: false, people: 5, comments: [{ guest_name: "Jordan", body: "Best dance floor ever" }] },
  { id: sampleId(3), guest: "Jordan", album: null, likes: 3, starred: false, scene: "sea", colors: ["#8fd3f4", "#2a7fb8", "#f1d9a7"], portrait: false, people: 0, comments: [] },
  { id: sampleId(4), guest: "Nana Rose", album: 1, likes: 9, starred: false, scene: "petals", colors: ["#f7e4e8", "#e88aa0", "#ffffff"], portrait: true, people: 0, comments: [{ guest_name: "Priya", body: "So pretty" }] },
  { id: sampleId(5), guest: "Leo", album: null, likes: 2, starred: false, scene: "peaks", colors: ["#bcd7f2", "#4f6d8f", "#ffffff"], portrait: true, people: 0, comments: [] },
  { id: sampleId(6), guest: "Priya", album: 2, likes: 5, starred: false, scene: "lights", colors: ["#0f1a2e", "#9fd8ff", "#ffe9a8"], portrait: true, people: 3, comments: [] },
  { id: sampleId(7), guest: "Ana", album: null, likes: 1, starred: false, scene: "dusk", colors: ["#ffd9a0", "#f08a4b", "#2e4a3a"], portrait: false, people: 0, comments: [] },
  { id: sampleId(8), guest: "Sam", album: 1, likes: 4, starred: false, scene: "petals", colors: ["#e9f1e4", "#9cc59a", "#fdf3c4"], portrait: false, people: 0, comments: [] },
  { id: sampleId(9), guest: "Jordan", album: null, likes: 6, starred: true, scene: "sea", colors: ["#ffb38a", "#5a4a8a", "#d9b48f"], portrait: false, people: 2, comments: [{ guest_name: "Ana", body: "That sky!" }] },
  { id: sampleId(10), guest: "Leo", album: 2, likes: 2, starred: false, scene: "lights", colors: ["#20112a", "#ff9ecf", "#ffd27a"], portrait: false, people: 4, comments: [] },
  { id: sampleId(11), guest: "Nana Rose", album: 1, likes: 7, starred: false, scene: "dusk", colors: ["#fbc2a4", "#c45d7c", "#2a2340"], portrait: true, people: 2, comments: [] },
  { id: sampleId(12), guest: "Ana", album: null, likes: 0, starred: false, scene: "peaks", colors: ["#ffcfa8", "#7a5c7e", "#fff4e6"], portrait: false, people: 0, comments: [] },
  { id: sampleId(13), guest: "Priya", album: 2, likes: 3, starred: false, scene: "petals", colors: ["#fff1d6", "#f4b942", "#e85d4a"], portrait: true, people: 0, comments: [] },
  { id: sampleId(14), guest: "Sam", album: null, likes: 1, starred: false, scene: "sea", colors: ["#cbe9f7", "#3e9cc4", "#efe1c0"], portrait: true, people: 1, comments: [] },
  { id: sampleId(15), guest: "Jordan", album: 2, likes: 10, starred: false, scene: "lights", colors: ["#1c1020", "#ffb45c", "#fff0c2"], portrait: false, people: 6, comments: [{ guest_name: "Sam", body: "Who taught Theo to dance?" }, { guest_name: "Priya", body: "Nobody, clearly" }] },
];

const BIRTHDAY_PHOTOS: SamplePhotos = [
  { id: sampleId(101), guest: "Noor", album: 1, likes: 9, starred: true, scene: "candles", colors: ["#2a1420", "#f2b7c6", "#ffd27a"], portrait: false, people: 4, comments: [{ guest_name: "Cass", body: "Thirty candles is a fire risk" }, { guest_name: "Big Tom", body: "Worth it" }] },
  { id: sampleId(102), guest: "Eli", album: 2, likes: 6, starred: true, scene: "balloons", colors: ["#cfe6f5", "#e8604c", "#f6c344"], portrait: true, people: 0, comments: [{ guest_name: "Noor", body: "One of these is still on my ceiling" }] },
  { id: sampleId(103), guest: "Sam’s mum", album: 2, likes: 8, starred: false, scene: "bunting", colors: ["#dcebd2", "#7fae7a", "#e88aa0"], portrait: false, people: 5, comments: [] },
  { id: sampleId(104), guest: "Cass", album: null, likes: 4, starred: false, scene: "lights", colors: ["#171228", "#ff9ecf", "#8fd3f4"], portrait: false, people: 6, comments: [{ guest_name: "Eli", body: "The worm happened about here" }] },
  { id: sampleId(105), guest: "Big Tom", album: 2, likes: 3, starred: false, scene: "dusk", colors: ["#ffd6a5", "#f2866b", "#33402f"], portrait: false, people: 2, comments: [] },
  { id: sampleId(106), guest: "Noor", album: null, likes: 2, starred: false, scene: "petals", colors: ["#fdf1dc", "#f29e4c", "#5aa9a3"], portrait: true, people: 0, comments: [] },
  { id: sampleId(107), guest: "Eli", album: 2, likes: 5, starred: false, scene: "balloons", colors: ["#f7dfe3", "#5b6fc4", "#f29e4c"], portrait: false, people: 3, comments: [] },
  { id: sampleId(108), guest: "Sam’s mum", album: 1, likes: 7, starred: false, scene: "candles", colors: ["#3b2a1a", "#fff1d6", "#ffb45c"], portrait: true, people: 0, comments: [{ guest_name: "Big Tom", body: "Is there any left?" }] },
];

const TRIP_PHOTOS: SamplePhotos = [
  { id: sampleId(201), guest: "Marta", album: 1, likes: 8, starred: true, scene: "rooftops", colors: ["#ffe0b8", "#d9694a", "#f7ead7"], portrait: false, people: 0, comments: [{ guest_name: "Joe", body: "That’s our window, third from the left" }] },
  { id: sampleId(202), guest: "Joe", album: 2, likes: 5, starred: false, scene: "sea", colors: ["#9fdcec", "#1f87a8", "#f3deb3"], portrait: false, people: 3, comments: [{ guest_name: "Wren", body: "Coldest swim of my life" }] },
  { id: sampleId(203), guest: "Wren", album: 1, likes: 7, starred: true, scene: "rooftops", colors: ["#f8b195", "#8c4a5c", "#fbe3cf"], portrait: true, people: 0, comments: [] },
  { id: sampleId(204), guest: "Auntie Di", album: 2, likes: 6, starred: false, scene: "dusk", colors: ["#ffc98b", "#e5695a", "#3a2b4f"], portrait: false, people: 2, comments: [{ guest_name: "Marta", body: "We ran up four hundred steps for this" }] },
  { id: sampleId(205), guest: "Kofi", album: 1, likes: 3, starred: false, scene: "rooftops", colors: ["#c5e3f0", "#4f7f9f", "#ffffff"], portrait: false, people: 0, comments: [] },
  { id: sampleId(206), guest: "Marta", album: null, likes: 4, starred: false, scene: "lights", colors: ["#101a2c", "#ffc56b", "#ff8a5c"], portrait: true, people: 4, comments: [] },
  { id: sampleId(207), guest: "Joe", album: 2, likes: 2, starred: false, scene: "sea", colors: ["#ffd0a6", "#476a94", "#e2bd8c"], portrait: true, people: 1, comments: [] },
  { id: sampleId(208), guest: "Kofi", album: null, likes: 5, starred: false, scene: "peaks", colors: ["#d4e8ee", "#6f8f7c", "#f5f1e4"], portrait: false, people: 0, comments: [{ guest_name: "Auntie Di", body: "Whose idea was the hill" }] },
];

const WORK_PHOTOS: SamplePhotos = [
  { id: sampleId(301), guest: "Helen", album: 1, likes: 7, starred: true, scene: "balloons", colors: ["#f3e3c3", "#1f6b4a", "#e0a63a"], portrait: false, people: 5, comments: [{ guest_name: "Marcus", body: "The speech was only ten minutes" }, { guest_name: "Yuki", body: "Twelve" }] },
  { id: sampleId(302), guest: "Marcus", album: 1, likes: 5, starred: false, scene: "bunting", colors: ["#e4f0f7", "#8fb57c", "#f6c344"], portrait: false, people: 4, comments: [] },
  { id: sampleId(303), guest: "Yuki", album: null, likes: 4, starred: false, scene: "balloons", colors: ["#dcebe6", "#e2725b", "#f4c95d"], portrait: true, people: 0, comments: [{ guest_name: "Helen", body: "Meeting room 2 has never looked better" }] },
  { id: sampleId(304), guest: "Desk 4 Dave", album: 2, likes: 6, starred: true, scene: "lights", colors: ["#15201c", "#ffe08a", "#8ed3cc"], portrait: false, people: 6, comments: [{ guest_name: "Yuki", body: "Finance can really dance" }] },
  { id: sampleId(305), guest: "Helen", album: null, likes: 2, starred: false, scene: "rooftops", colors: ["#f7c9a0", "#b0705c", "#2a3550"], portrait: false, people: 2, comments: [] },
  { id: sampleId(306), guest: "Priti", album: null, likes: 3, starred: false, scene: "petals", colors: ["#eef3df", "#d7b23c", "#ffffff"], portrait: true, people: 0, comments: [] },
  { id: sampleId(307), guest: "Marcus", album: 2, likes: 5, starred: false, scene: "lights", colors: ["#1b1a33", "#f6b36b", "#e58fb1"], portrait: true, people: 3, comments: [] },
  { id: sampleId(308), guest: "Priti", album: 1, likes: 1, starred: false, scene: "candles", colors: ["#1e2a2a", "#e9d8b4", "#ffcf7a"], portrait: false, people: 3, comments: [] },
];

const RACE_PHOTOS: SamplePhotos = [
  { id: sampleId(401), guest: "Nadia", album: 1, likes: 9, starred: true, scene: "bunting", colors: ["#dceaf5", "#7f9aa8", "#f25f4c"], portrait: false, people: 6, comments: [{ guest_name: "Coach Bill", body: "Ninety seconds of calm" }, { guest_name: "Tunde", body: "I was already lost" }] },
  { id: sampleId(402), guest: "Tunde", album: 1, likes: 5, starred: false, scene: "rooftops", colors: ["#ffe3c2", "#c2335f", "#f6ead9"], portrait: true, people: 2, comments: [] },
  { id: sampleId(403), guest: "Iris", album: 1, likes: 6, starred: true, scene: "sea", colors: ["#cfe3ee", "#3f6f8c", "#d8dde0"], portrait: false, people: 1, comments: [{ guest_name: "Nadia", body: "Straight through it. Of course" }] },
  { id: sampleId(404), guest: "Coach Bill", album: 2, likes: 8, starred: false, scene: "balloons", colors: ["#e6eefb", "#2f5fb3", "#e8b53c"], portrait: false, people: 0, comments: [{ guest_name: "Iris", body: "Mine is on the fridge" }] },
  { id: sampleId(405), guest: "Iris’s dad", album: null, likes: 4, starred: false, scene: "bunting", colors: ["#e8f3dc", "#6fa05c", "#ffffff"], portrait: true, people: 5, comments: [] },
  { id: sampleId(406), guest: "Nadia", album: 1, likes: 3, starred: false, scene: "lights", colors: ["#14181f", "#ffc94d", "#f5efe0"], portrait: false, people: 6, comments: [] },
  { id: sampleId(407), guest: "Tunde", album: 1, likes: 2, starred: false, scene: "dusk", colors: ["#ffcf9e", "#d95f5f", "#2c3346"], portrait: true, people: 3, comments: [] },
  { id: sampleId(408), guest: "Coach Bill", album: 2, likes: 5, starred: false, scene: "petals", colors: ["#e3f2ee", "#4fa39a", "#f3c04b"], portrait: true, people: 0, comments: [{ guest_name: "Tunde", body: "Worth all ten kilometres" }] },
];

const CONFERENCE_PHOTOS: SamplePhotos = [
  { id: sampleId(501), guest: "Amara", album: 1, likes: 7, starred: true, scene: "lights", colors: ["#12203a", "#7fb2ff", "#f2f5ff"], portrait: false, people: 6, comments: [{ guest_name: "Jules", body: "Row two, best seat in the house" }] },
  { id: sampleId(502), guest: "Jules", album: null, likes: 3, starred: false, scene: "petals", colors: ["#f3ebe0", "#8a6a4f", "#ffffff"], portrait: false, people: 0, comments: [] },
  { id: sampleId(503), guest: "Front desk", album: null, likes: 2, starred: false, scene: "balloons", colors: ["#e4e9f2", "#2b4c8c", "#d9a441"], portrait: false, people: 0, comments: [] },
  { id: sampleId(504), guest: "Amara", album: 1, likes: 5, starred: true, scene: "dusk", colors: ["#c7d3ea", "#54628f", "#1d2233"], portrait: false, people: 1, comments: [{ guest_name: "Lena", body: "Nobody ever asks the first question" }] },
  { id: sampleId(505), guest: "Lena", album: 1, likes: 6, starred: false, scene: "lights", colors: ["#0f1a24", "#66d1c4", "#ffe2a0"], portrait: false, people: 6, comments: [] },
  { id: sampleId(506), guest: "Viktor", album: 2, likes: 4, starred: false, scene: "petals", colors: ["#fff6d6", "#f2a03d", "#5b8def"], portrait: false, people: 0, comments: [{ guest_name: "Amara", body: "We still have the orange ones" }] },
  { id: sampleId(507), guest: "Jules", album: null, likes: 5, starred: false, scene: "lights", colors: ["#231626", "#ffb27a", "#f7e6c8"], portrait: false, people: 4, comments: [{ guest_name: "Viktor", body: "The best session of the day" }] },
  { id: sampleId(508), guest: "Lena", album: 2, likes: 1, starred: false, scene: "rooftops", colors: ["#e6edf3", "#5f7688", "#ffffff"], portrait: false, people: 1, comments: [] },
];

const STREET_PHOTOS: SamplePhotos = [
  { id: sampleId(601), guest: "Mo", album: 1, likes: 9, starred: true, scene: "bunting", colors: ["#cfe8f7", "#7d9c6b", "#e2574c"], portrait: false, people: 6, comments: [{ guest_name: "Sheila at 12", body: "That took four ladders" }] },
  { id: sampleId(602), guest: "Sheila at 12", album: 2, likes: 6, starred: false, scene: "bunting", colors: ["#fbeecb", "#b9855a", "#3f8f8a"], portrait: true, people: 5, comments: [] },
  { id: sampleId(603), guest: "The Okafors", album: 2, likes: 8, starred: true, scene: "candles", colors: ["#3a2416", "#f4c95d", "#ffdf9e"], portrait: false, people: 3, comments: [{ guest_name: "Mo", body: "Seconds were had" }] },
  { id: sampleId(604), guest: "Jess", album: null, likes: 5, starred: false, scene: "lights", colors: ["#1a1726", "#ff9f6b", "#ffd9a0"], portrait: true, people: 6, comments: [] },
  { id: sampleId(605), guest: "Mo", album: 1, likes: 3, starred: false, scene: "rooftops", colors: ["#f9c98f", "#8b4a3c", "#ffe9c4"], portrait: false, people: 4, comments: [] },
  { id: sampleId(606), guest: "Jess", album: null, likes: 4, starred: false, scene: "lights", colors: ["#0e1b24", "#ffd166", "#ef8fa8"], portrait: false, people: 3, comments: [{ guest_name: "The Okafors", body: "We left them up till August" }] },
  { id: sampleId(607), guest: "Old Mr Finch", album: 1, likes: 7, starred: false, scene: "balloons", colors: ["#d3ecf5", "#e2574c", "#f2c14e"], portrait: true, people: 0, comments: [] },
  { id: sampleId(608), guest: "Sheila at 12", album: null, likes: 2, starred: false, scene: "dusk", colors: ["#ffdba6", "#ee8a5f", "#3c3a2c"], portrait: false, people: 5, comments: [] },
];

export const SAMPLES: Record<SampleKind, SampleContent> = {
  wedding: {
    label: "Wedding",
    name: "Maya & Theo’s wedding",
    daysAgo: 2,
    note: "So glad you’re here. Add everything you catch, even the blurry ones.",
    gap: "The rings are one short.",
    wrapper: "cobalt",
    albums: [{ id: 1, name: "Ceremony" }, { id: 2, name: "Party" }],
    challenges: ["The first dance", "Happy tears", "The oldest and youngest guest"],
    likers: ["Nana Rose", "Leo", "Sam", "Jordan", "Ana", "Priya", "Maya", "Theo", "Uncle Dev", "Kira", "Tomás", "Bea", "Felix"],
    firstTen: ["Priya", "Sam", "Jordan", "Rose", "Leo", "Ana", "Dev", "Kira", "Tomás", "Bea"],
    lookers: ["Auntie Jo", "Pam", "the DJ"],
    guestbook: { voice: "Sam", notes: [{ guest: "Nana Rose", body: "Dance floor at 80. Still got it." }, { guest: "Priya", body: "So happy for you two!" }] },
    photos: SAMPLE_PHOTOS,
  },
  birthday: {
    label: "Birthday",
    name: "Sam turns 30",
    daysAgo: 1,
    note: "Thirty, somehow. Add your photos, flattering or not.",
    gap: "One candle to go.",
    wrapper: "plum",
    albums: [{ id: 1, name: "The cake" }, { id: 2, name: "Garden" }],
    challenges: ["Sam mid-laugh", "The cake before it’s gone", "The worst dancing"],
    likers: ["Noor", "Eli", "Cass", "Sam’s mum", "Big Tom", "Sam", "Auntie Jo", "Ravi", "Next-door Pam"],
    firstTen: ["Noor", "Eli", "Cass", "Tom", "Ravi", "Jo", "Luca", "Mina", "Gus", "Tess"],
    lookers: ["Next-door Pam", "Grandad", "the DJ"],
    guestbook: { voice: "Eli", notes: [{ guest: "Big Tom", body: "Thirty looks good on you. Mostly." }, { guest: "Noor", body: "Worth every candle." }] },
    photos: BIRTHDAY_PHOTOS,
  },
  trip: {
    label: "Trip",
    name: "Lisbon trip",
    daysAgo: 4,
    note: "Four days, five of us, one very long lunch. Put them all here.",
    gap: "The last stop is yours.",
    wrapper: "terracotta",
    albums: [{ id: 1, name: "Old town" }, { id: 2, name: "By the water" }],
    challenges: ["The best breakfast", "A tram going uphill", "All five of us at once"],
    likers: ["Marta", "Joe", "Wren", "Auntie Di", "Kofi", "Joe’s mum", "Little Ana", "Grandpa Lou"],
    firstTen: ["Marta", "Joe", "Wren", "Di", "Kofi", "Ana", "Lou", "Inês", "Rui", "Bo"],
    lookers: ["Joe’s mum", "Gran", "the neighbours"],
    guestbook: { voice: "Kofi", notes: [{ guest: "Auntie Di", body: "Four hundred steps. I’d do it again." }, { guest: "Wren", body: "Same time next year?" }] },
    photos: TRIP_PHOTOS,
  },
  work: {
    label: "Work",
    name: "Office party",
    daysAgo: 3,
    note: "No slides tonight. Just add your photos.",
    gap: "The mirror ball is one short.",
    wrapper: "forest",
    albums: [{ id: 1, name: "Food and drinks" }, { id: 2, name: "Dance floor" }],
    challenges: ["The boss, dancing", "Someone who never leaves their desk", "Your whole team"],
    likers: ["Helen", "Marcus", "Yuki", "Desk 4 Dave", "Priti", "Reception", "The new starter"],
    firstTen: ["Helen", "Marcus", "Yuki", "Dave", "Priti", "Omar", "Beth", "Sunil", "Kate", "Jon"],
    lookers: ["Finance", "Reception", "the boss"],
    guestbook: { voice: "Marcus", notes: [{ guest: "Desk 4 Dave", body: "The cake lasted four minutes." }, { guest: "Priti", body: "Best Thursday in ages." }] },
    photos: WORK_PHOTOS,
  },
  race: {
    label: "Race",
    name: "Harbour 10K",
    daysAgo: 1,
    note: "You ran it or you shouted. Either way, add your photos.",
    gap: "One short at the finish line.",
    wrapper: "rose",
    albums: [{ id: 1, name: "The course" }, { id: 2, name: "The finish" }],
    challenges: ["A muddy shoe", "The loudest supporter", "Someone’s last ten metres"],
    likers: ["Nadia", "Tunde", "Iris", "Coach Bill", "Iris’s dad", "Marshal Sue", "Bib 214", "Ola", "Gwen"],
    firstTen: ["Nadia", "Tunde", "Iris", "Bill", "Sue", "Ola", "Gwen", "Raj", "Pete", "Mei"],
    lookers: ["Iris’s dad", "two marshals", "the dog"],
    guestbook: { voice: "Tunde", notes: [{ guest: "Coach Bill", body: "Nobody walked. I was watching." }, { guest: "Nadia", body: "Same again next year?" }] },
    photos: RACE_PHOTOS,
  },
  conference: {
    label: "Conference",
    name: "Spring conference",
    daysAgo: 2,
    note: "Slides, people, coffee. Add whatever you caught.",
    gap: "One seat left, front row.",
    wrapper: "ink",
    albums: [{ id: 1, name: "Talks" }, { id: 2, name: "Workshops" }],
    challenges: ["The best slide", "Someone you just met", "The longest coffee queue"],
    likers: ["Amara", "Jules", "Lena", "Viktor", "Front desk", "Table nine", "The AV team"],
    firstTen: ["Amara", "Jules", "Lena", "Viktor", "Priya", "Sam", "Noor", "Ben", "Yuki", "Cleo"],
    lookers: ["The AV team", "Front desk", "the caterers"],
    guestbook: { voice: "Lena", notes: [{ guest: "Viktor", body: "I came for one talk and stayed for nine." }, { guest: "Amara", body: "See you all in the spring." }] },
    photos: CONFERENCE_PHOTOS,
  },
  street: {
    label: "Street party",
    name: "Mill Lane street party",
    daysAgo: 3,
    note: "Every house, every dish, every dog. Put them all here.",
    gap: "One flag short.",
    wrapper: "cobalt",
    albums: [{ id: 1, name: "The lane" }, { id: 2, name: "Food" }],
    challenges: ["A neighbour you’d never met", "The whole table", "The best dish"],
    likers: ["Mo", "Sheila at 12", "The Okafors", "Jess", "Old Mr Finch", "Number 9", "The twins", "Auntie Bev", "Kit"],
    firstTen: ["Mo", "Sheila", "Ada", "Jess", "Finch", "Bev", "Kit", "Lou", "Emeka", "Dot"],
    lookers: ["Number 9", "the twins", "the postman"],
    guestbook: { voice: "Jess", notes: [{ guest: "Old Mr Finch", body: "First one since 1977. Better food." }, { guest: "Mo", body: "Leave the tables out, I say." }] },
    photos: STREET_PHOTOS,
  },
};
