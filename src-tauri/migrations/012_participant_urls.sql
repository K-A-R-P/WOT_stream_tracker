-- Окремі посилання на учасників стриму, якщо їх кілька і вони не стартують одночасно.
ALTER TABLE streams ADD COLUMN participant_urls TEXT NOT NULL DEFAULT '';
