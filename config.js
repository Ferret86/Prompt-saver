// Supabase-Zugangsdaten (Supabase → Project Settings → API).
// Beides darf öffentlich sein: Ohne Login sieht niemand Daten (Row Level Security, privater Bucket).
// Leer lassen = Bilder werden nur lokal in diesem Browser gespeichert.
export const SUPABASE_URL = '';      // z. B. 'https://abcdefgh.supabase.co'
export const SUPABASE_ANON_KEY = ''; // der "anon" / "publishable" Key
