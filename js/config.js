// The people who can log. The first one is the default.
export const PEOPLE = ['Lasse', 'Audrius'];

// Supabase connection. Find both values in your Supabase project under
// Project Settings → API (Project URL and the anon / publishable key).
// Leave them empty to save logs on this device only.
export const SUPABASE_URL = 'https://wbnelfoqibgcjzooshng.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_hwJSIWpGKRLBJp-x8SCRkQ_866tpwGc';

// Public key for notifications (the private half is a secret in Supabase, see supabase/push.sql).
export const VAPID_PUBLIC_KEY = 'BOjMYbOcus6j1HJyWic68mkfR_Lu0gAO8wqXf_HhWjAEPbJ8GYc4VlXV7RNQfYybp7DPyAvw39fCM2F__-j3rVw';
