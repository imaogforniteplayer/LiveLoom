// Public settings for this site's accounts. Only the project address and the public (anon) key belong here.
// Never put a service_role or secret key in this file: LiveLoom refuses to start accounts if it finds one.
window.LIVELOOM_CONFIG = {
  supabaseUrl: 'https://bzfgjwoxtnxerizqqsdm.supabase.co',
  supabaseAnonKey:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ6Zmdqd294dG54ZXJpenFxc2RtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MDE1OTUsImV4cCI6MjExMjM3NzU5NX0.ho6Vj3Q__o9PQ8SlODDNoewt8Cpq7jfE926usLL92hk',
  // Set to true once a TikTok sign-in is set up in Supabase (see docs/SETUP.md).
  tiktok: false,
};
