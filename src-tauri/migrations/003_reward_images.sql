ALTER TABLE rewards
ADD COLUMN icon TEXT NOT NULL DEFAULT '/token-icons/prise.png';

UPDATE rewards
SET icon = '/reward-icons/cs-52_c.png'
WHERE instr(lower(name), 'cs 52') > 0
   OR instr(lower(name), '52-c') > 0;

UPDATE rewards
SET icon = '/reward-icons/object_kust.png'
WHERE instr(name, 'Кущ') > 0
   OR instr(name, 'кущ') > 0
   OR instr(name, 'Куст') > 0
   OR instr(name, 'куст') > 0;

UPDATE rewards
SET icon = '/reward-icons/d_style_nightfrost.png'
WHERE instr(name, 'Нічний мороз') > 0
   OR instr(name, 'нічний мороз') > 0
   OR instr(name, 'Ночной мороз') > 0
   OR instr(name, 'ночной мороз') > 0
   OR instr(lower(name), 'nightfrost') > 0;
