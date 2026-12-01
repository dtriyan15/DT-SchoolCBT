import React, { useEffect, useMemo, useRef } from 'react';
import katex from 'katex';

interface KatexRendererProps {
  content: string;
  className?: string;
}

type Segment =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'math'; value: string; display: boolean };

function parseSegments(input: string): Segment[] {
  if (!input) return [];
  const segments: Segment[] = [];
  // Match $$...$$, \[...\], $...$, \(...\), or **...**
  const regex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$(?:\\.|[^$\n])+?\$|\\\([\s\S]+?\\\)|\*\*[^*\n]+?\*\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: input.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      segments.push({ kind: 'math', value: token.slice(2, -2).trim(), display: true });
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      segments.push({ kind: 'math', value: token.slice(2, -2).trim(), display: true });
    } else if (token.startsWith('$') && token.endsWith('$')) {
      segments.push({ kind: 'math', value: token.slice(1, -1).trim(), display: false });
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      segments.push({ kind: 'math', value: token.slice(2, -2).trim(), display: false });
    } else if (token.startsWith('**') && token.endsWith('**')) {
      segments.push({ kind: 'bold', value: token.slice(2, -2) });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ kind: 'text', value: input.slice(lastIndex) });
  }
  return segments;
}

const MathNode: React.FC<{ expr: string; display: boolean }> = ({ expr, display }) => {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    try {
      katex.render(expr, ref.current, {
        displayMode: display,
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch {
      if (ref.current) {
        ref.current.textContent = expr;
      }
    }
  }, [expr, display]);

  return (
    <span
      ref={ref}
      className={display ? 'block my-2 overflow-x-auto' : 'inline-block align-middle mx-0.5'}
    />
  );
};

export const KatexRenderer: React.FC<KatexRendererProps> = ({ content, className = '' }) => {
  const segments = useMemo(() => parseSegments(content), [content]);

  return (
    <span className={`whitespace-pre-wrap leading-relaxed ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'math') {
          return <MathNode key={idx} expr={seg.value} display={seg.display} />;
        }
        if (seg.kind === 'bold') {
          return (
            <strong key={idx} className="font-semibold text-white">
              {seg.value}
            </strong>
          );
        }
        return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
      })}
    </span>
  );
};
