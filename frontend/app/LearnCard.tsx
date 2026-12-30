import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react'
import { daysBetween } from './dates'
import { topics, type Topic } from './learnContent'
import type { Observation } from './types'
import './learn.css'

export type LearnPage = 'topics' | { topic: Topic; fromTopics: boolean }
export type OpenLearn = (page: LearnPage, triggerId: string) => void

const relatedGuides = [
  {
    kind: 'cramps', topicId: 'period-pain', title: 'Period cramps',
    preview: 'Learn about possible causes of period cramps and when to seek care.',
    button: 'Read about period cramps',
  },
  {
    kind: 'headache', topicId: 'headaches', title: 'Headaches',
    preview: 'Read about headaches around your period and when to get help.',
    button: 'Read about headaches',
  },
  {
    kind: 'blood_clots', topicId: 'period-blood-clots', title: 'Blood clots during your period',
    preview: 'Learn what can cause clots and when bleeding needs medical care.',
    button: 'Read about blood clots',
  },
  {
    kind: 'fatigue', topicId: 'fatigue', title: 'Fatigue',
    preview: 'See what to write down when you feel worn out and when to talk to a clinician.',
    button: 'Read about fatigue',
  },
  {
    kind: 'bloating', topicId: 'bloating', title: 'Bloating',
    preview: 'See what to note if your belly feels full or tight, and when to get help.',
    button: 'Read about bloating',
  },
  {
    kind: 'tender_breasts', topicId: 'tender-breasts', title: 'Tender breasts',
    preview: 'Learn why your breasts may feel sore before your period and when to get help.',
    button: 'Read about tender breasts',
  },
  {
    kind: 'backache', topicId: 'backache', title: 'Backache',
    preview: 'See how backache can relate to your period, what to log and when to get help.',
    button: 'Read about backache',
  },
  {
    kind: 'nausea', topicId: 'nausea', title: 'Nausea',
    preview: 'Find out what to note when you feel sick to your stomach and when to get help.',
    button: 'Read about nausea',
  },
  {
    kind: 'acne', topicId: 'acne', title: 'Acne',
    preview: 'See how breakouts can relate to your period, what to write down and when to get help.',
    button: 'Read about acne',
  },
  {
    kind: 'body_ache', topicId: 'joint-muscle-aches', title: 'Joint and muscle aches',
    preview: 'Learn why aches can flare before a period and which symptoms need medical care.',
    button: 'Read about joint and muscle aches',
  },
  {
    kind: 'hot_flashes', topicId: 'hot-flashes', title: 'Hot flashes',
    preview: 'Find out what can cause sudden waves of heat and when to talk to a clinician.',
    button: 'Read about hot flashes',
  },
  {
    kind: 'dizziness', topicId: 'dizziness', title: 'Dizziness',
    preview: 'Learn what can make you feel faint or unsteady and when to get medical help.',
    button: 'Read about dizziness',
  },
]

export function RelatedGuides({ entries, onOpen }: { entries: Observation[]; onOpen: OpenLearn }) {
  const track = useRef<HTMLUListElement>(null)
  const [visibleIndex, setVisibleIndex] = useState(0)
  const guides = relatedGuides.flatMap(guide => {
    if (!entries.some(entry => entry.kind === guide.kind)) return []
    if (guide.kind === 'blood_clots' && entries.some(entry =>
      entry.kind === 'blood_clots_none' || entry.kind === 'blood_clots_unknown')) return []
    const topic = topics.find(item => item.id === guide.topicId)
    return topic ? [{ ...guide, topic }] : []
  })
  if (!guides.length) return null

  const active = Math.min(visibleIndex, guides.length - 1)
  function showGuide(index: number, behavior: ScrollBehavior = 'auto') {
    if (!track.current || index < 0 || index >= guides.length) return
    track.current.scrollTo({ left: index * track.current.clientWidth, behavior })
  }

  return (
    <section className="card learn-card learn-related" aria-labelledby="learn-related-title">
      <header className="learn-related-heading">
        <h2 id="learn-related-title">Guides for your symptoms</h2>
        {guides.length > 1 && (
          <div className="learn-related-controls" role="group" aria-label="Browse symptom guides">
            <button type="button" aria-label="Previous guide" aria-controls="learn-related-track"
              aria-disabled={active === 0} onClick={() => showGuide(active - 1)}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Next guide" aria-controls="learn-related-track"
              aria-disabled={active === guides.length - 1} onClick={() => showGuide(active + 1)}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        )}
      </header>
      <ul id="learn-related-track" className="learn-related-track" ref={track}
        onScroll={({ currentTarget }) => {
          if (currentTarget.clientWidth) {
            setVisibleIndex(Math.max(0, Math.round(currentTarget.scrollLeft / currentTarget.clientWidth)))
          }
        }}>
        {guides.map(({ kind, topic, title, preview, button }, index) => {
          const triggerId = `learn-${kind}-guide`
          return (
            <li className="learn-related-slide" key={kind}>
              <h3 className="learn-preview-title">{title}</h3>
              <p className="learn-related-preview">{preview}</p>
              <button id={triggerId} type="button" className="btn-outline learn-guide-link"
                onFocus={() => showGuide(index, 'instant')}
                onClick={() => onOpen({ topic, fromTopics: false }, triggerId)}>
                {button} <ChevronRight size={15} aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function LearnCard({ date, onOpen }: { date: string; onOpen: OpenLearn }) {
  const dayNumber = daysBetween('1970-01-01', date)
  const topicIndex = ((dayNumber % topics.length) + topics.length) % topics.length
  const featuredTopic = topics[topicIndex]

  return (
    <GuidePreview
      topic={featuredTopic}
      buttonId="learn-featured-guide"
      onRead={() => onOpen({ topic: featuredTopic, fromTopics: false }, 'learn-featured-guide')}
      onViewAll={() => onOpen('topics', 'learn-all-topics')}
    />
  )
}

function GuidePreview({ topic, buttonId, onRead, onViewAll }: {
  topic: Topic
  buttonId?: string
  onRead: () => void
  onViewAll?: () => void
}) {
  const Heading = onViewAll ? 'h3' : 'h2'
  const titleId = `learn-preview-${topic.id}`
  return (
    <section className="card learn-card" aria-labelledby={titleId}>
      {onViewAll ? (
        <div className="section-title">
          <h2>Health library</h2>
          <button id="learn-all-topics" type="button" onClick={onViewAll}>
            View all topics <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <small>{topic.category}</small>
      )}
      <Heading className="learn-preview-title" id={titleId}>{topic.title}</Heading>
      <ul className="learn-points">
        {topic.preview.map(point => <li key={point}>{point}</li>)}
      </ul>
      <div className="learn-card-footer">
        <small>Source: {topic.publisher}</small>
        <button
          id={buttonId}
          type="button"
          className="btn-outline learn-guide-link"
          aria-label={`Read full guide: ${topic.title}`}
          onClick={onRead}
        >
          Read full guide <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}

export function LearnView({ page, onPage, onBack }: {
  page: LearnPage
  onPage: (page: LearnPage) => void
  onBack: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const topic = page === 'topics' ? null : page.topic
  const backLabel = page !== 'topics' && page.fromTopics ? 'Back to all topics' : 'Back to Today'

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [page])

  return (
    <div className="view-stack learn-view">
      <div className="learn-view-heading">
        <button type="button" aria-label={backLabel} onClick={onBack}>
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <h1 id="learn-page-heading" ref={heading} tabIndex={-1}>{topic?.title ?? 'Health library'}</h1>
      </div>
      {topic ? (
        <article className="card learn-reader" aria-labelledby="learn-page-heading">
          <img className="learn-article-image" src={topic.image} alt="" width="960" height="640" />
          <p>{topic.intro}</p>
          {topic.review === 'pending' && <small>Clinical review pending</small>}
          {topic.review && topic.review !== 'pending' && (
            <small>Clinically reviewed by {topic.review.by} · <time dateTime={topic.review.on}>{topic.review.on}</time></small>
          )}
          {topic.sections.map(section => (
            <section key={section.heading}>
              <h2>{section.heading}</h2>
              <p>{section.text}</p>
            </section>
          ))}
          <section>
            <h2>{topic.sources.length === 1 ? 'Source' : 'Sources'}</h2>
            {topic.sources.map(source => (
              <a key={source.url} className="learn-source" href={source.url} target="_blank" rel="noopener noreferrer">
                {source.label} <ExternalLink size={14} aria-hidden="true" /> (opens online)
              </a>
            ))}
          </section>
        </article>
      ) : (
        <ul className="learn-topic-grid">
          {topics.map(item => (
            <li key={item.id}>
              <GuidePreview topic={item} onRead={() => onPage({ topic: item, fromTopics: true })} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
