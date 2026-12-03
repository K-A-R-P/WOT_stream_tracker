<script lang="ts">
  import type { IconName } from './types';

  interface Props {
    name: IconName;
    size?: number;
    stroke?: number;
    color?: string;
    class?: string;
  }

  let {
    name,
    size = 18,
    stroke = 1.8,
    color = 'currentColor',
    class: klass = '',
  }: Props = $props();

  const paths: Record<IconName, string[]> = {
    calendar: ['M4 6h16v14H4z', 'M8 3v4', 'M16 3v4', 'M4 10h16'],
    clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', 'M12 7v5l3 2'],
    coin: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', 'M12 7v10', 'M9 10h6', 'M9 14h6'],
    gem: ['M12 3 20 9l-8 12L4 9z', 'M4 9h16', 'M9 3 6 9l6 12 6-12-3-6'],
    bolt: ['M13 2 5 13h6l-1 9 8-12h-6z'],
    trophy: [
      'M8 4h8v5a4 4 0 0 1-8 0z',
      'M8 6H5v2a3 3 0 0 0 3 3',
      'M16 6h3v2a3 3 0 0 1-3 3',
      'M12 13v4',
      'M9 20h6',
      'M10 17h4',
    ],
    settings: [
      'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
      'M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21h-4v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1-2.8-2.8.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3v-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 2.8-2.8.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6V3h4v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 2.8 2.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1H21v4h-.1a1.7 1.7 0 0 0-1.5 1z',
    ],
    gift: [
      'M4 11h16v9H4z',
      'M3 7h18v4H3z',
      'M12 7v13',
      'M12 7C10 7 8 6 8 4.5 8 3.7 8.7 3 9.5 3 11 3 12 5 12 7z',
      'M12 7c2 0 4-1 4-2.5 0-.8-.7-1.5-1.5-1.5C13 3 12 5 12 7z',
    ],
    heart: ['M12 20s-7-4.4-9-8.2C1.5 8.6 3 5.5 6.2 5.5 8.2 5.5 9.8 6.8 12 9c2.2-2.2 3.8-3.5 5.8-3.5 3.2 0 4.7 3.1 3.2 6.3C19 15.6 12 20 12 20z'],
    external: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5H5V6h5'],
    play: ['M8 5l11 7-11 7z'],
    check: ['M5 13l4 4L19 7'],
    plus: ['M12 5v14', 'M5 12h14'],
    pencil: ['M4 20l4-1 11-11-3-3L5 16z', 'M14 6l3 3'],
    trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v5', 'M14 11v5'],
    close: ['M6 6l12 12', 'M18 6 6 18'],
    minimize: ['M5 12h14'],
    tray: ['M4 12h4l2-3h4l2 3h4v7H4z', 'M4 12V7h16v5'],
    chevron: ['M9 6l6 6-6 6'],
    sound: ['M5 10v4h4l5 4V6L9 10z', 'M17 9a4 4 0 0 1 0 6'],
    link: [
      'M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1',
      'M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1',
    ],
    paste: ['M8 4h8v3H8z', 'M6 6h3v3h6V6h3v14H6z'],
    save: ['M5 4h11l3 3v13H5z', 'M8 4v6h8V4', 'M8 20v-6h8v6'],
    search: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', 'M18 18l4 4'],
    info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', 'M12 11v6', 'M12 7h.01'],
    shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'],
    lock: ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4', 'M12 15v3'],
    star: ['M12 3l2.7 5.7 6.3.9-4.5 4.4 1 6.2-5.5-3-5.5 3 1-6.2L3 9.6l6.3-.9z'],
    crown: ['M4 18h16', 'M5 15l-1-8 5 4 3-6 3 6 5-4-1 8z'],
    drop: ['M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z'],
    refresh: [
      'M20 7v5h-5',
      'M4 17v-5h5',
      'M6 9a7 7 0 0 1 12-2l2 5',
      'M18 15a7 7 0 0 1-12 2l-2-5',
    ],
    copy: ['M9 9h11v11H9z', 'M5 15V4h11'],
    folder: ['M3 7h7l2 2h9v10H3z'],
    warning: ['M12 4l9 16H3z', 'M12 10v5', 'M12 18h.01'],
    list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
  };

  const filled = new Set<IconName>(['play', 'check', 'bolt', 'drop']);
</script>

<svg
  class={klass}
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={filled.has(name) ? color : 'none'}
  stroke={color}
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#each paths[name] as d}
    <path {d} />
  {/each}
</svg>
