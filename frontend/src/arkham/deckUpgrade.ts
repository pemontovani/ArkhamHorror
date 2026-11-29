// What applying a new decklist to a campaign deck would change, and roughly what
// it costs in experience.
//
// The XP figure is an ESTIMATE shown to the player before they confirm. The
// server charges nothing and validates none of it, so this deliberately covers
// only the costs printed on the cards themselves (level, Exceptional, Myriad,
// customization boxes) and says so for everything else -- see `xpModifierCards`.
//
// Pure on purpose (no imports), so the tests can load it on its own.

export type UpgradeCardInfo = {
  // The untranslated title: upgrades are matched by name.
  title: string
  subtitle: string | null
  level: number | null
  exceptional: boolean
  myriad: boolean
  // Weaknesses, signatures and campaign cards are never bought.
  free: boolean
}

export type CardInfoLookup = (code: string) => UpgradeCardInfo | null

export type CampaignDeckCard = {
  cardCode: string
  customizations?: [number, [number, unknown]][]
}

export type IncomingDecklist = {
  slots: Record<string, number>
  meta?: string | Record<string, unknown> | null
}

export type UpgradeReason = 'new' | 'upgrade' | 'reprint' | 'free' | 'myriad' | 'unknown'

export type AddedLine = {
  code: string
  count: number
  reason: UpgradeReason
  // For the whole line. Null when the card is unknown and cannot be priced.
  cost: number | null
  // The card this one upgrades or reprints.
  from: string | null
}

export type RemovedLine = { code: string; count: number }

export type CustomizationLine = { code: string; added: number; removed: number; cost: number }

export type DeckUpgradeDiff = {
  added: AddedLine[]
  removed: RemovedLine[]
  customizations: CustomizationLine[]
  totalXp: number
  // Some card could not be priced, so the total is a lower bound.
  hasUnknownCost: boolean
  // No card comes in and no customization changes. Removals alone do not count:
  // that is what a deck pulled before its XP was spent can look like (#5257).
  changesNothing: boolean
}

const RANDOM_BASIC_WEAKNESS = '01000'

// Cards that change what other cards cost. Their discounts are not applied.
const XP_MODIFIER_TITLES = new Set([
  'Adaptable',
  'Arcane Research',
  'Down the Rabbit Hole',
  'Shrewd Analysis',
  'Déjà Vu',
])

const bare = (code: string) => code.replace(/^c/, '')

export function customizationCheckmarks(value: string): Map<number, number> {
  const result = new Map<number, number>()
  for (const entry of value.split(',')) {
    const [rawIndex, rawCount] = entry.split('|')
    const index = Number(rawIndex)
    const count = Number(rawCount)
    if (Number.isInteger(index) && Number.isInteger(count) && count > 0) result.set(index, count)
  }
  return result
}

function decodeMeta(meta: IncomingDecklist['meta']): Record<string, unknown> | null {
  if (meta == null) return {}
  if (typeof meta !== 'string') return meta
  if (meta === '') return {}
  try {
    return JSON.parse(meta) as Record<string, unknown>
  } catch {
    return null
  }
}

function diffCustomizations(current: CampaignDeckCard[], incoming: IncomingDecklist): CustomizationLine[] {
  const meta = decodeMeta(incoming.meta)
  // An unreadable meta says nothing either way.
  if (!meta) return []

  const before = new Map<string, Map<number, number>>()
  for (const card of current) {
    if (!card.customizations) continue
    before.set(bare(card.cardCode), new Map(
      card.customizations
        .filter(([, [count]]) => count > 0)
        .map(([index, [count]]) => [index, count]),
    ))
  }

  const after = new Map<string, Map<number, number>>()
  for (const [key, value] of Object.entries(meta)) {
    if (!key.startsWith('cus_') || typeof value !== 'string') continue
    after.set(bare(key.slice(4)), customizationCheckmarks(value))
  }

  const codes = new Set([...before.keys(), ...after.keys()])
  return [...codes].flatMap((code) => {
    const old = before.get(code) ?? new Map<number, number>()
    const next = after.get(code) ?? new Map<number, number>()
    let added = 0
    let removed = 0
    for (const index of new Set([...old.keys(), ...next.keys()])) {
      const delta = (next.get(index) ?? 0) - (old.get(index) ?? 0)
      if (delta > 0) added += delta
      else removed -= delta
    }
    return added > 0 || removed > 0 ? [{ code, added, removed, cost: added }] : []
  })
}

function countCodes(codes: [string, number][]): Map<string, number> {
  const result = new Map<string, number>()
  for (const [rawCode, count] of codes) {
    const code = bare(rawCode)
    if (code === RANDOM_BASIC_WEAKNESS || count <= 0) continue
    result.set(code, (result.get(code) ?? 0) + count)
  }
  return result
}

type Copy = { code: string; info: UpgradeCardInfo | null; paired: boolean }
type PricedCopy = Copy & { reason: UpgradeReason; cost: number | null; from: string | null }

// An Exceptional card costs twice its level.
const effectiveLevel = (info: UpgradeCardInfo) => (info.level ?? 0) * (info.exceptional ? 2 : 1)

function priceAdditions(additions: Copy[], removals: Copy[]): PricedCopy[] {
  const priced: PricedCopy[] = []
  const pending: (Copy & { info: UpgradeCardInfo })[] = []

  for (const copy of additions) {
    const { info } = copy
    if (!info) priced.push({ ...copy, reason: 'unknown', cost: null, from: null })
    else if (info.free || info.level === null) priced.push({ ...copy, reason: 'free', cost: 0, from: null })
    else pending.push({ ...copy, info })
  }

  const sources = removals.filter(
    (r): r is Copy & { info: UpgradeCardInfo } => !!r.info && !r.info.free && r.info.level !== null,
  )

  // Another printing of the same card first, so it is never charged as a purchase.
  const unmatched = pending.filter((copy) => {
    const source = sources.find((s) =>
      !s.paired
      && s.info.title === copy.info.title
      && s.info.subtitle === copy.info.subtitle
      && s.info.level === copy.info.level)
    if (!source) return true
    source.paired = true
    priced.push({ ...copy, reason: 'reprint', cost: 0, from: source.code })
    return false
  })

  // Highest levels claim their predecessors first.
  unmatched.sort((a, b) => effectiveLevel(b.info) - effectiveLevel(a.info))

  for (const copy of unmatched) {
    const source = sources
      .filter((s) => !s.paired && s.info.title === copy.info.title && s.info.level! < copy.info.level!)
      .sort((a, b) => b.info.level! - a.info.level!)[0]

    if (source) {
      source.paired = true
      const cost = Math.max(1, effectiveLevel(copy.info) - effectiveLevel(source.info))
      priced.push({ ...copy, reason: 'upgrade', cost, from: source.code })
    } else {
      priced.push({ ...copy, reason: 'new', cost: Math.max(1, effectiveLevel(copy.info)), from: null })
    }
  }

  // Myriad: one payment covers every copy of that title and level bought together.
  const paid = new Set<string>()
  const byCostDescending = [...priced].sort((a, b) => (b.cost ?? 0) - (a.cost ?? 0))
  for (const copy of byCostDescending) {
    if (!copy.info?.myriad || (copy.reason !== 'new' && copy.reason !== 'upgrade')) continue
    const key = `${copy.info.title}:${copy.info.level}`
    if (paid.has(key)) {
      copy.reason = 'myriad'
      copy.cost = 0
    } else {
      paid.add(key)
    }
  }

  return priced
}

export function diffDeckUpgrade(
  current: CampaignDeckCard[],
  incoming: IncomingDecklist,
  lookup: CardInfoLookup,
): DeckUpgradeDiff {
  const before = countCodes(current.map((card) => [card.cardCode, 1]))
  const after = countCodes(Object.entries(incoming.slots))

  const copies = (from: Map<string, number>, minus: Map<string, number>): Copy[] =>
    [...from].flatMap(([code, count]) => {
      const extra = count - (minus.get(code) ?? 0)
      return Array.from({ length: Math.max(0, extra) }, () => ({ code, info: lookup(code), paired: false }))
    })

  const priced = priceAdditions(copies(after, before), copies(before, after))

  const added = new Map<string, AddedLine>()
  for (const { code, reason, cost, from } of priced) {
    const key = `${code}:${reason}:${from}`
    const line = added.get(key)
    if (line) {
      line.count += 1
      if (line.cost !== null && cost !== null) line.cost += cost
    } else {
      added.set(key, { code, count: 1, reason, cost, from })
    }
  }

  const removed = [...before].flatMap(([code, count]) => {
    const gone = count - (after.get(code) ?? 0)
    return gone > 0 ? [{ code, count: gone }] : []
  })

  const customizations = diffCustomizations(current, incoming)
  const addedLines = [...added.values()]

  return {
    added: addedLines,
    removed,
    customizations,
    totalXp:
      addedLines.reduce((total, line) => total + (line.cost ?? 0), 0)
      + customizations.reduce((total, line) => total + line.cost, 0),
    hasUnknownCost: addedLines.some((line) => line.cost === null),
    changesNothing: addedLines.length === 0 && customizations.length === 0,
  }
}

// The cards in either deck whose discounts or surcharges the estimate leaves out.
export function xpModifierCards(
  current: CampaignDeckCard[],
  incoming: IncomingDecklist,
  lookup: CardInfoLookup,
): string[] {
  const codes = [...current.map((card) => card.cardCode), ...Object.keys(incoming.slots)].map(bare)
  const byTitle = new Map<string, string>()
  for (const code of codes) {
    const title = lookup(code)?.title
    if (title && XP_MODIFIER_TITLES.has(title)) byTitle.set(title, code)
  }
  return [...byTitle.values()]
}

/* Whether a decklist upgrades the seat's investigator or replaces them, following
 * the server's `sameInvestigator`: the same code, or a printing of the same
 * investigator. A front this app does not know is never a replacement. */
export function isSameInvestigator(
  investigatorId: string,
  deckFront: string,
  frontCard: { cardCode: string; art: string; alternateCardCodes?: string[] } | undefined,
): boolean {
  const current = bare(investigatorId)
  if (bare(deckFront) === current) return true
  if (!frontCard) return true
  return [frontCard.cardCode, frontCard.art, ...(frontCard.alternateCardCodes ?? [])]
    .some((code) => bare(code) === current)
}
