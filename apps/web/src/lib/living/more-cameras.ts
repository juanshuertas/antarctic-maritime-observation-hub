// SPDX-License-Identifier: AGPL-3.0-or-later
// Cámaras públicas que OLEA enlaza pero no copia: sus condiciones no permiten reutilizar la imagen o
// no las publican. Revisadas el 28 de diciembre de 2026. YouTube se abre con su reproductor oficial.
export interface MoreCamera { name: string; operator: string; url: string; kind: 'barco' | 'base' | 'youtube'; es: string; en: string; channel?: string; ship?: RegExp; at?: [number, number] }
export const MORE_CAMERAS: MoreCamera[] = [
  { name: 'Polarstern', operator: 'Instituto Alfred Wegener', url: 'https://awi.panomax.com/180', kind: 'barco', es: 'Rompehielos científico, vista de 180°', en: 'Research icebreaker, 180° view', ship: /^POLARSTERN/i },
  { name: 'RRS Sir David Attenborough', operator: 'British Antarctic Survey', url: 'https://www.bas.ac.uk/data/our-data/images/webcams/', kind: 'barco', es: 'Puente, hacia proa', en: 'Bridge, forward', ship: /ATTENBOROUGH/i },
  { name: 'Viking Polaris', operator: 'Viking', url: 'https://viking.panomax.com/polaris', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /VIKING POLARIS/i },
  { name: 'Viking Octantis', operator: 'Viking', url: 'https://viking.panomax.com/octantis', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /VIKING OCTANTIS/i },
  { name: 'Hanseatic inspiration', operator: 'Hapag-Lloyd Cruises', url: 'https://hlkf.panomax.com/hanseatic-inspiration', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /HANSEATIC INSPIRATION/i },
  { name: 'Hanseatic nature', operator: 'Hapag-Lloyd Cruises', url: 'https://hlkf.panomax.com/hanseatic-nature', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /HANSEATIC NATURE/i },
  { name: 'Hanseatic spirit', operator: 'Hapag-Lloyd Cruises', url: 'https://hlkf.panomax.com/hanseatic-spirit', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /HANSEATIC SPIRIT/i },
  { name: 'Fridtjof Nansen', operator: 'HX Expeditions', url: 'https://hrx.panomax.com/fn', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /FRIDTJOF NANSEN/i },
  { name: 'Roald Amundsen', operator: 'HX Expeditions', url: 'https://hrx.panomax.com/ra', kind: 'barco', es: 'Barco de expedición, 360°', en: 'Expedition ship, 360°', ship: /ROALD AMUNDSEN/i },
  { name: 'Rothera', operator: 'British Antarctic Survey', url: 'https://www.bas.ac.uk/data/our-data/images/webcams/rothera-webcam/', kind: 'base', es: 'Base británica en la isla Adelaida', en: 'British station on Adelaide Island', at: [-68.13, -67.57] },
  { name: 'Halley VI', operator: 'British Antarctic Survey', url: 'https://www.bas.ac.uk/data/our-data/images/webcams/halley-vi-webcam/', kind: 'base', es: 'Base sobre la barrera de hielo Brunt', en: 'Station on the Brunt Ice Shelf', at: [-26.66, -75.57] },
  { name: 'Isla Bird', operator: 'British Antarctic Survey', url: 'https://www.bas.ac.uk/data/our-data/images/webcams/bird-island-webcam/', kind: 'base', es: 'Aves y lobos marinos, Georgia del Sur', en: 'Birds and fur seals, South Georgia', at: [-38.05, -54.01] },
  { name: 'King Edward Point', operator: 'Gobierno de Georgia del Sur y BAS', url: 'https://www.bas.ac.uk/data/our-data/images/webcams/king-edward-point-webcam/', kind: 'base', es: 'Dos cámaras. Se renuevan cada tres minutos', en: 'Two cameras, refreshed every three minutes', at: [-36.5, -54.28] },
  { name: 'Isla Macquarie', operator: 'Australian Antarctic Division', url: 'https://www.antarctica.gov.au/antarctic-operations/webcams/macquarie-island/', kind: 'base', es: 'La última imagen es del 9 de octubre de 2026', en: 'Latest picture is from 9 October 2026', at: [158.94, -54.5] },
  { name: 'Puerto de Ushuaia', operator: 'SkylineWebcams', url: 'https://www.skylinewebcams.com/en/webcam/argentina/tierra-del-fuego/ushuaia/ushuaia.html', kind: 'base', es: 'De aquí sale la mayoría de los viajes', en: 'Where most trips leave from', at: [-68.3, -54.81] },
  { name: 'TawakiCam, islas Antípodas', operator: 'Tawaki Project', url: 'https://tawaki.cam/antipodes/', kind: 'youtube', channel: 'UCTFPgfMQCgFqgKXf5f3pqfw', es: 'Pingüinos subantárticos. Transmite por temporadas; se anunció su regreso para enero de 2027', en: 'Sub-Antarctic penguins. Seasonal; announced to return in January 2027' },
  { name: 'Bajo el hielo de McMurdo', operator: 'MOO, Paul A. Cziko', url: 'https://moo-antarctica.net/live', kind: 'youtube', channel: 'UCCvuxF3iI3R47VmriWKn60Q', es: 'El observatorio se retiró en 2019. El canal conserva sus videos', en: 'The observatory was removed in 2019. The channel keeps its videos' },
];
/** Páginas de operadores que admiten verse dentro de otra (revisado el 28 dic 2026: sin X-Frame-Options ni
 * frame-ancestors). Se muestran enteras, con su marca; OLEA no copia ni analiza la imagen. */
export const framed = (url: string) => /^https:\/\/((awi|viking|hlkf)\.panomax\.com|www\.bas\.ac\.uk|www\.antarctica\.gov\.au|tawaki\.cam)\//.test(url);
export const liveEmbed = (channel: string) => `https://www.youtube-nocookie.com/embed/live_stream?channel=${channel}`;
