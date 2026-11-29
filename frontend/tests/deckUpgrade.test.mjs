import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import test from 'node:test'
import ts from 'typescript'

async function importTsModule(path) {
  const source = await readFile(path, 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
      verbatimModuleSyntax: true,
    },
    fileName: path,
  })

  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
}

const upgradeModule = () => importTsModule(resolve('src/arkham/deckUpgrade.ts'))
const deckModule = () => importTsModule(resolve('src/arkham/campaignDeck.ts'))

const card = (title, level, extra = {}) => ({
  title,
  subtitle: null,
  level,
  exceptional: false,
  myriad: false,
  free: false,
  ...extra,
})

const CARDS = {
  1: card('Magnifying Glass', 0),
  2: card('Magnifying Glass', 1),
  3: card('Shotgun', 4),
  4: card('Knife', 0),
  5: card('Ace in the Hole', 3, { exceptional: true }),
  6: card('Easy Mark', 1, { myriad: true }),
  7: card('Haunted', null, { free: true }),
  8: card('Knife', 0),
  9: card('Hunter’s Armor', 0),
  10: card('Adaptable', 1),
  11: card('Shotgun', 2),
}

const lookup = (code) => CARDS[code] ?? null

const deckOf = (...codes) => codes.map((code) => ({ cardCode: `c${code}` }))

const summary = (diff) => diff.added.map((l) => [l.code, l.count, l.reason, l.cost, l.from])

test('an upgrade pays the difference in level, with a minimum of one', async () => {
  const { diffDeckUpgrade } = await upgradeModule()
  const diff = diffDeckUpgrade(deckOf('1', '1'), { slots: { 1: 1, 2: 1 } }, lookup)

  assert.deepEqual(summary(diff), [['2', 1, 'upgrade', 1, '1']])
  assert.deepEqual(diff.removed, [{ code: '1', count: 1 }])
  assert.equal(diff.totalXp, 1)
})

test('a new card costs its level, and a level 0 card costs one', async () => {
  const { diffDeckUpgrade } = await upgradeModule()
  const diff = diffDeckUpgrade(deckOf(), { slots: { 3: 2, 4: 1 } }, lookup)

  assert.deepEqual(summary(diff), [['3', 2, 'new', 8, null], ['4', 1, 'new', 1, null]])
  assert.equal(diff.totalXp, 9)
})

test('the highest level claims the predecessor', async () => {
  const { diffDeckUpgrade } = await upgradeModule()
  const diff = diffDeckUpgrade(deckOf('11'), { slots: { 3: 1 } }, lookup)

  assert.deepEqual(summary(diff), [['3', 1, 'upgrade', 2, '11']])
})

test('exceptional cards cost double', async () => {
  const { diffDeckUpgrade } = await upgradeModule()
  assert.equal(diffDeckUpgrade([], { slots: { 5: 1 } }, lookup).totalXp, 6)
})

test('myriad copies bought together are paid once', async () => {
  const { diffDeckUpgrade } = await upgradeModule()
  const diff = diffDeckUpgrade([], { slots: { 6: 3 } }, lookup)

  assert.equal(diff.totalXp, 1)
  assert.deepEqual(summary(diff), [['6', 1, 'new', 1, null], ['6', 2, 'myriad', 0, null]])
})

test('weaknesses, other printings and the random weakness placeholder cost nothing', async () => {
  const { diffDeckUpgrade } = await upgradeModule()
  const diff = diffDeckUpgrade(deckOf('4'), { slots: { 8: 1, 7: 1, '01000': 1 } }, lookup)

  assert.equal(diff.totalXp, 0)
  assert.deepEqual(summary(diff), [['7', 1, 'free', 0, null], ['8', 1, 'reprint', 0, '4']])
})

test('an unknown card makes the total a lower bound', async () => {
  const { diffDeckUpgrade } = await upgradeModule()
  const diff = diffDeckUpgrade([], { slots: { 3: 1, 999: 1 } }, lookup)

  assert.equal(diff.totalXp, 4)
  assert.equal(diff.hasUnknownCost, true)
})

test('each newly checked customization box costs one', async () => {
  const { diffDeckUpgrade } = await upgradeModule()
  const current = [{ cardCode: 'c9', customizations: [[0, [1, []]]] }]
  const diff = diffDeckUpgrade(current, { slots: { 9: 1 }, meta: JSON.stringify({ cus_9: '0|1,1|2' }) }, lookup)

  assert.deepEqual(diff.customizations, [{ code: '9', added: 2, removed: 0, cost: 2 }])
  assert.equal(diff.totalXp, 2)
  assert.equal(diff.changesNothing, false)
})

// #5257: pulling the upgraded version before spending any xp.
test('an identical deck, or one that only drops cards, changes nothing', async () => {
  const { diffDeckUpgrade } = await upgradeModule()

  assert.equal(diffDeckUpgrade(deckOf('1', '4'), { slots: { 1: 1, 4: 1 } }, lookup).changesNothing, true)
  assert.equal(diffDeckUpgrade(deckOf('1', '4'), { slots: { 1: 1 } }, lookup).changesNothing, true)
})

test('cards that change xp costs are reported', async () => {
  const { xpModifierCards } = await upgradeModule()
  assert.deepEqual(xpModifierCards(deckOf('10', '1'), { slots: { 10: 1 } }, lookup), ['10'])
})

test('only a known, different investigator is a replacement', async () => {
  const { isSameInvestigator } = await upgradeModule()
  const roland = { cardCode: 'c01001', art: '01001', alternateCardCodes: ['c01501'] }
  const daisy = { cardCode: 'c01002', art: '01002' }

  assert.equal(isSameInvestigator('c01001', '01001', undefined), true)
  assert.equal(isSameInvestigator('c01501', '01001', roland), true)
  assert.equal(isSameInvestigator('c01001', '01002', daisy), false)
  assert.equal(isSameInvestigator('c01001', 'unknown', undefined), true)
})

test('earned cards are listed once, replacing their copy in the saved deck', async () => {
  const { buildDeckEntries } = await deckModule()
  const entries = buildDeckEntries(
    deckOf('1', '1', '7', '01000'),
    deckOf('7', '3'),
  )

  assert.deepEqual(entries.map((e) => [e.code, e.count, e.origin]), [
    ['1', 2, 'deck'],
    ['7', 1, 'story'],
    ['3', 1, 'story'],
  ])
})

test('deck sources come from the campaign, or from a standalone scenario', async () => {
  const { investigatorDeckSources } = await deckModule()
  const earned = { tag: 'VengeanceCard', contents: { tag: 'PlayerCard', contents: { cardCode: 'c3' } } }

  const campaign = investigatorDeckSources(
    { campaign: { decks: { c1: deckOf('1') }, storyCards: { c1: [earned] } }, scenario: null },
    'c1',
  )
  assert.deepEqual(campaign, { deck: deckOf('1'), story: [{ cardCode: 'c3' }] })

  const standalone = investigatorDeckSources(
    { campaign: null, scenario: { playerDecks: { c1: deckOf('4') }, storyCards: {} } },
    'c1',
  )
  assert.deepEqual(standalone, { deck: deckOf('4'), story: [] })
})

test('costs and card types fall into the filter buckets', async () => {
  const { costBucket, deckCardType } = await deckModule()

  assert.equal(costBucket({ tag: 'StaticCost', contents: 0 }), '0')
  assert.equal(costBucket({ tag: 'StaticCost', contents: 7 }), '5+')
  assert.equal(costBucket({ tag: 'DynamicCost' }), 'none')
  assert.equal(costBucket(null), 'none')
  assert.equal(deckCardType('PlayerTreacheryType'), 'treachery')
  assert.equal(deckCardType('EncounterAssetType'), 'asset')
  assert.equal(deckCardType('StoryType'), 'other')
})
