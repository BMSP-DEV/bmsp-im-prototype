import type { CSSProperties } from 'react';
import type { ReportBandStyle, ReportHeaderStyle, ReportStyle, ReportTextStyle } from './types';

/* The look a frame has until someone changes it: the PDF as the renderer drew it before frames had a style. */
export const DEFAULT_REPORT_STYLE: ReportStyle = {
  header: {
    height: 11,
    fill: '#1d5fd1',
    image: '',
    border: 'none',
    borderColor: '#c8c8c8',
    padding: 3,
    text: { size: 11, bold: true, color: '#ffffff', align: 'left' },
    mark: 'SOC',
    markText: { size: 12, bold: true, color: '#ffffff', align: 'left' },
    logo: '',
    leadSide: 'left',
    lineBelow: true,
  },
  section: { height: 0, fill: '', image: '', border: 'none', borderColor: '#c8c8c8', padding: 0, text: { size: 11.5, bold: true, color: '#1d5fd1', align: 'left' } },
  label: { size: 10, bold: true, color: '#555555', align: 'left' },
};

/* The A4 pages are laid out at 96 px an inch, so mm and pt turn into CSS pixels at their real size. */
const MM = 96 / 25.4;
const PT = 96 / 72;

/* A style as custom properties for the .rpt-txt and .rpt-band rules in styles.css. */
export const textVars = (t: ReportTextStyle) =>
  ({ '--txt-size': `${t.size * PT}px`, '--txt-weight': t.bold ? 700 : 400, '--txt-color': t.color, '--txt-align': t.align }) as CSSProperties;

export const bandVars = (b: ReportBandStyle) =>
  ({
    '--band-h': b.height ? `${b.height * MM}px` : 'auto',
    '--band-pad': `${b.padding * MM}px`,
    '--band-fill': b.fill || 'transparent',
    '--band-image': b.image ? `url("${b.image}")` : 'none',
    '--band-line': b.borderColor,
  }) as CSSProperties;

/* The logo fits the band with 1 mm above and below; a band that fits its text gives the logo one line of the heading. */
export const logoVars = (h: ReportHeaderStyle) => ({ '--logo-h': `${h.height ? Math.max(h.height - 2, 1) * MM : h.text.size * PT * 1.3}px` }) as CSSProperties;
