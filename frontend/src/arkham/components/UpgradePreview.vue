<script lang="ts" setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useCardLookup } from '@/arkham/composables/useCardLookup'
import type { AddedLine, DeckUpgradeDiff } from '@/arkham/deckUpgrade'

const props = defineProps<{
  diff: DeckUpgradeDiff
  // The list brings a different investigator: nothing is bought, so no XP.
  replacement: boolean
  availableXp: number
  // Cards whose discounts or surcharges the estimate leaves out.
  modifiers: string[]
  taboo: boolean
}>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()

const cards = useCardLookup()
const cancelButton = ref<HTMLButtonElement | null>(null)

onMounted(async () => {
  await nextTick()
  cancelButton.value?.focus()
})

const art = (code: string) => cards.find(code)?.art ?? code

const label = (code: string) => {
  const level = cards.find(code)?.level
  return level ? `${cards.name(code)} (${level})` : cards.name(code)
}

const upgradedFrom = computed(() => new Set(props.diff.added.flatMap((line) => line.from ?? [])))

const sorted = computed(() => [...props.diff.added].sort((a, b) => label(a.code).localeCompare(label(b.code))))

const remaining = computed(() => props.availableXp - props.diff.totalXp)

const noChanges = computed(() => !props.replacement && props.diff.changesNothing)

const reasonKey = (line: AddedLine) => `upgradePreview.reason.${line.reason}`
</script>

<template>
  <Teleport to="body">
    <div class="backdrop" data-card-overlay-above @click.self="emit('cancel')" @keydown.esc.stop="emit('cancel')">
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="upgrade-preview-title">
        <h2 id="upgrade-preview-title">
          {{ replacement ? $t('upgradePreview.replacementTitle') : $t('upgradePreview.title') }}
        </h2>

        <div class="body">
          <p v-if="replacement" class="notice warning">{{ $t('upgradePreview.replacementNotice') }}</p>

          <dl v-else class="xp">
            <div>
              <dt>{{ $t('upgradePreview.estimatedCost') }}</dt>
              <dd>{{ diff.hasUnknownCost ? $t('upgradePreview.atLeast', { xp: diff.totalXp }) : diff.totalXp }}</dd>
            </div>
            <div>
              <dt>{{ $t('upgradePreview.availableXp') }}</dt>
              <dd>{{ availableXp }}</dd>
            </div>
            <div :class="{ over: remaining < 0 }">
              <dt>{{ remaining < 0 ? $t('upgradePreview.overBudget') : $t('upgradePreview.remainingXp') }}</dt>
              <dd>{{ Math.abs(remaining) }}</dd>
            </div>
          </dl>

          <p v-if="noChanges && availableXp > 0" class="notice warning">
            {{ $t('upgrade.noChangesPrompt', { xp: availableXp }) }}
          </p>
          <p v-else-if="noChanges" class="notice">{{ $t('upgradePreview.noChanges') }}</p>

          <template v-if="!replacement">
            <p v-if="remaining < 0" class="notice warning">{{ $t('upgradePreview.overBudgetNotice') }}</p>
            <p v-else-if="remaining > 0 && !noChanges" class="notice warning">
              {{ $t('upgradePreview.leftoverNotice', { xp: remaining }) }}
            </p>
          </template>

          <section v-if="sorted.length > 0">
            <h3>{{ replacement ? $t('upgradePreview.newDeck') : $t('upgradePreview.added') }}</h3>
            <ul>
              <li v-for="line in sorted" :key="`${line.code}:${line.reason}:${line.from}`" :data-image-id="art(line.code)">
                <span class="count in">+{{ line.count }}</span>
                <span class="card-name">
                  {{ label(line.code) }}
                  <span v-if="!replacement" class="reason">
                    {{ line.from ? $t(reasonKey(line), { card: label(line.from) }) : $t(reasonKey(line)) }}
                  </span>
                </span>
                <span v-if="!replacement" class="line-cost">
                  {{ line.cost === null ? '?' : $t('upgrade.xp', { total: line.cost }) }}
                </span>
              </li>
            </ul>
          </section>

          <section v-if="!replacement && diff.removed.length > 0">
            <h3>{{ $t('upgradePreview.removed') }}</h3>
            <ul>
              <li v-for="line in diff.removed" :key="line.code" :data-image-id="art(line.code)">
                <span class="count out">−{{ line.count }}</span>
                <span class="card-name">
                  {{ label(line.code) }}
                  <span v-if="upgradedFrom.has(line.code)" class="reason">{{ $t('upgradePreview.replaced') }}</span>
                </span>
              </li>
            </ul>
          </section>

          <section v-if="!replacement && diff.customizations.length > 0">
            <h3>{{ $t('upgradePreview.customizations') }}</h3>
            <ul>
              <li v-for="line in diff.customizations" :key="line.code" :data-image-id="art(line.code)">
                <span class="card-name">
                  {{ cards.name(line.code) }}
                  <span v-if="line.added > 0" class="reason">{{ $t('upgradePreview.boxesAdded', { count: line.added }) }}</span>
                  <span v-if="line.removed > 0" class="reason">{{ $t('upgradePreview.boxesRemoved', { count: line.removed }) }}</span>
                </span>
                <span class="line-cost">{{ $t('upgrade.xp', { total: line.cost }) }}</span>
              </li>
            </ul>
          </section>

          <div v-if="!replacement" class="footnote">
            <p v-if="modifiers.length > 0">
              {{ $t('upgradePreview.modifiers', { cards: modifiers.map((c) => cards.name(c)).join(', ') }) }}
            </p>
            <p v-if="taboo">{{ $t('upgradePreview.taboo') }}</p>
            <p v-if="diff.hasUnknownCost">{{ $t('upgradePreview.unknown') }}</p>
            <p>{{ $t('upgradePreview.disclaimer') }}</p>
          </div>
        </div>

        <div class="actions">
          <button ref="cancelButton" type="button" class="cancel" @click="emit('cancel')">{{ $t('upgradePreview.cancel') }}</button>
          <button type="button" class="confirm" @click="emit('confirm')">
            {{ replacement
              ? $t('upgrade.newInvestigator')
              : noChanges ? $t('upgradePreview.confirmNoChanges') : $t('upgradePreview.confirm') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--z-index-10);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.7);
}

.dialog {
  display: flex;
  flex-direction: column;
  width: min(640px, 100%);
  max-height: 100%;
  /* Teleported out of #app, which is where the app font is set. */
  font-family: "Noto Sans", Avenir, Helvetica, Arial, sans-serif;
  color: var(--title);
  background: var(--background);
  border: 1px solid var(--box-border);
  border-radius: 12px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);

  h2 {
    margin: 0;
    padding: 14px 18px;
    border-bottom: 1px solid var(--box-border);
    font-size: 1.15em;
  }
}

.body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
  min-height: 0;
  padding: 14px 18px;

  p {
    margin: 0;
  }

  h3 {
    margin: 0 0 4px;
    font-size: 0.78em;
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
    padding: 5px 6px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    font-size: 0.9em;
  }
}

.xp {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin: 0;
  text-align: center;

  div {
    padding: 8px;
    border: 1px solid var(--box-border);
    border-radius: 8px;
    background: var(--box-background);
  }

  dt {
    font-size: 0.7em;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    opacity: 0.7;
  }

  dd {
    margin: 2px 0 0;
    font-size: 1.5em;
    font-weight: 700;
  }

  .over {
    background: rgba(160, 0, 0, 0.25);
    border-color: rgba(220, 60, 60, 0.4);
    color: #f0c0c0;
  }
}

.notice {
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid var(--box-border);
  font-size: 0.88em;
  line-height: 1.45;
}

.warning {
  background: rgba(200, 129, 10, 0.16);
  border-color: rgba(200, 129, 10, 0.45);
}

.count {
  min-width: 28px;
  font-weight: 700;
}

.in { color: #9fc46a; }
.out { color: #e08a8a; }

.card-name {
  flex: 1;
  min-width: 0;
}

.reason {
  display: block;
  font-size: 0.8em;
  opacity: 0.65;
}

.line-cost {
  white-space: nowrap;
  font-weight: 600;
}

.footnote {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 0.78em;
  opacity: 0.7;
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 12px 18px;
  border-top: 1px solid var(--box-border);

  button {
    min-height: 38px;
    padding: 0 18px;
    border-radius: 6px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    color: #f4f4f4;
    font-weight: 600;
    cursor: pointer;
  }
}

.cancel {
  background: rgba(255, 255, 255, 0.05);
  &:hover { background: rgba(255, 255, 255, 0.12); }
}

.confirm {
  background: var(--button-1);
  &:hover { background: var(--button-1-highlight); }
}
</style>
