// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Goal } from '../lib/achievements';
import { ANTARCTICA } from './PassportArt';
import './goals.css';

const TONE = { Mirar: ['#0071bb', '#66c0cc'], Registrar: ['#e4154c', '#ffc30c'], Comprobar: ['#9a166f', '#f49ac1'], Contar: ['#2f7d12', '#c1e58f'] } as const;
const ART: Record<string, string> = {
  mapa: 'M-24 0Q0-22 24 0Q0 22-24 0ZM0-8A8 8 0 1 0 .1-8Z', capas: 'M0-20L24-8L0 4L-24-8ZM-24 2L0 14L24 2M-24 12L0 24L24 12', canales: 'M-22-12H22V18H-22ZM-9-24L0-12L9-24M-6-4L10 3L-6 10Z', orbita: 'M0-11A11 11 0 1 0 .1-11ZM-26 9Q-30-4 0-9Q30-14 27-4Q22 9-2 13Q-24 16-26 9', puente: 'M-24 6H24L15 21H-16ZM-12 6V-8H10V6M-2-8V-22',
  fondo: 'M-26 20Q-15 8-6 17T12 15T26 19M0-24V2M-8-6L0 4L8-6', doce: 'M-24 8Q-12-16 0-2T24-14M14-17L24-14L20-4M-18 20H18', registro: 'M-22-10H-10L-6-18H6L10-10H22V18H-22ZM0-4A8 8 0 1 0 .1-4Z', nitida: 'M0-22L5-6L22 0L5 6L0 22L-5 6L-22 0L-5-6Z', lugar: 'M0 23Q-17 2-17-7A17 17 0 0 1 17-7Q17 2 0 23ZM0-13A6 6 0 1 0 .1-13Z',
  pasaporte: 'M-16-22H16V22H-16ZM0-11A8 8 0 1 0 .1-11ZM-9 14H9', verifica: 'M0-24L20-15V0Q20 16 0 24Q-20 16-20 0V-15ZM-9 0L-2 8L10-8', fuentes: 'M-20-20H8L20-8V20H-20ZM8-20V-8H20M-11-2H11M-11 8H6', uv: 'M0-9A9 9 0 1 0 .1-9ZM0-25V-16M0 16V25M-25 0H-16M16 0H25M-18-18L-11-11M11 11L18 18M18-18L11-11M-11 11L-18 18', cerca: 'M0-22A22 22 0 1 0 .1-22ZM0-12A12 12 0 1 0 .1-12ZM0-3A3 3 0 1 0 .1-3Z',
  accion: 'M-20 6V-7A5 5 0 0 1-10-7V-17A5 5 0 0 1 0-17V-19A5 5 0 0 1 10-17V-9A5 5 0 0 1 20-7V6Q18 22 0 22Q-18 22-20 6ZM-10-7V2M0-17V1M10-12V2', siete: 'M-20-16H20V21H-20ZM-20-5H20M-10-23V-11M10-23V-11M-6 3H7L0 16', revista: 'M0-14Q-12-22-24-17V15Q-12 10 0 18Q12 10 24 15V-17Q12-22 0-14ZM0-14V18', postal: 'M-24-15H24V16H-24ZM8-9H18V2H8ZM-17 2H-1M-17 9H-5', fiesta: 'M-14 15V-15L16-21V9M-20 15A6 6 0 1 0-8 15A6 6 0 1 0-20 15M10 9A6 6 0 1 0 22 9A6 6 0 1 0 10 9',
};
export function Badge({ goal, won }: { goal: Goal; won: boolean }) {
  const [a, b] = TONE[goal.group];
  return <svg viewBox="-50 -50 100 100" className="badge" data-won={won || undefined} aria-hidden="true"><path d="M0-47L41-23.5V23.5L0 47L-41 23.5V-23.5Z" fill={won ? b : '#dfe3f3'} stroke={won ? b : '#dfe3f3'} strokeWidth="6" strokeLinejoin="round" /><path d="M0-39L34-19.5V19.5L0 39L-34 19.5V-19.5Z" fill={won ? a : '#c9cfe6'} stroke={won ? a : '#c9cfe6'} strokeWidth="5" strokeLinejoin="round" />
    {goal.id === 'sur60' ? <path d={ANTARCTICA} transform="scale(.58)" fill="#fff" /> : <path d={!won && goal.secret ? 'M-9-9Q-9-18 1-18Q11-18 11-9Q11-3 1 3V8M1 16V17' : ART[goal.id]} fill="none" stroke="#fff" strokeWidth="4.6" strokeLinecap="round" strokeLinejoin="round" />}</svg>;
}
