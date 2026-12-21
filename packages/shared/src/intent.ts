export const unsafePattern =
  /\b(send (me )?nudes?|give me your password|send me your otp|double your money|i will hurt you|free crypto|kill you|free nitro|buy cocaine|sex tape|send explicit photos)\b|https?:\/\/|www\./i;
const scenes: Record<string, string> = {
  football: "FOOTBALL_STADIUM",
  soccer: "FOOTBALL_STADIUM",
  movie: "CINEMA",
  cinema: "CINEMA",
  home: "HOUSE",
  house: "HOUSE",
  school: "SCHOOL",
  airport: "AIRPORT",
  plane: "AIRPLANE",
  airplane: "AIRPLANE",
  cruise: "CRUISE_SHIP",
  beach: "BEACH",
  "water park": "WATER_PARK",
  restaurant: "RESTAURANT",
  mall: "SHOPPING_MALL",
  office: "OFFICE",
  garden: "GARDEN",
  city: "CITY_STREET",
  arena: "GAMING_ARENA",
};
const aliases: Record<string, string> = {
  ...scenes,
  stadium: "FOOTBALL_STADIUM",
  futbol: "FOOTBALL_STADIUM",
  fútbol: "FOOTBALL_STADIUM",
  "فٹ بال": "FOOTBALL_STADIUM",
  فٹبال: "FOOTBALL_STADIUM",
  cine: "CINEMA",
  película: "CINEMA",
  film: "CINEMA",
  فلم: "CINEMA",
  سینما: "CINEMA",
  playa: "BEACH",
  ساحل: "BEACH",
  school: "SCHOOL",
  escuela: "SCHOOL",
  سکول: "SCHOOL",
  اسکول: "SCHOOL",
  aeropuerto: "AIRPORT",
  avión: "AIRPLANE",
  crucero: "CRUISE_SHIP",
  "parque acuático": "WATER_PARK",
  restaurante: "RESTAURANT",
  casa: "HOUSE",
  ghar: "HOUSE",
  گھر: "HOUSE",
  oficina: "OFFICE",
  jardín: "GARDEN",
  باغ: "GARDEN",
  ciudad: "CITY_STREET",
  "centro comercial": "SHOPPING_MALL",
};
const names = Object.entries(aliases).map(([word, scene]) => ({
  scene,
  match: new RegExp(
    "(?:^|[^\\p{L}\\p{N}])" + word + "s?(?=$|[^\\p{L}\\p{N}])",
    "u",
  ),
}));
const avoid =
  /\b(no|nor|not|never|later|tomorrow|yesterday|was|were|watched|last week|maybe|instead|unless|without|avoid|forgot|said|says|talk about|discuss|remember|wish|if|why|when|don't|dont|can't|cannot|won't|shouldn't|wouldn't|didn't|isn't|aren't|ayer|mañana|nunca|quizás|nahi|nahin|mat|kal)\b|نہیں|مت |کل |["“”]/u;
const request =
  /^(?:please )?(?:let's|lets|take us to|switch to|go to|join me|play now|start a|vamos a|vayamos|juguemos|chalo|aao)\b|^(چلو|آؤ) /u;
const affirmation =
  /^(?:yes|sure|ok|okay|let's go|let's play|let's do it|sí|vale|haan|han|جی|ہاں)[.! ۔]*$/u;
const question =
  /\b(play|go|visit|watch|shall|want|vamos|jugamos|khelein|chalein)\b|کھیلیں|چلیں/u;
function destination(line: string) {
  const matches = new Set(
    names.filter((x) => x.match.test(line)).map((x) => x.scene),
  );
  return matches.size === 1 ? [...matches][0] : undefined;
}
export function suggest(history: string[]) {
  const recent = history
    .slice(-4)
    .map((v) =>
      v
        .normalize("NFKC")
        .toLowerCase()
        .replaceAll("’", "'")
        .replace(/\s+/g, " ")
        .trim(),
    );
  const last = recent.pop() || "";
  if (!last || avoid.test(last) || /[?؟]/.test(last)) return;
  if (affirmation.test(last)) {
    const prev = recent.pop() || "";
    return !avoid.test(prev) && question.test(prev)
      ? destination(prev)
      : undefined;
  }
  if (request.test(last)) return destination(last);
}
