/** Adapte une saisie de calcul « à la française » à la syntaxe de mathjs. */

const UNITS: Record<string, string> = {
  seconde: "second",
  secondes: "seconds",
  heure: "hour",
  heures: "hours",
  jour: "day",
  jours: "days",
  semaine: "week",
  semaines: "weeks",
  mois: "months",
  an: "year",
  ans: "years",
  année: "year",
  années: "years",
  mètre: "m",
  mètres: "m",
  kilomètre: "km",
  kilomètres: "km",
  centimètre: "cm",
  centimètres: "cm",
  pouce: "inch",
  pouces: "inch",
  pied: "ft",
  pieds: "ft",
  gramme: "g",
  grammes: "g",
  kilo: "kg",
  kilos: "kg",
  tonne: "tonne",
  tonnes: "tonne",
  litre: "L",
  litres: "L",
  octet: "byte",
  octets: "bytes",
  Ko: "kB",
  Mo: "MB",
  Go: "GB",
  To: "TB",
};

// Mots entiers, les plus longs d'abord ; sensible à la casse (Mo ≠ mo).
const WORDS = Object.keys(UNITS).sort((a, b) => b.length - a.length);
const UNIT_RE = new RegExp(`(?<![\\p{L}])(${WORDS.join("|")})(?![\\p{L}])`, "gu");

export function toMathjs(input: string): string {
  return input
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/;/g, ",")
    .replace(/\s+en\s+/gu, " to ")
    .replace(/°C(?![\p{L}])/gu, "degC")
    .replace(/°F(?![\p{L}])/gu, "degF")
    .replace(UNIT_RE, (w) => UNITS[w]);
}
