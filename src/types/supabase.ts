// Supabase Database Types
// This file defines the database schema types for TypeScript integration

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          username: string;
          display_name: string;
          avatar_url: string | null;
          role: 'user' | 'admin';
          rating: number;
          contests_participated: number;
          wins: number;
          created_at: string;
          updated_at: string;
          email_verified: boolean;
        };
        Insert: {
          id: string;
          email: string;
          username: string;
          display_name?: string;
          avatar_url?: string | null;
          role?: 'user' | 'admin';
          rating?: number;
          contests_participated?: number;
          wins?: number;
          created_at?: string;
          updated_at?: string;
          email_verified?: boolean;
        };
        Update: {
          id?: string;
          email?: string;
          username?: string;
          display_name?: string;
          avatar_url?: string | null;
          role?: 'user' | 'admin';
          rating?: number;
          contests_participated?: number;
          wins?: number;
          updated_at?: string;
          email_verified?: boolean;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      [_ in never]: never;
    };
    Enums: {
      user_role: 'user' | 'admin';
    };
  };
}

// Helper type to extract a table row type
export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];

// Profile type alias
export type Profile = Tables<'profiles'>;
