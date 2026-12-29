import { useLayoutEffect, useRef } from 'react'
import { ArrowLeft, ChevronRight, ExternalLink } from 'lucide-react'
import { daysBetween } from './dates'
import { topics, type Topic } from './learnContent'
import './learn.css'

export type LearnPage = 'topics' | { topic: Topic; fromTopics: boolean }
export type OpenLearn = (page: LearnPage, triggerId: string) => void

const periodPainTopic = topics.find(topic => topic.id === 'period-pain')

export function CrampsGuideCard({ onOpen }: { onOpen: OpenLearn }) {
  if (!periodPainTopic) return null

  const triggerId = 'learn-cramps-guide'
  return (
    <section className="card learn-card" aria-labelledby="learn-cramps-title">
      <h2 className="learn-preview-title" id="learn-cramps-title">Period cramps</h2>
      <p className="learn-related-preview">Learn about possible causes of period cramps and when to seek care.</p>
      <div className="learn-card-footer">
        <button
          id={triggerId}
          type="button"
          className="btn-outline learn-guide-link"
          onClick={() => onOpen({ topic: periodPainTopic, fromTopics: false }, triggerId)}
        >
          Read about period cramps <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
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
          {topic.review && (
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
