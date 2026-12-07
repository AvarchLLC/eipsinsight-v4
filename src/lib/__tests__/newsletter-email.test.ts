import { describe, it, expect } from 'vitest';
import { markdownToEmailHtml, renderNewsletterEmail } from '@/lib/newsletter-email';

describe('newsletter-email renderer', () => {
  it('converts markdown headings, lists, bold, and relative links to HTML', () => {
    const html = markdownToEmailHtml(
      '## Weekly Update\n\nCheck **EIP-7702** at [standards](/standards).\n\n- Item one\n- Item two'
    );
    expect(html).toContain('<h2');
    expect(html).toContain('Weekly Update');
    expect(html).toContain('<strong');
    expect(html).toContain('https://eipsinsight.com/standards');
    expect(html).toContain('<ul');
    expect(html).toContain('<li');
  });

  it('escapes raw HTML in subject and includes unsubscribe link when provided', () => {
    const html = renderNewsletterEmail({
      subject: 'Update <Test>',
      previewText: 'Preview snippet',
      bodyMarkdown: 'Hello world',
      unsubscribeUrl: 'https://eipsinsight.com/newsletter/unsubscribe?token=abc',
    });
    expect(html).toContain('Update &lt;Test&gt;');
    expect(html).toContain('Preview snippet');
    expect(html).toContain('Unsubscribe');
    expect(html).toContain('token=abc');
  });
});
