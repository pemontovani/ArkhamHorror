<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  COST_BUCKETS,
  DECK_CARD_TYPES,
  buildDeckEntries,
  costBucket,
  deckCardType,
  investigatorDeckSources,
  type CostBucket,
  type DeckCardType,
  type DeckEntry,
} from '@/arkham/campaignDeck'
import { useCardLookup } from '@/arkham/composables/useCardLookup'
import type { Game } from '@/arkham/types/Game'

const props = defineProps<{
  game: Game
  playerId: string
  // Multihanded solo: one user holds every seat, so every deck is theirs.
  solo: boolean
}>()

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const cards = useCardLookup()

onMounted(() => cards.load(props.game.id))

const investigators = computed(() =>
  Object.values(props.game.investigators).filter((i) => props.solo || i.playerId === props.playerId),
)

const ownInvestigatorId = computed(
  () => investigators.value.find((i) => i.playerId === props.playerId)?.id ?? investigators.value[0]?.id,
)

const selectedId = ref<string | undefined>(ownInvestigatorId.value)
// Follow the seat the board is showing.
watch(ownInvestigatorId, (id) => { selectedId.value = id })

type Row = DeckEntry & {
  name: string
  type: DeckCardType
  cost: CostBucket
  printedCost: string
  level: number | null
  weakness: boolean
}

const rows = computed<Row[]>(() => {
  if (!selectedId.value) return []
  const { deck, story } = investigatorDeckSources(props.game, selectedId.value)

  return buildDeckEntries(deck, story, cards.canonical)
    .map((entry) => {
      const def = cards.find(entry.code) ?? cards.find(entry.art)
      const cost = def?.cost
      return {
        ...entry,
        art: def && entry.art === entry.code ? def.art : entry.art,
        name: cards.name(entry.code),
        type: deckCardType(def?.cardType ?? ''),
        cost: costBucket(cost),
        printedCost: cost?.tag === 'StaticCost' && cost.contents >= 0 ? String(cost.contents) : cost ? 'X' : '–',
        level: def?.level ?? null,
        weakness: !!def?.cardSubType,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name) || (a.level ?? 0) - (b.level ?? 0))
})

const typeFilter = ref<DeckCardType | null>(null)
const costFilter = ref<CostBucket | null>(null)

const countOf = (list: Row[]) => list.reduce((total, row) => total + row.count, 0)

// Only offer filters that would show something.
const availableTypes = computed(() => DECK_CARD_TYPES.filter((type) => rows.value.some((r) => r.type === type)))
const availableCosts = computed(() => COST_BUCKETS.filter((cost) => rows.value.some((r) => r.cost === cost)))

watch(selectedId, () => {
  typeFilter.value = null
  costFilter.value = null
})

const filtered = computed(() =>
  rows.value.filter(
    (r) =>
      (typeFilter.value === null || r.type === typeFilter.value)
      && (costFilter.value === null || r.cost === costFilter.value),
  ),
)

const groups = computed(() =>
  DECK_CARD_TYPES.flatMap((type) => {
    const list = filtered.value.filter((r) => r.type === type)
    return list.length > 0 ? [{ type, rows: list, count: countOf(list) }] : []
  }),
)

const costLabel = (cost: CostBucket) => (cost === 'none' ? t('myDeck.noCost') : cost)
</script>

<template>
  <div class="my-deck" data-card-overlay-above>
    <div class="toolbar">
      <select v-if="investigators.length > 1" v-model="selectedId" :aria-label="$t('myDeck.investigator')">
        <option v-for="i in investigators" :key="i.id" :value="i.id">{{ cards.name(i.id) }}</option>
      </select>
      <span class="total">{{ $t('myDeck.cardCount', { count: countOf(filtered), total: countOf(rows) }) }}</span>
      <button type="button" class="close-button" @click="emit('close')">{{ $t('close') }}</button>
    </div>

    <div v-if="rows.length > 0" class="filters">
      <div class="filter-row" role="group" :aria-label="$t('myDeck.type')">
        <span class="filter-name">{{ $t('myDeck.type') }}</span>
        <button type="button" :aria-pressed="typeFilter === null" @click="typeFilter = null">{{ $t('myDeck.all') }}</button>
        <button
          v-for="type in availableTypes"
          :key="type"
          type="button"
          :aria-pressed="typeFilter === type"
          @click="typeFilter = typeFilter === type ? null : type"
        >{{ $t(`myDeck.types.${type}`) }}</button>
      </div>
      <div class="filter-row" role="group" :aria-label="$t('myDeck.cost')">
        <span class="filter-name">{{ $t('myDeck.cost') }}</span>
        <button type="button" :aria-pressed="costFilter === null" @click="costFilter = null">{{ $t('myDeck.all') }}</button>
        <button
          v-for="cost in availableCosts"
          :key="cost"
          type="button"
          :aria-pressed="costFilter === cost"
          @click="costFilter = costFilter === cost ? null : cost"
        >{{ costLabel(cost) }}</button>
      </div>
    </div>

    <div class="list">
      <p v-if="rows.length === 0" class="empty">{{ $t('myDeck.empty') }}</p>
      <p v-else-if="filtered.length === 0" class="empty">{{ $t('myDeck.noMatches') }}</p>
      <section v-for="group in groups" :key="group.type">
        <h3>{{ $t(`myDeck.types.${group.type}`) }} <span>({{ group.count }})</span></h3>
        <ul>
          <li v-for="row in group.rows" :key="`${row.origin}:${row.code}`" :data-image-id="row.art">
            <span class="count">{{ row.count }}×</span>
            <span class="card-cost" :title="$t('myDeck.cost')">{{ row.printedCost }}</span>
            <span class="card-name">{{ row.name }}<span v-if="row.level" class="level"> ({{ row.level }})</span></span>
            <span v-if="row.weakness" class="badge weakness">{{ $t('myDeck.weakness') }}</span>
            <span v-if="row.origin === 'story'" class="badge story">{{ $t('myDeck.earned') }}</span>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
.my-deck {
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: calc(100dvh - 120px);
  /* Its window is teleported out of #app, which is where the app font is set. */
  font-family: "Noto Sans", Avenir, Helvetica, Arial, sans-serif;
  color: var(--title);
  background: var(--background);
  border-radius: 10px;
  overflow: hidden;
  text-align: left;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--box-border);

  select {
    background: var(--background-dark);
    color: inherit;
    border: 1px solid var(--box-border);
    border-radius: 6px;
    padding: 5px 8px;
  }
}

.total {
  font-size: 0.85em;
  opacity: 0.75;
}

.close-button {
  margin-left: auto;
}

.filters {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 14px;
  border-bottom: 1px solid var(--box-border);
}

.filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.filter-name {
  min-width: 48px;
  font-size: 0.72em;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.6;
}

button {
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
  color: #ddd;
  padding: 4px 10px;
  font-size: 0.8em;
  cursor: pointer;

  &:hover { background: rgba(255, 255, 255, 0.12); }
  &[aria-pressed="true"] {
    background: var(--button-1);
    color: #fff;
  }
}

.list {
  overflow-y: auto;
  min-height: 0;
  padding: 4px 14px 14px;

  h3 {
    margin: 12px 0 4px;
    font-size: 0.8em;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    opacity: 0.7;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 6px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    font-size: 0.9em;

    &:hover { background: rgba(255, 255, 255, 0.06); }
  }
}

.empty {
  opacity: 0.7;
  font-style: italic;
}

.count {
  min-width: 26px;
  font-weight: 700;
}

.card-cost {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.2);
  font-size: 0.75em;
}

.card-name {
  flex: 1;
  min-width: 0;
}

.level {
  opacity: 0.7;
}

.badge {
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 0.68em;
  font-weight: 800;
  text-transform: uppercase;
  white-space: nowrap;
}

.weakness {
  background: rgba(160, 0, 0, 0.3);
  color: #f0c0c0;
}

.story {
  background: rgba(200, 169, 110, 0.18);
  color: #c8a96e;
}
</style>
