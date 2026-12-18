export type SampleScene = {
  name: string;
  date: string;
  fill: string;
  page: string;
  qr: string;
  photos: string;
  photoCount: number;
  sender: string;
  toSend: string[];
};

export type SampleScenes = Record<string, SampleScene>;
