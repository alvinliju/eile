import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  server: { middlewareMode: true, ws: false },
})
after(() => server.close())

const { LearnView, RelatedGuides } = await server.ssrLoadModule('/app/LearnCard.tsx')
const { topics } = await server.ssrLoadModule('/app/learnContent.ts')
const { default: TodayView } = await server.ssrLoadModule('/app/TodayView.tsx')
const { buildDayIndex, computeCycleSummary } = await server.ssrLoadModule('/app/dayIndex.ts')

function renderRelatedGuides(...kinds) {
  const entries = kinds.map(kind => ({ day: '2026-12-30', kind }))
  return renderToStaticMarkup(createElement(RelatedGuides, { entries }))
}

test('a Yes answer shows the clot guide with or without measurements', () => {
  assert.match(renderRelatedGuides('blood_clots'), /Read about blood clots/)
  assert.match(renderRelatedGuides('blood_clots', 'blood_clot_size_mm', 'blood_clot_count'), /Read about blood clots/)
})

test('missing or uncertain clot entries do not show a matched guide', () => {
  assert.equal(renderRelatedGuides(), '')
  assert.equal(renderRelatedGuides('blood_clots_none'), '')
  assert.equal(renderRelatedGuides('blood_clots_unknown'), '')
  assert.equal(renderRelatedGuides('blood_clot_size_mm', 'blood_clot_count'), '')
})

test('a saved dizziness entry matches even when clot entries conflict', () => {
  const markup = renderRelatedGuides('dizziness', 'blood_clots', 'blood_clots_unknown')
  assert.match(markup, /Read about dizziness/)
  assert.doesNotMatch(markup, /Read about blood clots/)
})

test('a conflicting clot answer hides the clot guide while other guides still appear', () => {
  for (const conflict of ['blood_clots_none', 'blood_clots_unknown']) {
    const markup = renderRelatedGuides(conflict, 'cramps', 'backache', 'nausea', 'acne', 'body_ache', 'hot_flashes', 'blood_clots')
    assert.doesNotMatch(markup, /Read about blood clots/)
    assert.match(markup, /Read about period cramps/)
    assert.match(markup, /Read about backache/)
    assert.match(markup, /Read about nausea/)
    assert.match(markup, /Read about acne/)
    assert.match(markup, /Read about joint and muscle aches/)
    assert.match(markup, /Read about hot flashes/)
  }
})

test('the clot guide remains available in the library without a log', () => {
  const markup = renderToStaticMarkup(createElement(LearnView, { page: 'topics' }))
  assert.match(markup, /Blood clots during your period/)
})

for (const { kind, id, title, button } of [
  { kind: 'tender_breasts', id: 'tender-breasts', title: 'Tender breasts', button: /Read about tender breasts/ },
  { kind: 'backache', id: 'backache', title: 'Backache', button: /Read about backache/ },
  { kind: 'nausea', id: 'nausea', title: 'Nausea', button: /Read about nausea/ },
  { kind: 'acne', id: 'acne', title: 'Acne', button: /Read about acne/ },
  { kind: 'body_ache', id: 'joint-muscle-aches', title: 'Joint and muscle aches', button: /Read about joint and muscle aches/ },
  { kind: 'hot_flashes', id: 'hot-flashes', title: 'Hot flashes', button: /Read about hot flashes/ },
  { kind: 'dizziness', id: 'dizziness', title: 'Dizziness', button: /Read about dizziness/ },
]) {
  test(`Today matches ${title} only on the selected day with a saved entry`, () => {
    const date = '2026-12-30'
    const loggedDay = '2026-12-29'
    const observations = [
      { day: loggedDay, kind },
      { day: date, kind: 'headache' },
    ]
    const renderDay = (day, entries) => renderToStaticMarkup(createElement(TodayView, {
      day,
      dayIndex: buildDayIndex([], entries),
      history: {
        date,
        periods: [],
        observations: entries,
        summary: { ...computeCycleSummary(), cycle_day: null },
      },
      showEstimates: false,
    }))

    assert.match(renderDay(loggedDay, observations), button)
    const today = renderDay(date, observations)
    assert.match(today, /Read about headaches/)
    assert.doesNotMatch(today, button)
    assert.doesNotMatch(renderDay(loggedDay, observations.slice(1)), button)
  })

  test(`${title} is in the library without a pending clinical review label`, () => {
    const markup = renderToStaticMarkup(createElement(LearnView, { page: 'topics' }))
    assert.ok(markup.includes(`>${title}</`))

    const topic = topics.find(item => item.id === id)
    assert.ok(topic)
    const article = renderToStaticMarkup(createElement(LearnView, { page: { topic, fromTopics: true } }))
    assert.doesNotMatch(article, /Clinical review pending/)
  })
}
