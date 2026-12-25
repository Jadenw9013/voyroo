import { addDays, isDate, weekday } from "./time";

// An airport is never assigned the browser's time zone. Unlisted endpoints
// remain editable and require review, even if only one endpoint is known.
const airportGroups: Record<string, string> = {
  "America/Los_Angeles": "SEA LAX ONT BUR SFO SJC OAK SAN PDX LAS SMF",
  "America/New_York": "JFK LGA EWR BOS ATL MIA PHL DCA IAD BWI DTW CLT MCO FLL",
  "America/Chicago": "ORD MDW DFW IAH DAL AUS MSP BNA", "America/Denver": "DEN SLC",
  "America/Phoenix": "PHX", "Pacific/Honolulu": "HNL", "America/Anchorage": "ANC",
  "America/Toronto": "YYZ YUL YOW", "America/Vancouver": "YVR", "America/Edmonton": "YYC YEG",
  "America/Mexico_City": "MEX GDL OAX", "America/Cancun": "CUN", "America/Guatemala": "GUA",
  "America/Bogota": "BOG", "America/Sao_Paulo": "GRU GIG", "America/Lima": "LIM",
  "Europe/London": "LHR LGW LCY MAN EDI STN LTN", "Europe/Dublin": "DUB", "Europe/Paris": "CDG ORY NCE",
  "Europe/Amsterdam": "AMS", "Europe/Berlin": "FRA MUC BER", "Europe/Zurich": "ZRH GVA",
  "Europe/Rome": "FCO MXP VCE", "Europe/Madrid": "MAD BCN", "Europe/Lisbon": "LIS OPO",
  "Europe/Istanbul": "IST SAW", "Europe/Athens": "ATH", "Europe/Copenhagen": "CPH",
  "Asia/Shanghai": "PEK PKX CKG CTU TFU PVG SHA CAN SZX XIY CGO HGH KMG WUH XMN NKG",
  "Asia/Hong_Kong": "HKG", "Asia/Taipei": "TPE TSA KHH", "Asia/Tokyo": "HND NRT KIX ITM NGO CTS FUK",
  "Asia/Seoul": "ICN GMP PUS", "Asia/Bangkok": "BKK KBV DMK HKT CNX USM", "Asia/Singapore": "SIN",
  "Asia/Ho_Chi_Minh": "SGN HAN DAD", "Asia/Manila": "MNL CEB", "Asia/Kuala_Lumpur": "KUL",
  "Asia/Jakarta": "CGK", "Asia/Makassar": "DPS", "Asia/Dubai": "DXB AUH", "Asia/Qatar": "DOH",
  "Asia/Kolkata": "DEL BOM BLR HYD MAA", "Australia/Sydney": "SYD", "Australia/Melbourne": "MEL",
  "Australia/Perth": "PER", "Australia/Brisbane": "BNE", "Pacific/Auckland": "AKL CHC WLG",
};
const airports = new Map(Object.entries(airportGroups).flatMap(([zone, list]) => list.split(" ").map(code => [code, zone] as const)));
export const importAirportZone = (code: string) => airports.get(code.toUpperCase());

const regions: [RegExp, string, string][] = [
  [/\b(china|beijing|shanghai|chongqing|cny)\b/i, "Asia/Shanghai", "CNY"],
  [/\b(japan|tokyo|kyoto|osaka|jpy)\b/i, "Asia/Tokyo", "JPY"],
  [/\b(thailand|krabi|bangkok|thb)\b/i, "Asia/Bangkok", "THB"],
  [/\b(guatemala|antigua|gtq)\b/i, "America/Guatemala", "GTQ"],
  [/\b(mexico|oaxaca|mxn)\b/i, "America/Mexico_City", "MXN"],
  [/\b(france|paris)\b/i, "Europe/Paris", "EUR"], [/\b(italy|rome|venice)\b/i, "Europe/Rome", "EUR"],
  [/\b(spain|madrid|barcelona)\b/i, "Europe/Madrid", "EUR"], [/\b(portugal|lisbon)\b/i, "Europe/Lisbon", "EUR"],
  [/\b(london|england|scotland|uk)\b/i, "Europe/London", "GBP"], [/\b(hong kong|hkd)\b/i, "Asia/Hong_Kong", "HKD"],
  [/\b(seattle|los angeles|california)\b/i, "America/Los_Angeles", "USD"], [/\b(new york|boston)\b/i, "America/New_York", "USD"],
];
export function importRegion(text: string) {
  const match = regions.find(([pattern]) => pattern.test(text));
  return match ? { tz: match[1], currency: match[2] } : null;
}
const monthNames = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const month = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
const dateRE = new RegExp(String.raw`\b(?:(\d{4}-\d{2}-\d{2})(?:\s*(?:[-–—]|to)\s*(\d{4}-\d{2}-\d{2}))?|(${month})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*(?:[-–—]|to)\s*(?:(${month})\.?\s+)?(\d{1,2})(?:st|nd|rd|th)?)?(?:,?\s+(20\d{2}))?)\b`, "gi");
const mm = (value: string) => String(monthNames.indexOf(value.toLowerCase().slice(0, 3)) + 1).padStart(2, "0");
export function extractPlanDates(line: string, base: string) {
  return Array.from(line.matchAll(dateRE), match => {
    const [text, iso, until, month, day, endMonth, lastDay, year] = match;
    const from = iso ?? `${year || base.slice(0, 4)}-${mm(month)}-${day.padStart(2, "0")}`;
    const to = until ?? (lastDay ? `${Number(from.slice(0, 4)) + (endMonth && mm(endMonth) < mm(month) ? 1 : 0)}-${mm(endMonth || month)}-${lastDay.padStart(2, "0")}` : "");
    return { text, from, to, index: match.index };
  });
}
const weekdayName = /^(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/i;
export function dateHeading(line: string, base: string, previous?: string) {
  const [prefix, ...suffix] = line.split(/\s+[–—-]\s+|:\s+(?!\d)/);
  const city = suffix.join(" – ").trim();
  const numbered = prefix.match(/^day\s+(\d{1,3})\b/i);
  const dates = extractPlanDates(prefix, base);
  if (numbered && +numbered[1] > 0 && !dates.length) return { dates: [addDays(base, +numbered[1] - 1)], city };
  if (dates.length && (numbered || weekdayName.test(prefix) || line.startsWith(dates[0].text))) {
    let rest = prefix;
    for (const date of dates) rest = rest.replace(date.text, "");
    if (!rest.replace(/\b(day\s+\d+|and|mon\w*|tue\w*|wed\w*|thu\w*|fri\w*|sat\w*|sun\w*)\b|[,.:&/\s-]/gi, "")) {
      return { dates: dates.flatMap(({ from, to }) => {
        if (!isDate(from) || !isDate(to) || to < from) return [from];
        const list = [from];
        while (list.at(-1)! < to && list.length < 366) list.push(addDays(list.at(-1)!, 1));
        return list;
      }), city };
    }
  }
  if (prefix.match(weekdayName)?.[0].length === prefix.length) {
    const start = previous && isDate(previous) ? previous : base;
    const date = Array.from({ length: 7 }, (_, i) => addDays(start, i)).find(date => weekday(date).toLowerCase() === prefix.slice(0, 3).toLowerCase());
    if (date) return { dates: [date], city };
  }
  return null;
}
