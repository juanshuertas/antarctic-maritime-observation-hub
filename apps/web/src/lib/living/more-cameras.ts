// SPDX-License-Identifier: AGPL-3.0-or-later
// Cámaras públicas que OLEA enlaza pero no copia: sus condiciones no permiten reutilizar la imagen o
// no las publican. Revisadas el 27 de diciembre de 2026. YouTube se abre con su reproductor oficial.
export interface MoreCamera { name: string; operator: string; url: string; kind: 'barco' | 'base' | 'youtube'; es: string; en: string; channel?: string; ship?: RegExp }
export const MORE_CAMERAS: MoreCamera[] = [
  { name: 'Polarstern', operator: 'Instituto Alfred Wegener', url: 'https://awi.panomax.com/180', kind: 'barco', es: 'Rompehielos científico, vista de 180°', en: 'Research icebreaker, 180° view', ship: /^POLARSTERN/i },
  { name: 'RRS Sir David Attenborough', operator: 'British Antarctic Survey', url: 'https://www.bas.ac.uk/data/our-data/images/webcams/', kind: 'barco', es: 'Puente, hacia proa', en: 'Bridge, forward', ship: /ATTENBOROUGH/i },
  { name: 'Viking Polaris', operator: 'Viking', url: 'https://viking.panomax.com/polaris', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /VIKING POLARIS/i },
  { name: 'Viking Octantis', operator: 'Viking', url: 'https://viking.panomax.com/octantis', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /VIKING OCTANTIS/i },
  { name: 'Hanseatic inspiration', operator: 'Hapag-Lloyd Cruises', url: 'https://hlkf.panomax.com/hanseatic-inspiration', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /HANSEATIC INSPIRATION/i },
  { name: 'Hanseatic nature', operator: 'Hapag-Lloyd Cruises', url: 'https://hlkf.panomax.com/hanseatic-nature', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /HANSEATIC NATURE/i },
  { name: 'Hanseatic spirit', operator: 'Hapag-Lloyd Cruises', url: 'https://hlkf.panomax.com/hanseatic-spirit', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /HANSEATIC SPIRIT/i },
  { name: 'Halley, Rothera y Signy', operator: 'British Antarctic Survey', url: 'https://www.bas.ac.uk/data/our-data/images/webcams/', kind: 'base', es: 'Bases británicas', en: 'British stations' },
  { name: 'TawakiCam, islas Antípodas', operator: 'Tawaki Project', url: 'https://tawaki.cam/antipodes/', kind: 'youtube', channel: 'UCTFPgfMQCgFqgKXf5f3pqfw', es: 'Pingüinos subantárticos. Transmite por temporadas; se anunció su regreso para enero de 2027', en: 'Sub-Antarctic penguins. Seasonal; announced to return in January 2027' },
  { name: 'Bajo el hielo de McMurdo', operator: 'MOO, Paul A. Cziko', url: 'https://moo-antarctica.net/live', kind: 'youtube', channel: 'UCCvuxF3iI3R47VmriWKn60Q', es: 'El observatorio se retiró en 2019. El canal conserva sus videos', en: 'The observatory was removed in 2019. The channel keeps its videos' },
];
export const liveEmbed = (channel: string) => `https://www.youtube-nocookie.com/embed/live_stream?channel=${channel}`;
