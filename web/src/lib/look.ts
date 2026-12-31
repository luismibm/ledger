export type Tone = {
  color: string;
  background: string;
};

const rules: { test: RegExp; tone: Tone; icon: string }[] = [
  { test: /(restaur|cena|dining|bar)/i, tone: { color: "var(--cat-clay)", background: "var(--cat-clay-soft)" }, icon: "dining" },
  { test: /(super|grocer|compra|mercad)/i, tone: { color: "var(--cat-clay)", background: "var(--cat-clay-soft)" }, icon: "cart" },
  { test: /(cafe)/i, tone: { color: "var(--cat-clay)", background: "var(--cat-clay-soft)" }, icon: "cafe" },
  { test: /(alcohol|cerve)/i, tone: { color: "var(--cat-clay)", background: "var(--cat-clay-soft)" }, icon: "alcohol" },
  { test: /(transport|transit|viaje)/i, tone: { color: "var(--cat-blue)", background: "var(--cat-blue-soft)" }, icon: "car" },
  { test: /(suscrip)/i, tone: { color: "var(--cat-blue)", background: "var(--cat-blue-soft)" }, icon: "repeat" },
  { test: /(ropa)/i, tone: { color: "var(--cat-plum)", background: "var(--cat-plum-soft)" }, icon: "shirt" },
  { test: /(regalo|gift)/i, tone: { color: "var(--cat-plum)", background: "var(--cat-plum-soft)" }, icon: "gift" },
  { test: /(cuidado)/i, tone: { color: "var(--cat-plum)", background: "var(--cat-plum-soft)" }, icon: "care" },
  { test: /(caprich|ocio|concierto)/i, tone: { color: "var(--cat-ochre)", background: "var(--cat-ochre-soft)" }, icon: "spark" },
  { test: /(libro)/i, tone: { color: "var(--cat-ochre)", background: "var(--cat-ochre-soft)" }, icon: "book" },
  { test: /(deporte)/i, tone: { color: "var(--cat-sage)", background: "var(--cat-sage-soft)" }, icon: "sport" },
  { test: /(salud)/i, tone: { color: "var(--cat-sage)", background: "var(--cat-sage-soft)" }, icon: "health" },
  { test: /(nomin|salary|ingreso)/i, tone: { color: "var(--income)", background: "var(--income-soft)" }, icon: "income" },
];

export function categoryLook(name: string): Tone & { icon: string } {
  const match = rules.find((rule) => rule.test.test(name));
  return match
    ? { ...match.tone, icon: match.icon }
    : { color: "var(--cat-stone)", background: "var(--cat-stone-soft)", icon: "other" };
}

export function groupLook(group: "liquidez" | "objetivos" | "inversiones" | "deudas"): Tone {
  if (group === "objetivos") return { color: "var(--obj)", background: "var(--obj-soft)" };
  if (group === "inversiones") return { color: "var(--inv)", background: "var(--inv-soft)" };
  if (group === "deudas") return { color: "var(--deb)", background: "var(--deb-soft)" };
  return { color: "var(--liq)", background: "var(--liq-soft)" };
}
