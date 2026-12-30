import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://fhauipqoskdatopcpyjo.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZoYXVpcHFvc2tkYXRvcGNweWpvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg2MDkxNDUsImV4cCI6MjExNDE4NTE0NX0.vv5Soyu38dBKBH5aB2tSwsEMDfElvpcBJ2oe0z0eWEQ';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
