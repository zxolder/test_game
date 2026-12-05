import { iconURL } from './icons';
import { icon } from '../story/chapter';
import type { CharmKind } from '../battle/charms';

/** Art line icons (icons.ts, c308495): six forge charms and six nest-lord seals. */
export const CHARM_ICON: Record<CharmKind, string> = { bal: 'charm_balance', atk: 'charm_power', guard: 'charm_guard', swift: 'charm_swift', charge: 'charm_energy', reso: 'charm_echo' };
export const charmImg = (k: CharmKind, px: number) => `<img class="cimg" src="${iconURL(CHARM_ICON[k], 4)}" style="width:${px}px;height:${px}px" alt="">`;
export const rareImg = (id: string, px: number) => id.startsWith('lord_') ? `<img class="cimg" src="${iconURL(`seal_${id.slice(5)}`, 4)}" style="width:${px}px;height:${px}px" alt="">` : icon(id === 'stone' ? 'stone' : 'heart', px);
