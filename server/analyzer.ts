import * as cheerio from 'cheerio';
import type {
  AiAnalysisResult,
  AiTier,
  CategoryKey,
  ExtractedPageData,
  Finding,
  RoadmapItem,
  Severity,
} from '../src/types/audit.ts';
import { sanitizeUntrustedText, type SafeFetchResult } from './security.ts';

export interface DeterministicAuditOutput {
  extracted: ExtractedPageData;
  scores: Record<CategoryKey, number> & { overall: number };
  findings: Finding[];
}

const CTA_ACTION_PATTERN =
  /\b(get started|start|sign up|signup|try|book|schedule|request|demo|buy|shop|order|subscribe|download|contact|join|free trial|claim|explore|learn more|create account|upgrade)\b/i;

const GENERIC_LINK_PATTERN = /^(click here|here|read more|more|learn more|link|details|view)$/i;

const SOCIAL_PROOF_PATTERN =
  /\b(testimonial|testimonials|trusted by|customers|reviews|case stud(y|ies)|rated|guarantee|money[- ]back|certified|iso\s?\d+|soc\s?2|gdpr|hipaa)\b/i;

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_PATTERN = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}/g;

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function analyzeHtmlDeterministically(fetchResult: SafeFetchResult): DeterministicAuditOutput {
  const $ = cheerio.load(fetchResult.html);
  const finalParsed = new URL(fetchResult.finalUrl);
  const originHost = finalParsed.hostname.replace(/^www\./i, '').toLowerCase();

  // Extract metadata before removing scripts/styles
  const rawTitle = $('head > title').first().text() || $('title').first().text() || '';
  const title = sanitizeUntrustedText(rawTitle, 200);
  const titleLength = title.length;

  const rawMetaDesc =
    $('meta[name="description"]').attr('content') ||
    $('meta[property="og:description"]').attr('content') ||
    '';
  const metaDescription = sanitizeUntrustedText(rawMetaDesc, 320);
  const metaDescriptionLength = metaDescription.length;

  const canonicalUrl = sanitizeUntrustedText($('link[rel="canonical"]').attr('href') || '', 400);
  const robotsMeta = sanitizeUntrustedText($('meta[name="robots"]').attr('content') || '', 150);
  const viewportMeta = sanitizeUntrustedText($('meta[name="viewport"]').attr('content') || '', 200);
  const htmlLang = sanitizeUntrustedText($('html').attr('lang') || '', 32);

  const hasOgTitle = Boolean($('meta[property="og:title"]').attr('content')?.trim());
  const hasOgDescription = Boolean($('meta[property="og:description"]').attr('content')?.trim());
  const hasOgImage = Boolean($('meta[property="og:image"]').attr('content')?.trim());

  // Performance & asset indicators from raw DOM
  const stylesheetCount = $('link[rel="stylesheet"]').length;
  const scriptElements = $('script');
  const scriptCount = scriptElements.length;
  let renderBlockingHeadScripts = 0;
  let inlineScriptBytes = 0;

  scriptElements.each((_, el) => {
    const src = $(el).attr('src');
    const type = ($(el).attr('type') || '').toLowerCase();
    const isExecutable = !type || type.includes('javascript') || type === 'module';
    if (src && isExecutable) {
      const inHead = $(el).parents('head').length > 0;
      const hasAsyncOrDefer = $(el).attr('async') !== undefined || $(el).attr('defer') !== undefined || type === 'module';
      if (inHead && !hasAsyncOrDefer) {
        renderBlockingHeadScripts += 1;
      }
    } else if (!src && isExecutable) {
      inlineScriptBytes += $(el).text().length;
    }
  });

  const inlineStyleTags = $('style').length;

  // Structured data (JSON-LD)
  const schemaTypes: string[] = [];
  let jsonLdCount = 0;
  let invalidJsonLdCount = 0;
  $('script[type="application/ld+json"]').each((_, el) => {
    jsonLdCount += 1;
    try {
      const parsed = JSON.parse($(el).text());
      const collectType = (obj: unknown) => {
        if (!obj || typeof obj !== 'object') return;
        if (Array.isArray(obj)) {
          obj.forEach(collectType);
          return;
        }
        const rec = obj as Record<string, unknown>;
        if (typeof rec['@type'] === 'string') {
          schemaTypes.push(sanitizeUntrustedText(rec['@type'], 60));
        } else if (Array.isArray(rec['@type'])) {
          rec['@type'].forEach((t) => {
            if (typeof t === 'string') schemaTypes.push(sanitizeUntrustedText(t, 60));
          });
        }
        if (Array.isArray(rec['@graph'])) {
          rec['@graph'].forEach(collectType);
        }
      };
      collectType(parsed);
    } catch {
      invalidJsonLdCount += 1;
    }
  });

  // Landmarks
  const hasMainLandmark = $('main, [role="main"]').length > 0;
  const hasHeaderLandmark = $('header, [role="banner"]').length > 0;
  const hasNavLandmark = $('nav, [role="navigation"]').length > 0;
  const hasFooterLandmark = $('footer, [role="contentinfo"]').length > 0;

  // Headings
  const outline: Array<{ level: number; text: string }> = [];
  const h1Texts: string[] = [];
  let h1Count = 0;
  let h2Count = 0;
  let h3Count = 0;
  let h4ToH6Count = 0;
  let skippedLevels = false;
  let prevLevel = 0;

  $('h1, h2, h3, h4, h5, h6').each((_, el) => {
    const tag = el.tagName.toLowerCase();
    const level = Number(tag.slice(1));
    const text = sanitizeUntrustedText($(el).text(), 140);
    if (level === 1) {
      h1Count += 1;
      if (text) h1Texts.push(text);
    } else if (level === 2) h2Count += 1;
    else if (level === 3) h3Count += 1;
    else h4ToH6Count += 1;

    if (prevLevel > 0 && level > prevLevel + 1) {
      skippedLevels = true;
    }
    prevLevel = level;
    if (outline.length < 24 && text) {
      outline.push({ level, text });
    }
  });

  // Images
  let totalImages = 0;
  let missingAlt = 0;
  let emptyAlt = 0;
  let missingDimensions = 0;
  let lazyLoaded = 0;
  const sampleMissingAltSrcs: string[] = [];

  $('img').each((_, el) => {
    totalImages += 1;
    const alt = $(el).attr('alt');
    const src = sanitizeUntrustedText($(el).attr('src') || $(el).attr('data-src') || '(no src)', 120);
    if (alt === undefined) {
      missingAlt += 1;
      if (sampleMissingAltSrcs.length < 5) sampleMissingAltSrcs.push(src);
    } else if (alt.trim() === '') {
      emptyAlt += 1;
    }
    if (!$(el).attr('width') || !$(el).attr('height')) {
      missingDimensions += 1;
    }
    if ($(el).attr('loading') === 'lazy') {
      lazyLoaded += 1;
    }
  });

  // Links
  let totalLinks = 0;
  let internalLinks = 0;
  let externalLinks = 0;
  let emptyLinkTextCount = 0;
  let genericAnchorCount = 0;
  let insecureBlankTargets = 0;
  let hasPrivacyLink = false;
  let hasTermsLink = false;

  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') || '').trim();
    if (!href || href.startsWith('#') || href.toLowerCase().startsWith('javascript:')) return;
    totalLinks += 1;

    const text = sanitizeUntrustedText($(el).text() || $(el).attr('aria-label') || $(el).find('img').attr('alt') || '', 120);
    if (!text) emptyLinkTextCount += 1;
    else if (GENERIC_LINK_PATTERN.test(text)) genericAnchorCount += 1;

    const lowerText = text.toLowerCase();
    const lowerHref = href.toLowerCase();
    if (lowerText.includes('privacy') || lowerHref.includes('privacy')) hasPrivacyLink = true;
    if (lowerText.includes('terms') || lowerHref.includes('terms')) hasTermsLink = true;

    const target = ($(el).attr('target') || '').toLowerCase();
    const rel = ($(el).attr('rel') || '').toLowerCase();
    if (target === '_blank' && !rel.includes('noopener') && !rel.includes('noreferrer')) {
      insecureBlankTargets += 1;
    }

    try {
      const resolved = new URL(href, fetchResult.finalUrl);
      const linkHost = resolved.hostname.replace(/^www\./i, '').toLowerCase();
      if (linkHost === originHost) internalLinks += 1;
      else externalLinks += 1;
    } catch {
      internalLinks += 1;
    }
  });

  // CTAs
  const ctaLabels: string[] = [];
  const aboveFoldCandidates: string[] = [];
  $('button, a[role="button"], input[type="submit"], a').each((idx, el) => {
    const tag = el.tagName.toLowerCase();
    const text = sanitizeUntrustedText(
      tag === 'input' ? ($(el).attr('value') || '') : $(el).text(),
      80
    );
    if (!text || text.length < 2) return;
    const className = ($(el).attr('class') || '').toLowerCase();
    const looksLikeButton =
      tag === 'button' ||
      tag === 'input' ||
      $(el).attr('role') === 'button' ||
      /\b(btn|button|cta)\b/.test(className);
    const hasActionVerb = CTA_ACTION_PATTERN.test(text);

    if (looksLikeButton || hasActionVerb) {
      if (!ctaLabels.includes(text) && ctaLabels.length < 20) {
        ctaLabels.push(text);
      }
      if (idx < 30 && !aboveFoldCandidates.includes(text) && aboveFoldCandidates.length < 5) {
        aboveFoldCandidates.push(text);
      }
    }
  });

  // Forms & labels
  const forms = $('form');
  const totalForms = forms.length;
  let totalInputs = 0;
  let unlabeledInputs = 0;
  let formsWithoutSubmit = 0;

  forms.each((_, formEl) => {
    const hasSubmit =
      $(formEl).find('button[type="submit"], input[type="submit"], button:not([type])').length > 0;
    if (!hasSubmit) formsWithoutSubmit += 1;
  });

  const labelForTargets = new Set<string>();
  $('label[for]').each((_, labelEl) => {
    const target = $(labelEl).attr('for')?.trim();
    if (target) labelForTargets.add(target);
  });

  $('input, textarea, select').each((_, inputEl) => {
    const type = ($(inputEl).attr('type') || 'text').toLowerCase();
    if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset') return;
    totalInputs += 1;

    const id = $(inputEl).attr('id')?.trim();
    const ariaLabel = $(inputEl).attr('aria-label')?.trim();
    const ariaLabelledBy = $(inputEl).attr('aria-labelledby')?.trim();
    const wrappedInLabel = $(inputEl).parents('label').length > 0;
    const hasForLabel = id ? labelForTargets.has(id) : false;

    if (!ariaLabel && !ariaLabelledBy && !wrappedInLabel && !hasForLabel) {
      unlabeledInputs += 1;
    }
  });

  // Mobile usability indicators
  const lowerViewport = viewportMeta.toLowerCase();
  const hasViewportMeta = Boolean(viewportMeta);
  const disablesZoom =
    lowerViewport.includes('user-scalable=no') ||
    lowerViewport.includes('user-scalable=0') ||
    /maximum-scale\s*=\s*1(\.0)?\b/.test(lowerViewport);

  let hasFixedWidthHints = false;
  let smallTextRiskCount = 0;
  $('[style]').each((_, el) => {
    const style = ($(el).attr('style') || '').toLowerCase();
    if (/min-width\s*:\s*\d{4,}px|width\s*:\s*\d{4,}px/.test(style)) {
      hasFixedWidthHints = true;
    }
    const fontMatch = style.match(/font-size\s*:\s*(\d+(?:\.\d+)?)px/);
    if (fontMatch && Number(fontMatch[1]) < 12) {
      smallTextRiskCount += 1;
    }
  });

  // Clean body text for word count & trust signals
  const $clean = cheerio.load(fetchResult.html);
  $clean('script, style, noscript, svg, template').remove();
  const bodyTextRaw = $clean('body').text() || $clean.root().text() || '';
  const cleanBodyText = sanitizeUntrustedText(bodyTextRaw, 12000);
  const words = cleanBodyText ? cleanBodyText.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const textToHtmlRatio = fetchResult.byteLength > 0
    ? Number(((cleanBodyText.length / fetchResult.byteLength) * 100).toFixed(1))
    : 0;

  const detectedEmails = Array.from(new Set(cleanBodyText.match(EMAIL_PATTERN) || [])).slice(0, 5);
  const phoneMatches = cleanBodyText.match(PHONE_PATTERN) || [];
  const telLinks = $('a[href^="tel:"]').length;
  const mailtoLinks = $('a[href^="mailto:"]').length;
  const hasContactLink = $('a[href*="contact" i]').length > 0;
  const hasContactInfo =
    detectedEmails.length > 0 || phoneMatches.length > 0 || telLinks > 0 || mailtoLinks > 0 || hasContactLink;
  const hasSocialProofKeywords = SOCIAL_PROOF_PATTERN.test(cleanBodyText);

  const extracted: ExtractedPageData = {
    url: fetchResult.requestedUrl,
    finalUrl: fetchResult.finalUrl,
    httpStatus: fetchResult.status,
    fetchDurationMs: fetchResult.durationMs,
    htmlSizeBytes: fetchResult.byteLength,
    title,
    titleLength,
    metaDescription,
    metaDescriptionLength,
    canonicalUrl,
    robotsMeta,
    xRobotsTag: sanitizeUntrustedText(fetchResult.xRobotsTag, 150),
    viewportMeta,
    htmlLang,
    openGraph: {
      hasOgTitle,
      hasOgDescription,
      hasOgImage,
    },
    headings: {
      h1Count,
      h1Texts: h1Texts.slice(0, 3),
      h2Count,
      h3Count,
      h4ToH6Count,
      skippedLevels,
      outline,
    },
    images: {
      total: totalImages,
      missingAlt,
      emptyAlt,
      missingDimensions,
      lazyLoaded,
      sampleMissingAltSrcs,
    },
    links: {
      total: totalLinks,
      internal: internalLinks,
      external: externalLinks,
      emptyTextCount: emptyLinkTextCount,
      genericAnchorCount,
      insecureBlankTargets,
    },
    ctas: {
      count: ctaLabels.length,
      aboveFoldCandidates,
      allLabels: ctaLabels,
    },
    forms: {
      totalForms,
      totalInputs,
      unlabeledInputs,
      formsWithoutSubmit,
    },
    trustSignals: {
      usesHttps: finalParsed.protocol === 'https:',
      hasPrivacyLink,
      hasTermsLink,
      hasContactInfo,
      hasSocialProofKeywords,
      detectedEmails,
      detectedPhones: phoneMatches.length + telLinks,
    },
    structuredData: {
      jsonLdCount,
      schemaTypes: Array.from(new Set(schemaTypes)).slice(0, 10),
      invalidJsonLdCount,
    },
    contentStructure: {
      wordCount,
      textToHtmlRatio,
      hasMainLandmark,
      hasHeaderLandmark,
      hasNavLandmark,
      hasFooterLandmark,
      bodyExcerpt: sanitizeUntrustedText(cleanBodyText, 1800),
    },
    performanceIndicators: {
      stylesheetCount,
      scriptCount,
      renderBlockingHeadScripts,
      inlineScriptBytes,
      inlineStyleTags,
    },
    mobileUsability: {
      hasViewportMeta,
      disablesZoom,
      hasFixedWidthHints,
      smallTextRiskCount,
    },
  };

  // --- Scoring & Findings ---
  const findings: Finding[] = [];
  const scores: Record<CategoryKey, number> = {
    seo: 100,
    performance: 100,
    ux: 100,
    accessibility: 100,
    conversion: 100,
  };

  const addFinding = (
    id: string,
    category: CategoryKey,
    severity: Severity,
    deduction: number,
    titleText: string,
    evidence: string,
    explanation: string,
    recommended_fix: string
  ) => {
    scores[category] -= deduction;
    findings.push({
      id,
      category,
      severity,
      title: titleText,
      evidence,
      explanation,
      recommended_fix,
      impact_points: deduction,
    });
  };

  // 1. SEO Checks
  if (!title) {
    addFinding(
      'seo-missing-title',
      'seo',
      'critical',
      24,
      'Missing HTML <title> tag',
      'No <title> element with text content was found in <head>.',
      'Search engines and browsers rely on the <title> tag as the primary headline in search results and browser tabs.',
      'Add a unique, descriptive <title> tag between 50 and 60 characters containing your core value proposition.'
    );
  } else if (titleLength < 25 || titleLength > 65) {
    addFinding(
      'seo-title-length',
      'seo',
      'medium',
      10,
      titleLength < 25 ? 'Page title is too short' : 'Page title exceeds recommended length',
      `Detected title (${titleLength} chars): "${title}"`,
      'Titles shorter than 25 characters miss keyword context, while titles over 65 characters are typically truncated in search snippets.',
      'Refine the <title> tag to 50–60 characters with the primary topic placed near the start.'
    );
  }

  if (!metaDescription) {
    addFinding(
      'seo-missing-meta-desc',
      'seo',
      'high',
      16,
      'Missing meta description',
      'No <meta name="description"> tag was detected.',
      'Without a meta description, search engines auto-generate snippets from arbitrary page fragments, lowering organic click-through rates.',
      'Add a concise <meta name="description" content="..."> between 130 and 155 characters summarizing the page offer.'
    );
  } else if (metaDescriptionLength < 70 || metaDescriptionLength > 165) {
    addFinding(
      'seo-meta-desc-length',
      'seo',
      'low',
      6,
      metaDescriptionLength < 70 ? 'Meta description is brief' : 'Meta description may truncate in SERPs',
      `Detected meta description (${metaDescriptionLength} chars): "${metaDescription}"`,
      'Well-calibrated meta descriptions between 120 and 155 characters maximize readable preview space on search result pages.',
      'Adjust the meta description length to 120–155 characters with a clear benefit and call to action.'
    );
  }

  if (h1Count === 0) {
    addFinding(
      'seo-missing-h1',
      'seo',
      'high',
      16,
      'Missing primary H1 heading',
      '0 <h1> elements found in the HTML document.',
      'The H1 heading establishes the top-level topic for both search crawlers and visitors scanning the page.',
      'Include a single, clear <h1> headline describing what the page offers.'
    );
  } else if (h1Count > 1) {
    addFinding(
      'seo-multiple-h1',
      'seo',
      'medium',
      8,
      'Multiple H1 headings detected',
      `Found ${h1Count} <h1> elements: ${h1Texts.map((t) => `"${t}"`).join(', ')}`,
      'Multiple H1 tags dilute the primary topical hierarchy and confuse assistive screen-reader navigation.',
      'Keep one primary <h1> per page and demote secondary section headers to <h2>.'
    );
  }

  if (!canonicalUrl) {
    addFinding(
      'seo-missing-canonical',
      'seo',
      'medium',
      10,
      'Missing canonical link tag',
      'No <link rel="canonical"> element was found.',
      'Canonical tags prevent duplicate-content indexing when URLs are accessed with query parameters or trailing slash variants.',
      `Add <link rel="canonical" href="${fetchResult.finalUrl}" /> inside <head>.`
    );
  }

  if (/noindex/i.test(robotsMeta) || /noindex/i.test(fetchResult.xRobotsTag)) {
    addFinding(
      'seo-noindex-detected',
      'seo',
      'critical',
      30,
      'Page is blocked from search indexing (noindex)',
      `Robots directive detected: "${robotsMeta || fetchResult.xRobotsTag}"`,
      'A noindex directive instructs search engines not to include this URL in search results.',
      'Remove "noindex" from meta robots / X-Robots-Tag headers if this page is meant to drive organic traffic.'
    );
  }

  if (jsonLdCount === 0) {
    addFinding(
      'seo-no-structured-data',
      'seo',
      'low',
      7,
      'No JSON-LD structured data detected',
      '0 <script type="application/ld+json"> blocks found.',
      'Structured data helps search engines understand organization identity, products, FAQs, and authorship.',
      'Add Schema.org JSON-LD markup (e.g., Organization, WebSite, Product, or FAQPage) in <head>.'
    );
  } else if (invalidJsonLdCount > 0) {
    addFinding(
      'seo-invalid-jsonld',
      'seo',
      'medium',
      8,
      'Malformed JSON-LD structured data',
      `${invalidJsonLdCount} of ${jsonLdCount} JSON-LD blocks failed JSON parsing.`,
      'Syntax errors inside JSON-LD prevent search crawlers from parsing rich snippet eligibility.',
      'Validate and fix JSON syntax inside your <script type="application/ld+json"> blocks.'
    );
  }

  if (!hasOgTitle || !hasOgDescription || !hasOgImage) {
    addFinding(
      'seo-incomplete-og',
      'seo',
      'low',
      5,
      'Incomplete Open Graph social metadata',
      `og:title=${hasOgTitle}, og:description=${hasOgDescription}, og:image=${hasOgImage}`,
      'Incomplete Open Graph tags cause unformatted link previews when your URL is shared on LinkedIn, Slack, or X.',
      'Define og:title, og:description, and og:image tags in <head>.'
    );
  }

  if (wordCount < 150) {
    addFinding(
      'seo-thin-content',
      'seo',
      'medium',
      10,
      'Low indexable HTML word count',
      `Extracted ${wordCount} visible words from static HTML (text-to-HTML ratio: ${textToHtmlRatio}%).`,
      'Pages with sparse server-rendered copy give crawlers little context and may indicate client-only rendering delays.',
      'Ensure core value propositions, headings, and key product copy are rendered directly in initial HTML.'
    );
  }

  // 2. Performance Checks
  if (fetchResult.durationMs > 2500) {
    addFinding(
      'perf-slow-ttfb',
      'performance',
      'high',
      22,
      'Slow server HTML response time',
      `Initial HTML fetch completed in ${fetchResult.durationMs} ms.`,
      'High server response latency delays First Contentful Paint and degrades user engagement before assets even begin loading.',
      'Enable full-page caching, CDN edge delivery, or optimize server-side rendering queries to target < 600 ms TTFB.'
    );
  } else if (fetchResult.durationMs > 1000) {
    addFinding(
      'perf-moderate-ttfb',
      'performance',
      'medium',
      10,
      'Moderate server HTML response time',
      `Initial HTML fetch completed in ${fetchResult.durationMs} ms.`,
      'Response times above 1 second noticeably delay initial page rendering on mobile networks.',
      'Cache static HTML responses at the CDN edge and minimize blocking backend calls during SSR.'
    );
  }

  if (renderBlockingHeadScripts > 2) {
    addFinding(
      'perf-render-blocking-scripts',
      'performance',
      'high',
      18,
      'Multiple render-blocking scripts in <head>',
      `${renderBlockingHeadScripts} synchronous <script src="..."> tags found in <head> without defer/async.`,
      'Synchronous scripts in <head> pause HTML parsing and block page rendering until downloaded and executed.',
      'Add "defer" or "async" attributes to non-critical head scripts or move them to the end of <body>.'
    );
  } else if (renderBlockingHeadScripts > 0) {
    addFinding(
      'perf-few-blocking-scripts',
      'performance',
      'medium',
      8,
      'Render-blocking script detected in <head>',
      `${renderBlockingHeadScripts} synchronous script(s) found in <head>.`,
      'Even a single blocking head script adds network round-trip latency before first paint.',
      'Add "defer" or load the script as type="module".'
    );
  }

  if (fetchResult.byteLength > 250_000) {
    addFinding(
      'perf-large-html',
      'performance',
      'medium',
      14,
      'Heavy HTML document payload',
      `HTML payload is ${(fetchResult.byteLength / 1024).toFixed(1)} KB uncompressed.`,
      'Oversized HTML payloads (often caused by inline scripts, SVGs, or hydration state) slow down parsing on mobile CPUs.',
      `Reduce inline script bloat (${(inlineScriptBytes / 1024).toFixed(1)} KB inline JS detected) and enable Brotli/Gzip compression.`
    );
  }

  if (totalImages > 4 && lazyLoaded === 0) {
    addFinding(
      'perf-no-lazy-images',
      'performance',
      'low',
      7,
      'Images lack native lazy-loading',
      `${totalImages} <img> tags found with 0 using loading="lazy".`,
      'Eagerly loading below-the-fold images competes for bandwidth with hero assets and scripts.',
      'Add loading="lazy" to below-the-fold <img> elements while keeping the primary hero image eager.'
    );
  }

  if (totalImages > 0 && missingDimensions > 0) {
    addFinding(
      'perf-missing-img-dimensions',
      'performance',
      'medium',
      10,
      'Images missing explicit width and height attributes',
      `${missingDimensions} of ${totalImages} <img> elements lack explicit width/height attributes.`,
      'Without intrinsic dimensions, the browser cannot reserve layout space before images download, causing Cumulative Layout Shift (CLS).',
      'Specify explicit width and height attributes (or CSS aspect-ratio) on all <img> elements.'
    );
  }

  if (stylesheetCount > 5 || scriptCount > 15) {
    addFinding(
      'perf-asset-requests',
      'performance',
      'medium',
      10,
      'High number of external script/stylesheet references',
      `Detected ${scriptCount} <script> tags and ${stylesheetCount} <link rel="stylesheet"> tags.`,
      'Excessive script and stylesheet requests increase connection overhead and main-thread execution time.',
      'Bundle and minify stylesheets/scripts and remove unused third-party trackers.'
    );
  }

  // 3. User Experience Checks
  if (!hasViewportMeta) {
    addFinding(
      'ux-missing-viewport',
      'ux',
      'critical',
      28,
      'Missing responsive viewport meta tag',
      'No <meta name="viewport"> tag was found in <head>.',
      'Without a viewport meta tag, mobile browsers render the page at a zoomed-out desktop width, forcing pinch-zooming.',
      'Add <meta name="viewport" content="width=device-width, initial-scale=1.0" /> inside <head>.'
    );
  }

  if (hasFixedWidthHints) {
    addFinding(
      'ux-fixed-width-risk',
      'ux',
      'medium',
      12,
      'Fixed-width inline styles may break mobile layout',
      'Detected inline style rules specifying widths >= 1000px.',
      'Hardcoded wide pixel dimensions cause horizontal scrolling on smartphones and narrow tablets.',
      'Replace fixed pixel widths with responsive max-width: 100% or fluid grid/flex layouts.'
    );
  }

  if (smallTextRiskCount > 0) {
    addFinding(
      'ux-small-inline-font',
      'ux',
      'low',
      7,
      'Sub-12px inline font sizes detected',
      `Found ${smallTextRiskCount} elements with inline font-size below 12px.`,
      'Tiny text degrades readability on mobile viewports and strains reading comfort.',
      'Maintain a minimum body font size of 14px–16px and keep secondary captions >= 12px.'
    );
  }

  if (!hasMainLandmark || !hasNavLandmark) {
    addFinding(
      'ux-semantic-landmarks',
      'ux',
      'medium',
      10,
      'Incomplete semantic page landmarks',
      `Landmarks found: header=${hasHeaderLandmark}, nav=${hasNavLandmark}, main=${hasMainLandmark}, footer=${hasFooterLandmark}.`,
      'Clear semantic regions (<header>, <nav>, <main>, <footer>) improve page scannability, browser reader modes, and keyboard navigation.',
      'Wrap primary navigation in <nav> and core page content in a single <main> landmark.'
    );
  }

  if (skippedLevels) {
    addFinding(
      'ux-heading-hierarchy',
      'ux',
      'low',
      8,
      'Skipped heading hierarchy levels',
      `Heading outline jumps levels (e.g., H1 directly to H3). Outline sample: ${outline.slice(0, 5).map((h) => `H${h.level}`).join(' -> ')}`,
      'Logical heading progression helps users scan sections effortlessly without visual or structural confusion.',
      'Order headings sequentially (H1 -> H2 -> H3) without skipping levels for styling.'
    );
  }

  if (insecureBlankTargets > 0) {
    addFinding(
      'ux-blank-noopener',
      'ux',
      'low',
      5,
      'External target="_blank" links missing rel="noopener"',
      `${insecureBlankTargets} link(s) use target="_blank" without rel="noopener" or rel="noreferrer".`,
      'Explicitly setting rel="noopener noreferrer" hardens outbound navigation behavior across browsers.',
      'Add rel="noopener noreferrer" to links that open in a new tab.'
    );
  }

  // 4. Accessibility Checks
  if (!htmlLang) {
    addFinding(
      'a11y-missing-lang',
      'accessibility',
      'high',
      16,
      'Missing lang attribute on <html> element',
      'The root <html> tag has no "lang" attribute.',
      'Screen readers depend on the lang attribute to select the correct pronunciation profile and speech synthesizer.',
      'Add the primary language code to the root tag, e.g. <html lang="en">.'
    );
  }

  if (missingAlt > 0) {
    addFinding(
      'a11y-missing-alt',
      'accessibility',
      missingAlt >= 5 ? 'critical' : 'high',
      Math.min(28, 10 + missingAlt * 3),
      'Images missing alt attributes',
      `${missingAlt} of ${totalImages} <img> tags have no alt attribute. Samples: ${sampleMissingAltSrcs.join(', ')}`,
      'Missing alt attributes prevent screen-reader users from understanding visual content and violate WCAG 2.1 Level A.',
      'Provide descriptive alt="..." text for informative images, or alt="" for purely decorative graphics.'
    );
  }

  if (unlabeledInputs > 0) {
    addFinding(
      'a11y-unlabeled-inputs',
      'accessibility',
      'high',
      Math.min(24, 12 + unlabeledInputs * 4),
      'Form inputs missing accessible labels',
      `${unlabeledInputs} of ${totalInputs} visible form fields lack a <label>, aria-label, or aria-labelledby.`,
      'Placeholder text disappears on focus; without explicit labels, assistive technologies cannot announce what each input expects.',
      'Associate every input with a visible <label for="..."> or descriptive aria-label attribute.'
    );
  }

  if (emptyLinkTextCount > 0) {
    addFinding(
      'a11y-empty-links',
      'accessibility',
      'medium',
      12,
      'Links without discernible accessible text',
      `${emptyLinkTextCount} anchor link(s) contain no text, aria-label, or image alt text.`,
      'Icon-only links without accessible names are announced merely as "link" to screen-reader users.',
      'Add clear visible text or an aria-label describing the link destination.'
    );
  }

  if (genericAnchorCount > 0) {
    addFinding(
      'a11y-generic-anchors',
      'accessibility',
      'low',
      6,
      'Generic link anchor text detected',
      `${genericAnchorCount} link(s) use generic labels like "click here" or "learn more".`,
      'Link lists navigated by screen readers lose context when anchors are not self-explanatory.',
      'Replace vague labels with specific destination text (e.g., "View pricing comparison").'
    );
  }

  if (disablesZoom) {
    addFinding(
      'a11y-zoom-disabled',
      'accessibility',
      'high',
      18,
      'Viewport meta tag restricts user pinch-to-zoom',
      `Viewport content: "${viewportMeta}"`,
      'Preventing zoom with user-scalable=no or maximum-scale=1 blocks low-vision visitors from magnifying text on mobile devices.',
      'Remove user-scalable=no and maximum-scale=1 from the viewport meta tag.'
    );
  }

  // 5. Conversion Optimization Checks
  if (!extracted.trustSignals.usesHttps) {
    addFinding(
      'conv-no-https',
      'conversion',
      'critical',
      30,
      'Page served over unencrypted HTTP',
      `Final URL uses HTTP: ${fetchResult.finalUrl}`,
      'Browsers display "Not Secure" warnings on HTTP pages, severely damaging visitor trust and form completion.',
      'Install a valid TLS/SSL certificate and enforce 301 redirects from HTTP to HTTPS.'
    );
  }

  if (ctaLabels.length === 0) {
    addFinding(
      'conv-missing-cta',
      'conversion',
      'critical',
      28,
      'No clear Call-to-Action (CTA) buttons detected',
      '0 primary action buttons or action-oriented links matched standard CTA patterns.',
      'Visitors landing on the page have no obvious next step to convert, request a demo, or start a trial.',
      'Place a prominent, high-contrast primary CTA button in the hero section using specific outcome-oriented copy.'
    );
  } else if (aboveFoldCandidates.length === 0) {
    addFinding(
      'conv-cta-below-fold',
      'conversion',
      'high',
      16,
      'Primary CTA appears late in document flow',
      `CTAs found (${ctaLabels.slice(0, 4).join(', ')}), but none appeared within early top-of-page elements.`,
      'Visitors decide within seconds whether to stay; burying the primary CTA forces scrolling before taking action.',
      'Move your primary CTA button into the hero section immediately adjacent to the H1 headline.'
    );
  }

  if (!hasContactInfo) {
    addFinding(
      'conv-no-contact-info',
      'conversion',
      'high',
      14,
      'Missing visible contact details or contact link',
      'No email address, telephone link, or dedicated contact link was detected in page HTML.',
      'Accessible contact information reassures prospective buyers that a real, accountable business operates the site.',
      'Add a clear Contact link in the header/footer along with a support email or business phone number.'
    );
  }

  if (!hasPrivacyLink || !hasTermsLink) {
    addFinding(
      'conv-missing-legal-links',
      'conversion',
      'medium',
      10,
      'Missing standard legal trust links (Privacy / Terms)',
      `Privacy link=${hasPrivacyLink}, Terms link=${hasTermsLink}`,
      'Before submitting lead forms or payment details, buyers look for Privacy Policy and Terms links in the footer.',
      'Include accessible Privacy Policy and Terms of Service links in your site footer.'
    );
  }

  if (!hasSocialProofKeywords) {
    addFinding(
      'conv-limited-social-proof',
      'conversion',
      'medium',
      12,
      'Limited trust signals or social proof keywords in HTML',
      'No testimonials, customer reviews, case studies, or guarantee signals were detected in static copy.',
      'Social proof near conversion points reduces perceived risk and validates claims made in hero headlines.',
      'Add customer testimonials, verified client outcomes, or security/guarantee assurances near primary CTAs.'
    );
  }

  if (formsWithoutSubmit > 0) {
    addFinding(
      'conv-form-no-submit',
      'conversion',
      'high',
      12,
      'Form detected without an explicit submit control',
      `${formsWithoutSubmit} of ${totalForms} <form> elements lack a submit button.`,
      'Forms without clear submit buttons fail keyboard Enter submission or leave users uncertain how to complete the action.',
      'Ensure every <form> contains a clearly labeled <button type="submit">.'
    );
  }

  const finalScores = {
    seo: clampScore(scores.seo),
    performance: clampScore(scores.performance),
    ux: clampScore(scores.ux),
    accessibility: clampScore(scores.accessibility),
    conversion: clampScore(scores.conversion),
    overall: 0,
  };

  finalScores.overall = clampScore(
    finalScores.seo * 0.22 +
      finalScores.performance * 0.2 +
      finalScores.ux * 0.18 +
      finalScores.accessibility * 0.18 +
      finalScores.conversion * 0.22
  );

  // Sort findings by severity weight descending
  const severityOrder: Record<Severity, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  findings.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || b.impact_points - a.impact_points);

  return {
    extracted,
    scores: finalScores,
    findings,
  };
}

export function buildDeterministicSummary(
  audit: DeterministicAuditOutput,
  aiTier: AiTier,
  reason: string
): AiAnalysisResult {
  const { extracted, scores, findings } = audit;
  const topFindings = findings.slice(0, aiTier === 'limited' ? 3 : 6);

  const priorityIssues = topFindings.map((f) => ({
    title: f.title,
    severity: f.severity,
    rationale: `${f.evidence} ${f.explanation}`,
  }));

  const actionableRecommendations = topFindings.map(
    (f) => `[${f.category.toUpperCase()}] ${f.recommended_fix}`
  );

  const domain = new URL(extracted.finalUrl).hostname.replace(/^www\./i, '');
  const baseTopic = extracted.headings.h1Texts[0] || extracted.title || domain;
  const shortTopic = sanitizeUntrustedText(baseTopic, 48);

  const seoTitles = [
    `${shortTopic} | ${domain}`,
    `${shortTopic} — Official Site & Solutions`,
    `${domain}: ${shortTopic}`,
  ];

  const metaDescriptions = [
    `Explore ${shortTopic} on ${domain}. Review key capabilities, clear documentation, and next steps tailored for visitors.`,
    `Looking for ${shortTopic}? Visit ${domain} for clear details, transparent options, and direct contact access.`,
  ];

  const headlineImprovements = [
    {
      area: 'Hero Headline (H1)',
      current_observation:
        extracted.headings.h1Texts[0]
          ? `Current H1: "${extracted.headings.h1Texts[0]}"`
          : 'No H1 headline was detected in the static HTML.',
      suggested_improvement:
        'State who the product/service is for, the concrete problem solved, and the primary outcome in under 12 words.',
    },
    {
      area: 'Primary CTA',
      current_observation:
        extracted.ctas.aboveFoldCandidates.length > 0
          ? `Detected early CTA labels: ${extracted.ctas.aboveFoldCandidates.join(', ')}`
          : 'No clear above-the-fold CTA button detected.',
      suggested_improvement:
        'Use a specific action verb + immediate value outcome (e.g., "Run Free Audit" or "Book 15-Min Walkthrough") paired with a trust note.',
    },
  ];

  const roadmap: RoadmapItem[] = findings.slice(0, aiTier === 'limited' ? 3 : 8).map((f, idx) => ({
    phase:
      f.severity === 'critical' || f.severity === 'high'
        ? 'Quick Wins (Days 1–7)'
        : f.severity === 'medium'
        ? 'Core Optimization (Weeks 2–4)'
        : 'Strategic Growth (Month 2+)',
    priority: idx + 1,
    title: f.title,
    category: f.category,
    effort: f.severity === 'low' || f.id.includes('meta') || f.id.includes('title') || f.id.includes('lang') ? 'Low' : 'Medium',
    expected_impact: `Addresses ${f.severity} ${f.category} gap (-${f.impact_points} pts impact)`,
    action_steps: [f.recommended_fix, `Verify fix directly on ${extracted.finalUrl}`],
  }));

  const executiveSummary =
    `Deterministic HTML audit of ${extracted.finalUrl} scored ${scores.overall}/100 overall ` +
    `(SEO ${scores.seo}, Performance ${scores.performance}, UX ${scores.ux}, Accessibility ${scores.accessibility}, Conversion ${scores.conversion}). ` +
    `Detected ${findings.length} total findings across ${extracted.contentStructure.wordCount} extracted words and ${extracted.links.total} links. ` +
    (topFindings.length > 0
      ? `Top priority: ${topFindings[0].title}.`
      : 'All baseline HTML checks passed.');

  return {
    analysis_mode: 'deterministic',
    ai_tier: aiTier,
    model_used: 'Deterministic Rules Engine',
    disclaimer: `Deterministic analysis active (${reason}). Scores and recommendations are computed directly from extracted HTML structure without external traffic or ranking estimates.`,
    executive_summary: executiveSummary,
    priority_issues: priorityIssues,
    actionable_recommendations: actionableRecommendations,
    seo_title_suggestions: aiTier === 'limited' ? seoTitles.slice(0, 1) : seoTitles,
    meta_description_suggestions: aiTier === 'limited' ? metaDescriptions.slice(0, 1) : metaDescriptions,
    headline_cta_improvements: aiTier === 'limited' ? headlineImprovements.slice(0, 1) : headlineImprovements,
    roadmap,
  };
}
