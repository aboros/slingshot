export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string;
          actor: string | null;
          at: string;
          id: number;
          new_data: Json | null;
          old_data: Json | null;
          row_id: string | null;
          table_name: string;
          tournament_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor?: string | null;
          at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          row_id?: string | null;
          table_name: string;
          tournament_id?: string | null;
        };
        Update: {
          action?: string;
          actor?: string | null;
          at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          row_id?: string | null;
          table_name?: string;
          tournament_id?: string | null;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          id: string;
          kind: Database["public"]["Enums"]["generic_category"] | null;
          name: string | null;
          position: number;
          tournament_id: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          kind?: Database["public"]["Enums"]["generic_category"] | null;
          name?: string | null;
          position?: number;
          tournament_id: string;
        };
        Update: {
          id?: string;
          kind?: Database["public"]["Enums"]["generic_category"] | null;
          name?: string | null;
          position?: number;
          tournament_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "categories_tournament_id_fkey";
            columns: ["tournament_id"];
            isOneToOne: false;
            referencedRelation: "tournaments";
            referencedColumns: ["id"];
          },
        ];
      };
      category_points: {
        Row: {
          category_id: string;
          points: number;
          target_type: number;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          points: number;
          target_type: number;
        };
        Update: {
          category_id?: string;
          points?: number;
          target_type?: number;
        };
        Relationships: [
          {
            foreignKeyName: "category_points_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      entries: {
        Row: {
          category_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          player_id: string;
          tournament_id: string;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          player_id: string;
          tournament_id: string;
        };
        Update: {
          category_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          player_id?: string;
          tournament_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "entries_category_fkey";
            columns: ["category_id", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "tournament_id"];
          },
          {
            foreignKeyName: "entries_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "entries_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "public_profiles";
            referencedColumns: ["player_id"];
          },
        ];
      };
      forfeits: {
        Row: {
          created_at: string;
          created_by: string | null;
          entry_id: string;
          id: string;
          round_number: number;
          tournament_id: string;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          entry_id: string;
          id?: string;
          round_number: number;
          tournament_id: string;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          entry_id?: string;
          id?: string;
          round_number?: number;
          tournament_id?: string;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "forfeits_entry_fkey";
            columns: ["entry_id", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "entries";
            referencedColumns: ["id", "tournament_id"];
          },
        ];
      };
      player_private_notes: {
        Row: {
          note: string;
          player_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          note: string;
          player_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          note?: string;
          player_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "player_private_notes_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: true;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "player_private_notes_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: true;
            referencedRelation: "public_profiles";
            referencedColumns: ["player_id"];
          },
        ];
      };
      players: {
        Row: {
          country: string | null;
          created_at: string;
          created_by: string | null;
          display_name: string;
          id: string;
          is_child: boolean;
          legacy_id: string | null;
          owner_id: string | null;
          search_name: string | null;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          country?: string | null;
          created_at?: string;
          created_by?: string | null;
          display_name: string;
          id?: string;
          is_child?: boolean;
          legacy_id?: string | null;
          owner_id?: string | null;
          search_name?: never;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          country?: string | null;
          created_at?: string;
          created_by?: string | null;
          display_name?: string;
          id?: string;
          is_child?: boolean;
          legacy_id?: string | null;
          owner_id?: string | null;
          search_name?: never;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          bio: string | null;
          country: string | null;
          created_at: string;
          display_name: string | null;
          id: string;
          is_admin: boolean;
          is_organiser: boolean;
          links: string[];
          photo_path: string | null;
          show_bio: boolean;
          show_links: boolean;
          show_photo: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bio?: string | null;
          country?: string | null;
          created_at?: string;
          display_name?: string | null;
          id: string;
          is_admin?: boolean;
          is_organiser?: boolean;
          links?: string[];
          photo_path?: string | null;
          show_bio?: boolean;
          show_links?: boolean;
          show_photo?: boolean;
          updated_at?: string;
        };
        Update: {
          bio?: string | null;
          country?: string | null;
          created_at?: string;
          display_name?: string | null;
          id?: string;
          is_admin?: boolean;
          is_organiser?: boolean;
          links?: string[];
          photo_path?: string | null;
          show_bio?: boolean;
          show_links?: boolean;
          show_photo?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      rounds: {
        Row: {
          category_id: string;
          is_wsa: boolean;
          multiplier: number;
          round_number: number;
          target_line: number[];
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          is_wsa?: boolean;
          multiplier?: number;
          round_number: number;
          target_line: number[];
        };
        Update: {
          category_id?: string;
          is_wsa?: boolean;
          multiplier?: number;
          round_number?: number;
          target_line?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "rounds_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      shootoff_entries: {
        Row: {
          entry_id: string;
          shootoff_id: string;
          tournament_id: string;
        };
        ComputedFields: never;
        Insert: {
          entry_id: string;
          shootoff_id: string;
          tournament_id: string;
        };
        Update: {
          entry_id?: string;
          shootoff_id?: string;
          tournament_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shootoff_entries_entry_fkey";
            columns: ["entry_id", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "entries";
            referencedColumns: ["id", "tournament_id"];
          },
          {
            foreignKeyName: "shootoff_entries_shootoff_fkey";
            columns: ["shootoff_id", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "shootoffs";
            referencedColumns: ["id", "tournament_id"];
          },
        ];
      };
      shootoff_rounds: {
        Row: {
          created_at: string;
          round_number: number;
          shootoff_id: string;
          tournament_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          round_number: number;
          shootoff_id: string;
          tournament_id: string;
        };
        Update: {
          created_at?: string;
          round_number?: number;
          shootoff_id?: string;
          tournament_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shootoff_rounds_shootoff_fkey";
            columns: ["shootoff_id", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "shootoffs";
            referencedColumns: ["id", "tournament_id"];
          },
        ];
      };
      shootoff_shots: {
        Row: {
          created_at: string;
          entry_id: string;
          hit: boolean;
          id: string;
          position: number;
          round_number: number;
          scored_by: string | null;
          shootoff_id: string;
          tournament_id: string;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          entry_id: string;
          hit: boolean;
          id?: string;
          position: number;
          round_number: number;
          scored_by?: string | null;
          shootoff_id: string;
          tournament_id: string;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          created_at?: string;
          entry_id?: string;
          hit?: boolean;
          id?: string;
          position?: number;
          round_number?: number;
          scored_by?: string | null;
          shootoff_id?: string;
          tournament_id?: string;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "shootoff_shots_entry_fkey";
            columns: ["shootoff_id", "entry_id"];
            isOneToOne: false;
            referencedRelation: "shootoff_entries";
            referencedColumns: ["shootoff_id", "entry_id"];
          },
          {
            foreignKeyName: "shootoff_shots_round_fkey";
            columns: ["shootoff_id", "round_number"];
            isOneToOne: false;
            referencedRelation: "shootoff_rounds";
            referencedColumns: ["shootoff_id", "round_number"];
          },
          {
            foreignKeyName: "shootoff_shots_tournament_fkey";
            columns: ["tournament_id"];
            isOneToOne: false;
            referencedRelation: "tournaments";
            referencedColumns: ["id"];
          },
        ];
      };
      shootoffs: {
        Row: {
          base_totals: NonNullable<Json>;
          category_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          tournament_id: string;
        };
        ComputedFields: never;
        Insert: {
          base_totals: NonNullable<Json>;
          category_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          tournament_id: string;
        };
        Update: {
          base_totals?: NonNullable<Json>;
          category_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          tournament_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shootoffs_category_fkey";
            columns: ["category_id", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "tournament_id"];
          },
        ];
      };
      shots: {
        Row: {
          created_at: string;
          entry_id: string;
          hit: boolean;
          id: string;
          position: number;
          round_number: number;
          scored_by: string | null;
          tournament_id: string;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          entry_id: string;
          hit: boolean;
          id?: string;
          position: number;
          round_number: number;
          scored_by?: string | null;
          tournament_id: string;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          created_at?: string;
          entry_id?: string;
          hit?: boolean;
          id?: string;
          position?: number;
          round_number?: number;
          scored_by?: string | null;
          tournament_id?: string;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "shots_entry_fkey";
            columns: ["entry_id", "tournament_id"];
            isOneToOne: false;
            referencedRelation: "entries";
            referencedColumns: ["id", "tournament_id"];
          },
        ];
      };
      tournament_scorers: {
        Row: {
          assigned_by: string | null;
          created_at: string;
          tournament_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_by?: string | null;
          created_at?: string;
          tournament_id: string;
          user_id: string;
        };
        Update: {
          assigned_by?: string | null;
          created_at?: string;
          tournament_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tournament_scorers_tournament_id_fkey";
            columns: ["tournament_id"];
            isOneToOne: false;
            referencedRelation: "tournaments";
            referencedColumns: ["id"];
          },
        ];
      };
      tournaments: {
        Row: {
          approval_requested_at: string | null;
          created_at: string;
          event_date: string;
          id: string;
          legacy_key: string | null;
          name: string;
          owner_id: string;
          status: Database["public"]["Enums"]["tournament_status"];
          updated_at: string;
          venue: string | null;
        };
        ComputedFields: never;
        Insert: {
          approval_requested_at?: string | null;
          created_at?: string;
          event_date: string;
          id?: string;
          legacy_key?: string | null;
          name: string;
          owner_id: string;
          status?: Database["public"]["Enums"]["tournament_status"];
          updated_at?: string;
          venue?: string | null;
        };
        Update: {
          approval_requested_at?: string | null;
          created_at?: string;
          event_date?: string;
          id?: string;
          legacy_key?: string | null;
          name?: string;
          owner_id?: string;
          status?: Database["public"]["Enums"]["tournament_status"];
          updated_at?: string;
          venue?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      public_profiles: {
        Row: {
          bio: string | null;
          country: string | null;
          display_name: string | null;
          links: string[] | null;
          photo_path: string | null;
          player_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      add_category: {
        Args: {
          p_copy_from?: string;
          p_kind?: Database["public"]["Enums"]["generic_category"];
          p_name?: string;
          p_tournament: string;
        };
        Returns: string;
      };
      add_shootoff_round: { Args: { p_shootoff: string }; Returns: number };
      admin_link_player: {
        Args: { p_player: string; p_user: string };
        Returns: undefined;
      };
      admin_list_users: {
        Args: { p_limit?: number; p_offset?: number; p_search?: string };
        Returns: {
          created_at: string;
          display_name: string;
          email: string;
          id: string;
          is_admin: boolean;
          is_organiser: boolean;
          player_id: string;
        }[];
      };
      copy_category_rules: {
        Args: { p_from: string; p_to: string };
        Returns: undefined;
      };
      correct_shot: {
        Args: { p_hit: boolean; p_shot: string };
        Returns: string;
      };
      create_shootoff: {
        Args: { p_base_totals: Json; p_category: string; p_entries: string[] };
        Returns: string;
      };
      duplicate_tournament: {
        Args: { p_date: string; p_name: string; p_source: string };
        Returns: string;
      };
      find_user_by_email: {
        Args: { p_email: string };
        Returns: {
          display_name: string;
          id: string;
        }[];
      };
      guest_entry_counts: {
        Args: { p_ids: string[] };
        Returns: {
          entries: number;
          player_id: string;
          tournaments: number;
        }[];
      };
      guest_owner_names: {
        Args: { p_ids: string[] };
        Returns: {
          display_name: string;
          id: string;
        }[];
      };
      guest_tournaments: {
        Args: { p_player: string };
        Returns: {
          category: string;
          event_date: string;
          name: string;
          owner_id: string;
          status: Database["public"]["Enums"]["tournament_status"];
          tournament_id: string;
        }[];
      };
      import_tournament: { Args: { payload: Json }; Returns: Json };
      list_staff: {
        Args: Record<PropertyKey, never>;
        Returns: {
          display_name: string;
          email: string;
          id: string;
          is_admin: boolean;
          is_organiser: boolean;
        }[];
      };
      merge_conflicts: {
        Args: { p_source: string; p_target: string };
        Returns: {
          category: string;
          tournament_id: string;
          tournament_name: string;
          tournament_status: Database["public"]["Enums"]["tournament_status"];
        }[];
      };
      merge_players: {
        Args: { p_source: string; p_target: string };
        Returns: undefined;
      };
      pickable_players: {
        Args: Record<PropertyKey, never>;
        Returns: {
          country: string;
          display_name: string;
          id: string;
          is_account: boolean;
          is_child: boolean;
          owner_id: string;
        }[];
      };
      remove_guest: { Args: { p_player: string }; Returns: undefined };
      request_approval: {
        Args: { p_requested?: boolean; p_tournament: string };
        Returns: undefined;
      };
      save_profile: {
        Args: {
          p_bio: string;
          p_country: string;
          p_display_name: string;
          p_links: string[];
          p_photo_path: string;
          p_show_bio: boolean;
          p_show_links: boolean;
          p_show_photo: boolean;
        };
        Returns: string;
      };
      search_players: {
        Args: {
          p_exclude?: string;
          p_filter?: string;
          p_limit?: number;
          p_offset?: number;
          p_query: string;
        };
        Returns: {
          country: string;
          display_name: string;
          id: string;
          is_child: boolean;
          legacy_id: string;
          owner_id: string;
          user_id: string;
        }[];
      };
      set_category_rules: {
        Args: { p_category: string; p_points: Json; p_rounds: Json };
        Returns: undefined;
      };
      tournament_scorer_names: {
        Args: { p_tournament: string };
        Returns: {
          display_name: string;
          user_id: string;
        }[];
      };
      tournament_user_names: {
        Args: { p_ids: string[]; p_tournament: string };
        Returns: {
          display_name: string;
          user_id: string;
        }[];
      };
      transfer_guest_owner: {
        Args: { p_new_owner: string; p_player: string };
        Returns: undefined;
      };
    };
    Enums: {
      generic_category: "men" | "women" | "kids";
      tournament_status: "draft" | "open" | "live" | "finished";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      generic_category: ["men", "women", "kids"],
      tournament_status: ["draft", "open", "live", "finished"],
    },
  },
} as const;
