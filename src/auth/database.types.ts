export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      dayflow_profiles: {
        Row: {
          id: string;
          full_name: string;
          age: number | null;
          affiliation: string | null;
          gender: string | null;
          gender_self_described: string | null;
          migration_completed: boolean;
        };
        Insert: {
          id: string;
          full_name: string;
          age?: number | null;
          affiliation?: string | null;
          gender?: string | null;
          gender_self_described?: string | null;
          migration_completed?: boolean;
        };
        Update: {
          full_name?: string;
          age?: number | null;
          affiliation?: string | null;
          gender?: string | null;
          gender_self_described?: string | null;
          migration_completed?: boolean;
        };
        Relationships: [];
      };
      dayflow_records: {
        Row: {
          owner_id: string;
          store_name: string;
          record_id: string;
          data: Json;
          updated_at: string;
        };
        Insert: {
          owner_id: string;
          store_name: string;
          record_id: string;
          data: Json;
          updated_at?: string;
        };
        Update: {
          owner_id?: string;
          store_name?: string;
          record_id?: string;
          data?: Json;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      migrate_dayflow_records: {
        Args: { p_records: Json };
        Returns: boolean;
      };
      replace_dayflow_records: {
        Args: { p_records: Json; p_replace: boolean };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
