// "1 photo", "1,200 photos", "5 new photos".
export function countedPhotos(count: number, kind = ""): string {
  const words = [count.toLocaleString("en"), kind, count === 1 ? "photo" : "photos"];
  return words.filter((word) => word !== "").join(" ");
}
