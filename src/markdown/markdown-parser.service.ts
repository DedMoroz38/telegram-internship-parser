/* eslint-disable */
import { Injectable, Logger } from '@nestjs/common';
import {
  InternshipDto,
  ParsedInternshipRow,
} from '../internship/dto/internship.dto';

interface TableRow {
  type: 'tableRow';
  children: TableCell[];
}

interface TableCell {
  type: 'tableCell';
  children: unknown[];
}

function isTableRowNode(node: unknown): node is TableRow {
  const n = node as { type?: unknown; children?: unknown } | null | undefined;
  return !!n && n.type === 'tableRow' && Array.isArray(n.children);
}

function isTextNode(node: unknown): node is { type: 'text'; value: string } {
  const n = node as { type?: unknown; value?: unknown } | null | undefined;
  return !!n && n.type === 'text' && typeof n.value === 'string';
}

function isLinkNode(node: unknown): node is { type: 'link'; url: string; children?: unknown[] } {
  const n = node as { type?: unknown; url?: unknown } | null | undefined;
  return !!n && n.type === 'link' && typeof n.url === 'string';
}

@Injectable()
export class MarkdownParserService {
  private readonly logger = new Logger(MarkdownParserService.name);

  /**
   * Parse markdown content and extract internship data from tables
   */
  async parseInternships(markdownContent: string): Promise<InternshipDto[]> {
    try {
      // Dynamic ESM loader to avoid require() on ESM modules in CJS output
      const dynamicImport = new Function('s', 'return import(s)') as (
        s: string,
      ) => Promise<unknown>;

      const [unifiedMod, remarkParseMod, remarkGfmMod, visitMod] =
        await Promise.all([
          dynamicImport('unified'),
          dynamicImport('remark-parse'),
          dynamicImport('remark-gfm'),
          dynamicImport('unist-util-visit'),
        ]);

      const unifiedFn = (unifiedMod as any)?.unified ?? (unifiedMod as any)?.default;
      const remarkParsePlugin = (remarkParseMod as any)?.default ?? remarkParseMod;
      const remarkGfmPlugin = (remarkGfmMod as any)?.default ?? remarkGfmMod;
      const visit = (visitMod as any)?.visit ?? (visitMod as any)?.default ?? visitMod;

      const processor = (unifiedFn as any)()
        .use(remarkParsePlugin as any)
        .use(remarkGfmPlugin as any);

      const ast = (processor as any).parse(markdownContent);
      const tableRows: ParsedInternshipRow[] = [];


      const onlyValid = ast.children.filter((node: any) => {
        return node.type === 'html' && node.value.includes('<table');
      });

      console.log(onlyValid);

      // Visit all markdown table nodes (GFM tables)
      (visit as any)(ast, 'table', (node: unknown) => {
        console.log(node);
        const n = node as { children?: unknown[] } | null | undefined;
        if (Array.isArray(n?.children) && n.children.length > 1) {
          // Skip header row (first row)
          const dataRows = n.children.slice(1) as unknown[];

          for (const row of dataRows) {
            if (isTableRowNode(row)) {
              const parsedRow = this.parseTableRow(row);
              if (parsedRow) {
                tableRows.push(parsedRow);
              }
            }
          }
        }
      });

      // Parse raw HTML <table> nodes using remark-rehype + rehype-raw to build HAST
      try {
        const [remarkRehypeMod, rehypeRawMod] = await Promise.all([
          dynamicImport('remark-rehype'),
          dynamicImport('rehype-raw'),
        ]);

        const remarkRehypePlugin =
          (remarkRehypeMod as any)?.default ?? remarkRehypeMod;
        const rehypeRawPlugin = (rehypeRawMod as any)?.default ?? rehypeRawMod;

        const htmlProcessor = (unifiedFn as any)()
          .use(remarkParsePlugin as any)
          .use(remarkGfmPlugin as any)
          .use(remarkRehypePlugin as any, { allowDangerousHtml: true })
          .use(rehypeRawPlugin as any);

        const mdRoot = (htmlProcessor as any).parse(markdownContent);
        const hastRoot = await (htmlProcessor as any).run(mdRoot);

        // Visit all HAST <table> elements that originated from raw HTML
        (visit as any)(
          hastRoot,
          'element',
          (node: any) => {
            if (!node || node.tagName !== 'table') return;

            // Find tbody or use table children directly
            const tableChildren: any[] = Array.isArray(node.children)
              ? node.children
              : [];
            const tbodies = tableChildren.filter(
              (c: any) => c.type === 'element' && c.tagName === 'tbody',
            );
            const sectionNodes = tbodies.length > 0 ? tbodies : tableChildren;

            // Collect all <tr> rows excluding header rows
            const rows: any[] = [];
            for (const section of sectionNodes) {
              const candidates: any[] = Array.isArray(section?.children)
                ? section.children
                : [];
              for (const ch of candidates) {
                if (ch?.type === 'element' && ch.tagName === 'tr') {
                  rows.push(ch);
                }
              }
            }

            for (const tr of rows) {
              const cells: any[] = Array.isArray(tr.children)
                ? tr.children.filter(
                    (c: any) => c.type === 'element' && c.tagName === 'td',
                  )
                : [];

              // Skip header-like rows
              const hasTh = Array.isArray(tr.children)
                ? tr.children.some(
                    (c: any) => c.type === 'element' && c.tagName === 'th',
                  )
                : false;
              if (hasTh || cells.length < 4) continue;

              const company = this.extractTextFromHastNode(cells[0]).trim();
              const role = this.extractTextFromHastNode(cells[1]).trim();
              const location = this.extractTextFromHastNode(cells[2]).trim();

              // Prefer application link from 4th cell; fallback to any link in the row
              let applicationUrl = this.findFirstLinkInHast(cells[3]);
              if (!applicationUrl) {
                applicationUrl = this.findFirstLinkInHast(tr) || '';
              }

              // Age label usually in 5th cell if present
              const ageLabel =
                cells.length > 4
                  ? this.extractTextFromHastNode(cells[4]).trim()
                  : undefined;

              if (!company || !role || !location || !applicationUrl) continue;

              // Filter by age <= 3 days inclusive when age label exists
              if (!this.isAgeWithinThreeDays(ageLabel)) continue;

              tableRows.push(
                new ParsedInternshipRow(
                  company,
                  role,
                  location,
                  applicationUrl,
                  ageLabel && ageLabel !== '-' ? ageLabel : undefined,
                ),
              );
            }
          },
        );
      } catch (htmlParseError) {
        this.logger.warn('Failed to parse HTML tables:', htmlParseError);
      }

      // Apply 3d age filter on any rows collected via markdown tables as well
      const filteredRows = tableRows.filter((row) =>
        this.isAgeWithinThreeDays(row.ageLabel),
      );

      // Group rows by company and role to handle multiple locations/URLs
      const internshipMap = new Map<string, InternshipDto>();

      for (const row of filteredRows) {
        const key = `${row.company}|${row.role}`;

        if (internshipMap.has(key)) {
          const existing = internshipMap.get(key)!;

          // Add location if not already present
          if (!existing.locations.includes(row.location)) {
            existing.locations.push(row.location);
          }

          // Add application URL if not already present
          if (!existing.applyUrls.includes(row.applicationUrl)) {
            existing.applyUrls.push(row.applicationUrl);
          }
        } else {
          internshipMap.set(
            key,
            new InternshipDto(
              row.company,
              row.role,
              [row.location],
              [row.applicationUrl],
              row.ageLabel,
            ),
          );
        }
      }

      const internships = Array.from(internshipMap.values());
      this.logger.log(
        `Parsed ${internships.length} unique internships from ${filteredRows.length} table rows (after 3d filter)`,
      );

      return internships;
    } catch (error) {
      this.logger.error('Error parsing markdown:', error);
      return [];
    }
  }

  /**
   * Parse a single table row into internship data
   */
  private parseTableRow(row: TableRow): ParsedInternshipRow | null {
    try {
      const cells = row.children as TableCell[];

      // Expected format: Company | Role | Location | Application | Age (optional)
      if (cells.length < 4) {
        return null;
      }

      const company = this.extractTextFromCell(cells[0]).trim();
      const role = this.extractTextFromCell(cells[1]).trim();
      const location = this.extractTextFromCell(cells[2]).trim();
      const applicationUrl = this.extractLinkFromCell(cells[3]);
      const ageLabel =
        cells.length > 4
          ? this.extractTextFromCell(cells[4]).trim()
          : undefined;

      // Skip empty or invalid rows
      if (!company || !role || !location || !applicationUrl) {
        return null;
      }

      // Skip header-like rows
      if (
        company.toLowerCase().includes('company') ||
        role.toLowerCase().includes('role') ||
        location.toLowerCase().includes('location')
      ) {
        return null;
      }

      return new ParsedInternshipRow(
        company,
        role,
        location,
        applicationUrl,
        ageLabel && ageLabel !== '-' ? ageLabel : undefined,
      );
    } catch (error) {
      this.logger.warn('Error parsing table row:', error);
      return null;
    }
  }

  /**
   * Extract plain text from a table cell
   */
  private extractTextFromCell(cell: TableCell): string {
    if (!cell || !cell.children) return '';

    const texts: string[] = [];

    const extractText = (node: unknown): void => {
      if (isTextNode(node)) {
        texts.push((node as { value: string }).value);
      } else {
        const n = node as { children?: unknown[] } | null | undefined;
        if (Array.isArray(n?.children)) {
          for (const child of n.children as unknown[]) {
            extractText(child);
          }
        }
      }
    };

    for (const child of cell.children as unknown[]) {
      extractText(child);
    }

    return texts.join(' ').trim();
  }

  /**
   * Extract URL from a table cell (looking for links)
   */
  private extractLinkFromCell(cell: TableCell): string {
    if (!cell || !cell.children) return '';

    // First, look for link nodes
    for (const child of cell.children as unknown[]) {
      if (isLinkNode(child)) {
        return (child as { url: string }).url;
      }

      // Check nested children
      const c = child as { children?: unknown[] } | null | undefined;
      if (Array.isArray(c?.children)) {
        for (const nestedChild of c.children as unknown[]) {
          if (isLinkNode(nestedChild)) {
            return (nestedChild as { url: string }).url;
          }
        }
      }
    }

    // If no link found, extract text and check if it's a URL
    const text = this.extractTextFromCell(cell);
    if (text.startsWith('http://') || text.startsWith('https://')) {
      return text;
    }

    // Return text as fallback (might be a relative URL or application instructions)
    return text || '';
  }

  /**
   * Extract plain text from a HAST node
   */
  private extractTextFromHastNode(node: any): string {
    if (!node) return '';
    const texts: string[] = [];

    const walk = (n: any) => {
      if (!n) return;
      if (n.type === 'text' && typeof n.value === 'string') {
        texts.push(n.value);
        return;
      }
      const children: any[] = Array.isArray(n.children) ? n.children : [];
      for (const c of children) walk(c);
    };

    walk(node);
    return texts.join(' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * Find first anchor href within a HAST node
   */
  private findFirstLinkInHast(node: any): string {
    if (!node) return '';
    let href = '';
    const walk = (n: any) => {
      if (href) return; // early exit
      if (n?.type === 'element' && n.tagName === 'a') {
        const props = (n as any).properties || {};
        if (props && typeof props.href === 'string' && props.href.length > 0) {
          href = props.href;
          return;
        }
      }
      const children: any[] = Array.isArray(n?.children) ? n.children : [];
      for (const c of children) walk(c);
    };
    walk(node);
    return href;
  }

  /**
   * Check if age label is within 3 days inclusive
   */
  private isAgeWithinThreeDays(ageLabel?: string): boolean {
    if (!ageLabel) return false;
    const label = ageLabel.trim().toLowerCase();
    if (!label || label === '-') return false;
    if (label.includes('new') || label.includes('today')) return true;
    const match = label.match(/(\d+)\s*([dhm])/);
    if (!match) return false;
    const value = parseInt(match[1], 10);
    const unit = match[2];
    if (unit === 'd') return value <= 3;
    if (unit === 'h' || unit === 'm') return true; // treat hours/minutes as within 0 days
    return false;
  }

  /**
   * Validate internship data
   */
  private isValidInternship(internship: InternshipDto): boolean {
    return !!(
      internship.company &&
      internship.role &&
      internship.locations.length > 0 &&
      internship.applyUrls.length > 0 &&
      internship.locations.every((loc) => loc.trim().length > 0) &&
      internship.applyUrls.every((url) => url.trim().length > 0)
    );
  }

  /**
   * Clean and normalize internship data
   */
  private cleanInternshipData(internships: InternshipDto[]): InternshipDto[] {
    return internships
      .filter((internship) => this.isValidInternship(internship))
      .map((internship) => {
        // Clean company name
        internship.company = internship.company
          .replace(/[^\w\s&.-]/g, '')
          .trim();

        // Clean role
        internship.role = internship.role.replace(/[^\w\s&.-]/g, '').trim();

        // Clean locations
        internship.locations = internship.locations
          .map((loc) => loc.replace(/[^\w\s,.-]/g, '').trim())
          .filter((loc) => loc.length > 0);

        // Ensure URLs are properly formatted
        internship.applyUrls = internship.applyUrls
          .map((url) => {
            url = url.trim();
            if (
              url &&
              !url.startsWith('http://') &&
              !url.startsWith('https://')
            ) {
              // Handle relative URLs or add https:// if it looks like a domain
              if (url.includes('.') && !url.includes(' ')) {
                return `https://${url}`;
              }
            }
            return url;
          })
          .filter((url) => url.length > 0);

        return internship;
      });
  }
}
