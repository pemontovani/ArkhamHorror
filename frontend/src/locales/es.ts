/* Spanish is a partial translation. vue-i18n's `fallbackLocale: 'en'` resolves
 * anything missing against English. The campaign scopes (es/nightOfTheZealot
 * and the rest) are discovered and loaded on demand by locales/campaigns.ts. */
import base from '@/locales/es/base.json'
import modifiers from '@/locales/es/modifiers.json'
import traits from '@/locales/es/traits.json'
import { homebrewTraits } from '@/locales/homebrew'
import cardOption from '@/locales/es/cardOption.json'
import cardSetNames from '@/locales/es/cardSetNames.json'
import campaignNames from '@/locales/es/campaignNames.json'
import scenarioNames from '@/locales/es/scenarioNames.json'
import event from '@/locales/es/event.json'
import log from '@/locales/es/log.json'
import cards from '@/locales/es/cards.json'
import label from '@/locales/es/label.json'
import investigators from '@/locales/es/investigators.json'
import campaignLog from '@/locales/es/campaignLog.json'
import xp from '@/locales/es/xp.json'
import gameBoard from '@/locales/es/gameBoard/gameBoard'
/* The campaign-log scope, not the standalone scenario of the same name. */
import theLabyrinthsOfLunacyLog from '@/locales/es/theLabyrinthsOfLunacy.json'

// Anything missing here falls back to English key by key (fallbackLocale in
// main.ts). Mirrors en.ts: `label` has to be nested -- the app asks for
// t('label.play') -- and `label.cards` is the `label` section of cards.json.
export default
  { ...base
  , ...cardOption
  , ...cardSetNames
  , campaignNames
  , scenarioNames
  , ...event
  , ...campaignLog
  , ...gameBoard
  , ...modifiers
  , ...traits
  , cards
  , investigators
  , label: { ...label, cards: cards["label"] }
  , log
  , xp
  , ...homebrewTraits('es', traits.trait)
  , theLabyrinthsOfLunacy: theLabyrinthsOfLunacyLog
  }
