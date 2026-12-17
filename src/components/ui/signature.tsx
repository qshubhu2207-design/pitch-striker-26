'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/src/lib/utils';
import {
  computeSignatureLayout,
  loadSignatureFont,
  type SignatureLayoutResult,
  type SignatureSegment,
} from '@/src/lib/signatureUtils';

export interface SignatureProps {
  /** Text to generate signature for */
  text?: string;
  /** Optional multi-colored text segments sharing one typographic baseline */
  segments?: SignatureSegment[];
  /** Color of the signature path */
  color?: string;
  /** Font size of the signature */
  fontSize?: number;
  /** Animation duration per glyph in seconds */
  duration?: number;
  /** Delay before animation starts in seconds */
  delay?: number;
  /** Stagger delay between consecutive glyphs in seconds */
  charDelay?: number;
  /** Additional CSS classes */
  className?: string;
  /** Only animate when in view */
  inView?: boolean;
  /** Only animate once */
  once?: boolean;
  /** Custom font URL to load */
  fontUrl?: string;
  /** Optional accessible label */
  ariaLabel?: string;
}

export function Signature({
  text = 'Signature',
  segments,
  color = 'currentColor',
  fontSize = 32,
  duration = 1.5,
  delay = 0,
  charDelay = 0.2,
  className,
  inView = false,
  once = true,
  fontUrl,
  ariaLabel,
}: SignatureProps) {
  const [layout, setLayout] = useState<SignatureLayoutResult | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const maskId = `signature-reveal-${useId().replace(/:/g, '')}`;

  const resolvedSegments = useMemo<SignatureSegment[]>(
    () => (segments && segments.length > 0 ? segments : [{ text, color }]),
    [segments, text, color]
  );

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    let active = true;
    loadSignatureFont(fontUrl)
      .then((font) => {
        if (!active) return;
        setLayout(computeSignatureLayout(font, resolvedSegments, fontSize));
      })
      .catch((error) => {
        console.error('Signature component font load error:', error);
        if (active) setLayout(null);
      });
    return () => {
      active = false;
    };
  }, [resolvedSegments, fontSize, fontUrl]);

  const variants = {
    hidden: { pathLength: 0, opacity: 0 },
    visible: { pathLength: 1, opacity: 1 },
  };

  if (!layout) {
    return (
      <span
        className={cn(
          'inline-block select-none font-bold italic tracking-tight opacity-0',
          className
        )}
        style={{ fontSize, lineHeight: 1.05 }}
        aria-hidden="true"
      >
        {resolvedSegments.map((seg) => seg.text).join('')}
      </span>
    );
  }

  let animatedIndex = 0;

  return (
    <motion.svg
      key={`${resolvedSegments.map((s) => s.text).join('|')}-${fontSize}`}
      width={layout.width}
      height={layout.height}
      viewBox={layout.viewBox}
      fill="none"
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      className={cn('text-foreground overflow-visible', className)}
      initial={reduceMotion ? 'visible' : 'hidden'}
      whileInView={inView && !reduceMotion ? 'visible' : undefined}
      animate={inView && !reduceMotion ? undefined : 'visible'}
      viewport={{ once }}
    >
      <defs>
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x={layout.minX - fontSize}
          y={layout.minY - fontSize}
          width={layout.width + fontSize * 2}
          height={layout.height + fontSize * 2}
        >
          {layout.glyphs.map((glyph, i) => {
            if (glyph.isSpace) return null;
            const idx = animatedIndex++;
            const stepDelay = reduceMotion ? 0 : delay + idx * charDelay;
            const stepDuration = reduceMotion ? 0 : duration;
            return (
              <motion.path
                key={i}
                d={glyph.d}
                stroke="white"
                strokeWidth={fontSize * 0.48}
                fill="none"
                variants={variants}
                transition={{
                  pathLength: {
                    delay: stepDelay,
                    duration: stepDuration,
                    ease: 'easeInOut',
                  },
                  opacity: {
                    delay: stepDelay + 0.01,
                    duration: 0.01,
                  },
                }}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}
        </mask>
      </defs>

      {(() => {
        let traceIdx = 0;
        return layout.glyphs.map((glyph, i) => {
          if (glyph.isSpace) return null;
          const idx = traceIdx++;
          const stepDelay = reduceMotion ? 0 : delay + idx * charDelay;
          const stepDuration = reduceMotion ? 0 : duration;
          const strokeColor = glyph.color ?? color;
          return (
            <motion.path
              key={i}
              d={glyph.d}
              stroke={strokeColor}
              strokeWidth={1.6}
              fill="none"
              variants={variants}
              transition={{
                pathLength: {
                  delay: stepDelay,
                  duration: stepDuration,
                  ease: 'easeInOut',
                },
                opacity: {
                  delay: stepDelay + 0.01,
                  duration: 0.01,
                },
              }}
              vectorEffect="non-scaling-stroke"
              strokeLinecap="butt"
              strokeLinejoin="round"
            />
          );
        });
      })()}

      <g mask={`url(#${maskId})`}>
        {layout.glyphs.map((glyph, i) =>
          glyph.isSpace ? null : (
            <path key={i} d={glyph.d} fill={glyph.color ?? color} />
          )
        )}
      </g>
    </motion.svg>
  );
}
