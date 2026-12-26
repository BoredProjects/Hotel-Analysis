'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/*
 * A step-by-step guided tour of the dashboard.
 *
 * Steps point at elements by their data-tour attribute. When a step needs the
 * dashboard in a certain state (a hotel selected, a chart open), it clicks the
 * real control, so the tour never reaches into the dashboard's own state.
 */

interface TourStep {
  title: string;
  body: string;
  /** data-tour id of the element to highlight. Omit for a centered card. */
  target?: string;
  /** data-tour id that must exist before Next is enabled (e.g. data loaded). */
  waitFor?: string;
  /** This step is about the open chart: if the visitor closes it, move on. */
  needsChart?: boolean;
  /** Runs when the user clicks Next on this step. */
  onNext?: () => void;
  /** Runs when the user clicks Back on this step. */
  onBack?: () => void;
}

type Rect = { top: number; left: number; width: number; height: number };

const find = (id: string) => document.querySelector<HTMLElement>(`[data-tour="${id}"]`);
const click = (id: string) => find(id)?.click();

const STEPS: TourStep[] = [
  {
    title: 'Welcome to the Hotel Analytics Dashboard',
    body: 'This dashboard analyses booking records for two hotels, a city hotel and a resort, from 2015 to 2017. This short tour shows you everything it can do. It takes about a minute.',
  },
  {
    target: 'properties',
    title: 'Choose a property',
    body: 'Start by picking a hotel. Each one has its own set of figures and charts. Click Next and we’ll open one for you.',
    onNext: () => {
      if (!document.querySelector('.list-item-button.selected')) click('first-hotel');
    },
  },
  {
    target: 'breakdown',
    waitFor: 'metric-revenue',
    title: 'The breakdown',
    body: 'Twelve key figures for the selected hotel, calculated from every booking: volume, cancellations, revenue, pricing, guest loyalty and where guests come from. Red marks rates that are unusually high; green marks healthy ones.',
  },
  {
    target: 'metric-revenue',
    title: 'Hover for details',
    body: 'Not sure what a figure means? Hover over any card to see how it’s calculated. Try it on this one.',
  },
  {
    target: 'metric-bookings',
    title: 'Charts behind the numbers',
    body: 'Cards marked 📊 (Total Bookings, Cancellations and Room Mismatch Rate) open a chart over time. Click Next to open the Total Bookings chart.',
    onNext: () => click('metric-bookings'),
  },
  {
    target: 'chart',
    needsChart: true,
    title: 'Reading the chart',
    body: 'Each point is the number of bookings arriving on that day. Move your cursor across the chart to see the exact date and count.',
    onBack: () => click('chart-close'),
  },
  {
    target: 'chart-toggle',
    needsChart: true,
    title: 'Days or months',
    body: 'Switch to Months to smooth out the day-to-day noise and see the seasonal pattern more clearly.',
    onNext: () => click('chart-close'),
  },
  {
    target: 'compare-button',
    title: 'Compare the hotels',
    body: 'Choose Compare both to see the two hotels side by side: each card shows both values, and the charts draw both hotels on the same axes.',
    onBack: () => click('metric-bookings'),
  },
  {
    target: 'tour-button',
    title: 'You’re all set',
    body: 'Try the other hotel, the comparison, or the Cancellations and Room Mismatch charts. You can replay this tour any time with this button.',
  },
];

const CARD_WIDTH = 320;
const GAP = 14;    // space between the highlighted element and the card
const MARGIN = 12; // minimum space between the card and the window edge
const PAD = 6;     // space between the element and the highlight outline

function sameRect(a: Rect | null, b: Rect | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;
}

/** Places the card below, above, right or left of the target, whichever fits first. */
function placeCard(rect: Rect | null, cardHeight: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_WIDTH, vw - MARGIN * 2);
  const clampX = (x: number) => Math.min(Math.max(x, MARGIN), vw - width - MARGIN);
  const clampY = (y: number) => Math.min(Math.max(y, MARGIN), vh - cardHeight - MARGIN);

  if (!rect) return { top: (vh - cardHeight) / 2, left: (vw - width) / 2, width };

  const centeredX = clampX(rect.left + rect.width / 2 - width / 2);
  const bottom = rect.top + rect.height;
  const right = rect.left + rect.width;

  if (bottom + GAP + cardHeight <= vh - MARGIN) return { top: bottom + GAP, left: centeredX, width };
  if (rect.top - GAP - cardHeight >= MARGIN) return { top: rect.top - GAP - cardHeight, left: centeredX, width };
  if (right + GAP + width <= vw - MARGIN) return { top: clampY(rect.top), left: right + GAP, width };
  if (rect.left - GAP - width >= MARGIN) return { top: clampY(rect.top), left: rect.left - GAP - width, width };
  // Nothing fits beside the target: overlap its lower edge.
  return { top: vh - cardHeight - MARGIN * 2, left: centeredX, width };
}

export default function Tour({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [ready, setReady] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [cardHeight, setCardHeight] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const scrolledStep = useRef<number | null>(null);

  const step = STEPS[index];
  const isFirst = index === 0;
  const isLast = index === STEPS.length - 1;

  // Track the target's position. Polling also covers data loading in, the
  // chart modal opening, and layout shifts that fire no event.
  useEffect(() => {
    const measure = () => {
      if (step.needsChart && !find('chart')) {
        setIndex(STEPS.findIndex((s, i) => i > index && !s.needsChart));
        return;
      }
      const el = step.target ? find(step.target) : null;
      let next: Rect | null = null;
      if (el) {
        if (scrolledStep.current !== index) {
          el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          scrolledStep.current = index;
        }
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          next = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
        }
      }
      setRect(prev => (sameRect(prev, next) ? prev : next));
      const isReady = !step.waitFor || !!find(step.waitFor);
      setReady(isReady);
      setLoadFailed(!isReady && !!find('retry-button'));
      const h = cardRef.current?.offsetHeight ?? 0;
      setCardHeight(prev => (prev === h ? prev : h));
    };

    const frame = requestAnimationFrame(measure);
    const interval = setInterval(measure, 100);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(interval);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step, index]);

  // Keep keyboard focus on the main button, so Enter moves through the tour.
  // Until it's measured the card is transparent rather than visibility: hidden,
  // because browsers don't focus hidden buttons.
  const canContinue = ready || loadFailed;
  useEffect(() => {
    if (canContinue) primaryRef.current?.focus({ preventScroll: true });
  }, [canContinue, index]);

  const goNext = useCallback(() => {
    if (loadFailed) {
      click('retry-button');
      return;
    }
    if (!ready) return;
    if (isLast) return onClose();
    step.onNext?.();
    setIndex(i => i + 1);
  }, [ready, loadFailed, isLast, onClose, step]);

  const goBack = useCallback(() => {
    if (isFirst) return;
    step.onBack?.();
    setIndex(i => i - 1);
  }, [isFirst, step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, goNext, goBack]);

  const card = placeCard(rect, cardHeight);

  return (
    <div className='tour-root'>
      {rect ? (
        <div
          className='tour-spotlight'
          style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
        />
      ) : (
        <div className='tour-backdrop' />
      )}

      <div
        ref={cardRef}
        className='tour-card'
        role='dialog'
        aria-labelledby='tour-title'
        aria-describedby='tour-body'
        style={{ top: card.top, left: card.left, width: card.width, opacity: cardHeight ? 1 : 0 }}
      >
        <div className='tour-progress' aria-label={`Step ${index + 1} of ${STEPS.length}`}>
          {STEPS.map((_, i) => (
            <span key={i} className={`tour-dot ${i === index ? 'tour-dot-active' : ''}`} />
          ))}
        </div>
        <h2 id='tour-title' className='tour-title'>{step.title}</h2>
        <p id='tour-body' className='tour-body'>{step.body}</p>
        {!ready && (
          <p className='tour-waiting' role='status'>
            {loadFailed ? 'The data didn’t load. The server may be starting up.' : 'Loading data…'}
          </p>
        )}

        <div className='tour-actions'>
          {!isLast && (
            <button className='tour-skip' onClick={onClose}>Skip tour</button>
          )}
          <div className='tour-nav'>
            {!isFirst && (
              <button className='tour-btn' onClick={goBack}>Back</button>
            )}
            <button ref={primaryRef} className='tour-btn tour-btn-primary' onClick={goNext} disabled={!canContinue}>
              {loadFailed ? 'Retry' : isFirst ? 'Start tour' : isLast ? 'Finish' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
