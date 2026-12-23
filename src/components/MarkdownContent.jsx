import React, { useState, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Check, Copy } from 'lucide-react';

function extractTextFromChildren(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractTextFromChildren).join('');
  if (node && typeof node === 'object' && node.props?.children) {
    return extractTextFromChildren(node.props.children);
  }
  return '';
}

function CodeBlock({ className, children, ...props }) {
  const [copied, setCopied] = useState(false);
  const codeRef = useRef(null);

  const match = /language-([\w-]+)/.exec(className || '');
  const language = match ? match[1] : '';

  const handleCopy = async () => {
    const rawText = codeRef.current?.innerText || extractTextFromChildren(children);
    try {
      await navigator.clipboard.writeText(rawText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="my-4 overflow-hidden rounded-lg border border-[var(--code-border)] bg-[var(--code-bg)]">
      <div className="flex h-9 items-center justify-between border-b border-[var(--code-border)] bg-[var(--code-header)] px-3 text-[11.5px]">
        <span className="font-mono font-medium lowercase text-[var(--text-secondary)]">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex h-6 items-center gap-1.5 rounded px-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto px-4 py-3.5">
        <pre className="!m-0 !bg-transparent !p-0 text-[0.83rem] leading-[1.65]">
          <code ref={codeRef} className={className} {...props}>
            {children}
          </code>
        </pre>
      </div>
    </div>
  );
}

const markdownComponents = {
  pre({ children }) {
    return <>{children}</>;
  },
  code({ className, children, node, ...props }) {
    const isInline =
      !className &&
      !(node?.position?.start?.line !== node?.position?.end?.line) &&
      !String(children).includes('\n');
    if (isInline) {
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    }
    return (
      <CodeBlock className={className} {...props}>
        {children}
      </CodeBlock>
    );
  },
  a({ href, children, ...props }) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
        {children}
      </a>
    );
  },
  table({ children, ...props }) {
    return (
      <div className="my-4 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <table {...props}>{children}</table>
      </div>
    );
  },
};

export function MarkdownContent({ content, streaming = false }) {
  return (
    <div className="myai-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: true, ignoreMissing: true }]]}
        components={markdownComponents}
      >
        {content || ''}
      </ReactMarkdown>
      {streaming && <span className="stream-cursor" aria-hidden="true" />}
    </div>
  );
}
