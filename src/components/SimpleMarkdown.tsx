import React from 'react';

function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#0B1F3A]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const SimpleMarkdown: React.FC<{ text: string; className?: string }> = ({
  text,
  className = '',
}) => {
  const lines = text.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    elements.push(
      <ul key={`${keyPrefix}-list`} className="list-disc pl-5 space-y-1 text-slate-700">
        {listItems.map((item, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInlineBold(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`line-${index}`);
      return;
    }

    if (/^#{1,3}\s+/.test(line)) {
      flushList(`line-${index}`);
      const headingText = line.replace(/^#{1,3}\s+/, '');
      elements.push(
        <h4 key={`h-${index}`} className="text-sm font-bold text-[#0B1F3A] pt-1">
          {renderInlineBold(headingText)}
        </h4>
      );
      return;
    }

    if (/^[-*•]\s+/.test(line)) {
      listItems.push(line.replace(/^[-*•]\s+/, ''));
      return;
    }

    if (/^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^\d+\.\s+/, ''));
      return;
    }

    flushList(`line-${index}`);
    elements.push(
      <p key={`p-${index}`} className="leading-relaxed text-slate-700">
        {renderInlineBold(line)}
      </p>
    );
  });

  flushList('end');

  return <div className={`space-y-2 text-sm ${className}`}>{elements}</div>;
};
