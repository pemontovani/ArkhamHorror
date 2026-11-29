import { computed } from 'vue'
import { useCardStore } from '@/stores/cards'
import { useDbCardStore } from '@/stores/dbCards'
import { bareCardCode } from '@/arkham/campaignDeck'
import type { UpgradeCardInfo } from '@/arkham/deckUpgrade'
import type { CardDef } from '@/arkham/types/CardDef'

/* Card defs by deck code. A deck may name a card by its code, by the art of a
 * particular printing, or by an alternate printing's code. */
export function useCardLookup() {
  const cardStore = useCardStore()
  const dbStore = useDbCardStore()

  const index = computed(() => {
    const result = new Map<string, CardDef>()
    const claim = (code: string, def: CardDef) => {
      const key = bareCardCode(code)
      if (!result.has(key)) result.set(key, def)
    }
    // A card's own code wins over another card's art or alternate.
    for (const def of cardStore.cards) claim(def.cardCode, def)
    for (const def of cardStore.cards) claim(def.art, def)
    for (const def of cardStore.cards) for (const code of def.alternateCardCodes ?? []) claim(code, def)
    return result
  })

  const find = (code: string): CardDef | undefined => index.value.get(bareCardCode(code))

  // One code per card, so that reprints compare equal.
  const canonical = (code: string): string => bareCardCode(find(code)?.cardCode ?? code)

  const translation = (code: string) => {
    if ((localStorage.getItem('language') || 'en') === 'en') return null
    const art = find(code)?.art
    return dbStore.getDbCard(bareCardCode(code)) ?? (art ? dbStore.getDbCard(art) : null)
  }

  const name = (code: string): string => {
    const def = find(code)
    const translated = translation(code)
    const title = translated?.name ?? def?.name.title ?? bareCardCode(code)
    const subtitle = translated ? translated.subname : def?.name.subtitle
    return subtitle ? `${title}: ${subtitle}` : title
  }

  const info = (code: string): UpgradeCardInfo | null => {
    const def = find(code)
    if (!def) return null
    return {
      title: def.name.title,
      subtitle: def.name.subtitle,
      level: def.level,
      exceptional: def.exceptional ?? false,
      myriad: def.keywords?.some((keyword) => keyword.tag === 'Myriad') ?? false,
      free: !!def.cardSubType || !!def.encounterSet,
    }
  }

  const load = async (gameId?: string) => {
    void dbStore.initDbCards()
    if (gameId) await cardStore.fetchCustomCards(gameId)
    else await cardStore.fetchCards()
  }

  return { find, canonical, name, info, load }
}
