import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// The REST endpoint URL must be reduced to the project base URL for Auth routes.
const projectUrl = supabaseUrl?.trim().replace(/\/rest\/v1\/?$/i, '')

export const supabase = projectUrl && supabaseAnonKey
  ? createClient(projectUrl, supabaseAnonKey.trim())
  : null
