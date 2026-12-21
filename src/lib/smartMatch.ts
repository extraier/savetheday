// Smart match: which vendors to suggest for a checklist task, and in
// what order. Plain rules, no AI model.
//
// Task categories come in three shapes:
//   - a top-level key            'photo_video'
//   - a namespaced sub-service   'venue.banquet_hall'
//   - a legacy flat key          'photography', 'deco', 'mua' (old tasks)
//
// Many imported vendors have no subcategory, or one that is not in the
// picker ('mua', 'bridal_wear'). So a sub-service task shows exact
// matches first, then same-category vendors with no (or an unknown)
// subcategory. Vendors filed under a different known sub-service stay
// out.

import { VENDOR_CATEGORIES } from './config';
import { budgetDistance, budgetFitTier } from './format';

// Old flat task keys → current category keys.
export const LEGACY_TASK_CATEGORY: Record<string, string | null> = {
  ceremony_venue: 'venue',
  banquet_venue: 'venue.banquet_hall',
  deco: 'floral_deco',
  lawyer: 'ceremony_staff.celebrant',
  photography: 'photo_video',
  mua: 'styling.bride_mua',
  bridesmaid_mua: 'styling.bride_mua',
  mc: 'ceremony_staff.mc',
  chaperone: 'ceremony_staff.chaperone',
  planner: 'officiant.planner',
  rings: 'accessories.rings',
  wedding_dress: 'styling.wedding_dress_rent',
  groom_suit: 'styling.western_tailor',
  bridal_party_attire: 'styling',
  parents_attire: 'styling',
  rituals: 'ceremony_goods.betrothal_gifts',
  photobooth: 'photo_video.photobooth',
  gifts: 'print_design.wedding_favours',
  transport: 'transport',
  invitation: 'print_design.invitation_card',
  honeymoon: 'honeymoon',
  other: null,
};

// Subcategory values found on imported vendor docs that mean the same
// as a picker sub-service.
const SUB_ALIASES: Record<string, string[]> = {
  bride_mua: ['mua'],
  wedding_dress_buy: ['bridal_wear'],
  wedding_dress_rent: ['bridal_wear'],
};

export interface MatchVendor {
  category?: string;
  subcategory?: string | null;
  tags?: string[];
  rating?: number;
  priceMin?: number;
  priceMax?: number | null;
  planTier?: string;
}

export function resolveTaskCategory(key: string | null | undefined): { top: string; sub: string | null } | null {
  if (!key) return null;
  let k: string | null = key;
  if (!k.includes('.') && !VENDOR_CATEGORIES[k] && k in LEGACY_TASK_CATEGORY) {
    k = LEGACY_TASK_CATEGORY[k];
  }
  if (!k) return null;
  const dot = k.indexOf('.');
  if (dot > 0) return { top: k.slice(0, dot), sub: k.slice(dot + 1) };
  return { top: k, sub: null };
}

function knownSubs(top: string): Set<string> {
  return new Set(Object.keys(VENDOR_CATEGORIES[top]?.subs || {}));
}

// 0 = exact sub-service, 1 = same category but sub unknown/blank, -1 = out.
function subRank(v: MatchVendor, top: string, sub: string | null): number {
  if (v.category !== top) return -1;
  if (!sub) return 0;
  const vs = v.subcategory || '';
  if (vs === sub || (SUB_ALIASES[sub] || []).includes(vs)) return 0;
  if (!vs) return 1;
  // A sub that is another picker option (or an alias of one) is a
  // different service: leave it out.
  const known = knownSubs(top);
  if (known.has(vs)) return -1;
  for (const [k, aliases] of Object.entries(SUB_ALIASES)) {
    if (known.has(k) && aliases.includes(vs)) return -1;
  }
  return 1;
}

export function matchVendorsForTask<T extends MatchVendor>(
  vendors: readonly T[],
  taskCategory: string | null | undefined,
  venue: string | null | undefined,
  budget: number | null | undefined,
): T[] {
  const cat = resolveTaskCategory(taskCategory);
  if (!cat) return [];
  const ranked = vendors
    // Smart match is part of Pro; 基本版 merchants stay in the directory.
    .filter((v) => v.planTier !== 'free')
    .map((v) => ({ v, r: subRank(v, cat.top, cat.sub) }))
    .filter((x) => x.r >= 0);

  const venueScore = (v: MatchVendor) =>
    venue && (v.tags || []).some((tag) => venue.includes(tag) || tag.includes(venue)) ? 1 : 0;

  ranked.sort((a, b) => {
    // 1. Exact sub-service before same-category fallbacks.
    if (a.r !== b.r) return a.r - b.r;
    // 2. Budget fit, then closeness to the budget.
    if (budget) {
      const tier = budgetFitTier(a.v, budget) - budgetFitTier(b.v, budget);
      if (tier !== 0) return tier;
      const dist = budgetDistance(a.v, budget) - budgetDistance(b.v, budget);
      if (dist !== 0 && Number.isFinite(dist)) return dist;
    }
    // 3. Venue experience.
    const vd = venueScore(b.v) - venueScore(a.v);
    if (vd !== 0) return vd;
    // 4. Rating.
    return (b.v.rating || 0) - (a.v.rating || 0);
  });
  return ranked.map((x) => x.v);
}
