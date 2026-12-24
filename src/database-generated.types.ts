export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      campaign: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          owner_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      campaign_key_counter: {
        Row: {
          campaign_id: string
          category: string
          last_number: number
        }
        Insert: {
          campaign_id: string
          category: string
          last_number: number
        }
        Update: {
          campaign_id?: string
          category?: string
          last_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "campaign_key_counter_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaign"
            referencedColumns: ["id"]
          },
        ]
      }
      library_entry: {
        Row: {
          campaign_id: string
          category: string
          created_at: string
          data: Json
          description: string | null
          id: string
          name: string
          number: number
          tags: string[]
          updated_at: string
        }
        Insert: {
          campaign_id: string
          category: string
          created_at?: string
          data?: Json
          description?: string | null
          id?: string
          name: string
          number?: number
          tags?: string[]
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          category?: string
          created_at?: string
          data?: Json
          description?: string | null
          id?: string
          name?: string
          number?: number
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_entry_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaign"
            referencedColumns: ["id"]
          },
        ]
      }
      scene: {
        Row: {
          campaign_id: string
          created_at: string
          effects: string[] | null
          id: string
          notes: string
          position: number
          session_id: string
          title: string
          updated_at: string
        }
        Insert: {
          campaign_id: string
          created_at?: string
          effects?: string[] | null
          id?: string
          notes?: string
          position?: number
          session_id: string
          title?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          effects?: string[] | null
          id?: string
          notes?: string
          position?: number
          session_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scene_session_fkey"
            columns: ["session_id", "campaign_id"]
            isOneToOne: false
            referencedRelation: "session"
            referencedColumns: ["id", "campaign_id"]
          },
        ]
      }
      scene_ambience: {
        Row: {
          campaign_id: string
          entry_id: string
          position: number
          scene_id: string
        }
        Insert: {
          campaign_id: string
          entry_id: string
          position?: number
          scene_id: string
        }
        Update: {
          campaign_id?: string
          entry_id?: string
          position?: number
          scene_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scene_ambience_entry_fkey"
            columns: ["entry_id", "campaign_id"]
            isOneToOne: false
            referencedRelation: "library_entry"
            referencedColumns: ["id", "campaign_id"]
          },
          {
            foreignKeyName: "scene_ambience_scene_fkey"
            columns: ["scene_id", "campaign_id"]
            isOneToOne: false
            referencedRelation: "scene"
            referencedColumns: ["id", "campaign_id"]
          },
        ]
      }
      scene_entry: {
        Row: {
          campaign_id: string
          entry_id: string
          position: number
          scene_id: string
        }
        Insert: {
          campaign_id: string
          entry_id: string
          position?: number
          scene_id: string
        }
        Update: {
          campaign_id?: string
          entry_id?: string
          position?: number
          scene_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scene_entry_entry_fkey"
            columns: ["entry_id", "campaign_id"]
            isOneToOne: false
            referencedRelation: "library_entry"
            referencedColumns: ["id", "campaign_id"]
          },
          {
            foreignKeyName: "scene_entry_scene_fkey"
            columns: ["scene_id", "campaign_id"]
            isOneToOne: false
            referencedRelation: "scene"
            referencedColumns: ["id", "campaign_id"]
          },
        ]
      }
      session: {
        Row: {
          campaign_id: string
          created_at: string
          id: string
          notes: string
          number: number
          scheduled_at: string | null
          title: string
          updated_at: string
        }
        Insert: {
          campaign_id: string
          created_at?: string
          id?: string
          notes?: string
          number?: number
          scheduled_at?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          campaign_id?: string
          created_at?: string
          id?: string
          notes?: string
          number?: number
          scheduled_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaign"
            referencedColumns: ["id"]
          },
        ]
      }
      shop: {
        Row: {
          campaign_id: string | null
          description: string | null
          id: string
          library_entry_id: string | null
          location: string | null
          name: string | null
          opening_hours: string | null
          shop_type: string | null
        }
        Insert: {
          campaign_id?: string | null
          description?: string | null
          id?: string
          library_entry_id?: string | null
          location?: string | null
          name?: string | null
          opening_hours?: string | null
          shop_type?: string | null
        }
        Update: {
          campaign_id?: string | null
          description?: string | null
          id?: string
          library_entry_id?: string | null
          location?: string | null
          name?: string | null
          opening_hours?: string | null
          shop_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shop_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaign"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_library_entry_fkey"
            columns: ["library_entry_id", "campaign_id"]
            isOneToOne: false
            referencedRelation: "library_entry"
            referencedColumns: ["id", "campaign_id"]
          },
        ]
      }
      shop_item: {
        Row: {
          cost: number
          id: string
          image_url: string | null
          item_type: string
          long_description: string
          name: string
          shop_id: string
          short_description: string
          sold: boolean
        }
        Insert: {
          cost: number
          id?: string
          image_url?: string | null
          item_type: string
          long_description: string
          name: string
          shop_id: string
          short_description?: string
          sold?: boolean
        }
        Update: {
          cost?: number
          id?: string
          image_url?: string | null
          item_type?: string
          long_description?: string
          name?: string
          shop_id?: string
          short_description?: string
          sold?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "shop_items_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "shop"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_write_shop: { Args: { target: string }; Returns: boolean }
      create_campaign_shop: {
        Args: {
          p_campaign_id: string
          p_description?: string
          p_location?: string
          p_name: string
          p_opening_hours?: string
          p_shop_type?: string
        }
        Returns: {
          campaign_id: string | null
          description: string | null
          id: string
          library_entry_id: string | null
          location: string | null
          name: string | null
          opening_hours: string | null
          shop_type: string | null
        }
        SetofOptions: {
          from: "*"
          to: "shop"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      next_library_key: {
        Args: { p_campaign_id: string; p_category: string }
        Returns: number
      }
      owns_campaign: { Args: { target: string }; Returns: boolean }
      owns_map_path: { Args: { object_name: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

