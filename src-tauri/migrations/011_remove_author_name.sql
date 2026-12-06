-- Нік автора тепер заданий у застосунку, а не в налаштуваннях.
DELETE FROM settings WHERE key = 'author_name';
