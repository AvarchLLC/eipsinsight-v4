function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatInlineMarkdown(raw: string): string {
  let out = escapeHtml(raw);
  // Inline code
  out = out.replace(
    /`([^`]+)`/g,
    '<code style="background:#f1f5f3;color:#0f5e4d;padding:2px 5px;border-radius:3px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;">$1</code>'
  );
  // Bold
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong style="color:#111815;font-weight:600;">$1</strong>');
  // Italic
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  // Links [label](url) — resolve relative paths to eipsinsight.com
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, href: string) => {
    const safeHref = href.startsWith('/') ? `https://eipsinsight.com${href}` : href;
    if (!/^https?:\/\//i.test(safeHref)) return label;
    return `<a href="${escapeHtml(safeHref)}" style="color:#0f5e4d;text-decoration:underline;font-weight:500;" target="_blank" rel="noreferrer">${label}</a>`;
  });
  return out;
}

/** Convert simple Markdown (headings, paragraphs, lists, blockquotes, links) to email-safe HTML. */
export function markdownToEmailHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: string[] = [];
  let listItems: string[] = [];

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push(
        `<ul style="margin:12px 0 16px;padding-left:20px;color:#2c3832;font-size:15px;line-height:1.65;">${listItems.join('')}</ul>`
      );
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    if (line === '---' || line === '***') {
      flushList();
      blocks.push('<hr style="border:none;border-top:1px solid #dfe6e2;margin:24px 0;" />');
      continue;
    }

    const h1 = line.match(/^#\s+(.+)/);
    if (h1) {
      flushList();
      blocks.push(
        `<h1 style="margin:20px 0 10px;font-family:Georgia,serif;font-size:26px;line-height:1.2;color:#111815;">${formatInlineMarkdown(h1[1])}</h1>`
      );
      continue;
    }

    const h2 = line.match(/^##\s+(.+)/);
    if (h2) {
      flushList();
      blocks.push(
        `<h2 style="margin:22px 0 8px;font-family:Georgia,serif;font-size:20px;line-height:1.25;color:#111815;border-bottom:1px solid #e6ece9;padding-bottom:6px;">${formatInlineMarkdown(h2[1])}</h2>`
      );
      continue;
    }

    const h3 = line.match(/^###\s+(.+)/);
    if (h3) {
      flushList();
      blocks.push(
        `<h3 style="margin:16px 0 6px;font-size:16px;font-weight:700;color:#111815;">${formatInlineMarkdown(h3[1])}</h3>`
      );
      continue;
    }

    const quote = line.match(/^>\s+(.+)/);
    if (quote) {
      flushList();
      blocks.push(
        `<blockquote style="margin:14px 0;padding:10px 14px;border-left:3px solid #10b981;background:#f5f8f6;color:#2c3832;font-size:14px;line-height:1.6;">${formatInlineMarkdown(quote[1])}</blockquote>`
      );
      continue;
    }

    const li = line.match(/^[-*]\s+(.+)/);
    if (li) {
      listItems.push(`<li style="margin:5px 0;">${formatInlineMarkdown(li[1])}</li>`);
      continue;
    }

    flushList();
    blocks.push(
      `<p style="margin:0 0 14px;color:#2c3832;font-size:15px;line-height:1.68;">${formatInlineMarkdown(line)}</p>`
    );
  }

  flushList();
  return blocks.join('\n');
}

export function renderNewsletterEmail(params: {
  subject: string;
  previewText?: string | null;
  bodyMarkdown: string;
  unsubscribeUrl?: string | null;
}): string {
  const { subject, previewText, bodyMarkdown, unsubscribeUrl } = params;
  const bodyHtml = markdownToEmailHtml(bodyMarkdown);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f7f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111815;">
  ${previewText ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(previewText)}</div>` : ''}
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f7f5;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #dbe3df;border-radius:6px;overflow:hidden;">
          <tr>
            <td style="height:4px;background:#10b981;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:24px 32px 16px;border-bottom:1px solid #e6ece9;">
              <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#0f5e4d;">
                EIPSINSIGHT DISPATCH
              </div>
              <div style="margin-top:8px;font-family:Georgia,serif;font-size:24px;font-weight:700;line-height:1.2;color:#111815;">
                ${escapeHtml(subject)}
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 32px 16px;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 32px 24px;background:#f8faf9;border-top:1px solid #e6ece9;font-size:12px;line-height:1.5;color:#5c6b64;">
              <div style="font-weight:600;color:#111815;">EIPsInsight.com</div>
              <div style="margin-top:4px;">
                Ethereum standards, governance, and network upgrade intelligence.
              </div>
              <div style="margin-top:10px;">
                <a href="https://eipsinsight.com" style="color:#0f5e4d;text-decoration:underline;">Open EIPsInsight</a>
                ${
                  unsubscribeUrl
                    ? ` &nbsp;·&nbsp; <a href="${escapeHtml(unsubscribeUrl)}" style="color:#5c6b64;text-decoration:underline;">Unsubscribe</a>`
                    : ''
                }
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
