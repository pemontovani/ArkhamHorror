// What an investigator's deck is made of, as the "My deck" window lists it.
//
// Pure on purpose (type imports only), so the tests can load it on its own.
import type { Game } from '@/arkham/types/Game'

export type DeckSourceCard = { cardCode: string; art?: string }

export type DeckOrigin = 'deck' | 'story'

export type DeckEntry = {
  code: string
  art: string
  count: number
  origin: DeckOrigin
}

export type DeckCardType = 'asset' | 'event' | 'skill' | 'enemy' | 'treachery' | 'other'

export const DECK_CARD_TYPES: DeckCardType[] = ['asset', 'event', 'skill', 'enemy', 'treachery', 'other']

export type CostBucket = '0' | '1' | '2' | '3' | '4' | '5+' | 'none'

export const COST_BUCKETS: CostBucket[] = ['0', '1', '2', '3', '4', '5+', 'none']

// The placeholder a decklist carries until the engine rolls the real weakness.
const RANDOM_BASIC_WEAKNESS = '01000'

// Game state serialises card codes with a leading 'c'; decklists use the bare code.
export function bareCardCode(code: string): string {
  return code.replace(/^c/, '')
}

export function deckCardType(cardType: string): DeckCardType {
  if (cardType.endsWith('AssetType')) return 'asset'
  if (cardType.endsWith('EventType')) return 'event'
  if (cardType.endsWith('SkillType')) return 'skill'
  if (cardType.endsWith('EnemyType')) return 'enemy'
  if (cardType.endsWith('TreacheryType')) return 'treachery'
  return 'other'
}

// 'none' covers cards with no printed cost (skills, weaknesses) and variable ones.
export function costBucket(cost: { tag: string; contents?: number } | null | undefined): CostBucket {
  if (!cost || cost.tag !== 'StaticCost' || cost.contents === undefined || cost.contents < 0) return 'none'
  if (cost.contents >= 5) return '5+'
  return String(cost.contents) as CostBucket
}

/* The saved campaign deck plus the cards earned in play. Mirrors the engine's
 * ReloadDecks: an earned card supersedes any copy of it in the saved deck, so it
 * is listed once, as earned. `canonical` folds reprints of one card together. */
export function buildDeckEntries(
  deck: DeckSourceCard[],
  story: DeckSourceCard[],
  canonical: (code: string) => string = bareCardCode,
): DeckEntry[] {
  const entries = new Map<string, DeckEntry>()
  const earned = new Set(story.map((card) => canonical(card.cardCode)))

  const add = (card: DeckSourceCard, origin: DeckOrigin) => {
    const code = bareCardCode(card.cardCode)
    if (code === RANDOM_BASIC_WEAKNESS) return
    const key = `${origin}:${code}`
    const existing = entries.get(key)
    if (existing) existing.count += 1
    else entries.set(key, { code, art: card.art || code, count: 1, origin })
  }

  for (const card of deck) {
    if (!earned.has(canonical(card.cardCode))) add(card, 'deck')
  }
  for (const card of story) add(card, 'story')

  return [...entries.values()]
}

type StoryCard = DeckSourceCard | { tag: string; contents: unknown }

// Earned cards arrive as tagged cards (possibly nested), saved decks as bare contents.
function contentsOf(card: StoryCard): DeckSourceCard | null {
  if ('cardCode' in card) return card
  const contents = card.contents
  if (typeof contents !== 'object' || contents === null) return null
  return contentsOf(contents as StoryCard)
}

/* Where an investigator's cards are kept. A campaign holds them itself (The Dream
 * Eaters parks the other group's in `meta`); a standalone scenario holds them on
 * the scenario. */
export function investigatorDeckSources(
  game: Game,
  investigatorId: string,
): { deck: DeckSourceCard[]; story: DeckSourceCard[] } {
  const campaign = game.campaign
  const other = campaign?.meta?.otherCampaignAttrs

  const deck: DeckSourceCard[] =
    campaign?.decks[investigatorId]
    ?? other?.decks?.[investigatorId]
    ?? game.scenario?.playerDecks?.[investigatorId]
    ?? []

  const story: StoryCard[] =
    other?.storyCards?.[investigatorId]
    ?? campaign?.storyCards[investigatorId]
    ?? game.scenario?.storyCards[investigatorId]
    ?? []

  return {
    deck,
    story: story.flatMap((card) => contentsOf(card) ?? []),
  }
}
