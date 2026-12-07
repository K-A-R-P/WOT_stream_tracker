/** Вбудовані іконки нагород із підписами для тултіпів. */
export const REWARD_ICONS = [
  { src: '/reward-icons/dice.png', label: 'Містичний drops' },
  { src: '/reward-icons/crew-medals.png', label: 'Досвід' },
  { src: '/reward-icons/focus-on-target.png', label: 'Настанови' },
  { src: '/reward-icons/consumables.png', label: 'Розхідники' },
] as const;

export function rewardIconLabel(icon: string | null | undefined): string | null {
  return REWARD_ICONS.find((item) => item.src === icon)?.label ?? null;
}
