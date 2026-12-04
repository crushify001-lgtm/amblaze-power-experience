export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      addresses: {
        Row: {
          address_line_1: string
          address_line_2: string
          city: string
          created_at: string
          delivery_instructions: string
          email: string
          id: string
          is_default: boolean
          label: string
          phone: string
          postal_code: string
          recipient_name: string
          state: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address_line_1: string
          address_line_2?: string
          city: string
          created_at?: string
          delivery_instructions?: string
          email: string
          id?: string
          is_default?: boolean
          label?: string
          phone: string
          postal_code: string
          recipient_name: string
          state: string
          updated_at?: string
          user_id: string
        }
        Update: {
          address_line_1?: string
          address_line_2?: string
          city?: string
          created_at?: string
          delivery_instructions?: string
          email?: string
          id?: string
          is_default?: boolean
          label?: string
          phone?: string
          postal_code?: string
          recipient_name?: string
          state?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_security_locks: {
        Row: {
          email: string
          failed_attempts: number
          is_locked: boolean
          locked_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          email: string
          failed_attempts?: number
          is_locked?: boolean
          locked_at?: string | null
          updated_at?: string
        }
        Update: {
          email?: string
          failed_attempts?: number
          is_locked?: boolean
          locked_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      bundle_items: {
        Row: {
          bundle_id: string
          created_at: string
          id: string
          product_id: string
          quantity: number
        }
        ComputedFields: never
        Insert: {
          bundle_id: string
          created_at?: string
          id?: string
          product_id: string
          quantity?: number
        }
        Update: {
          bundle_id?: string
          created_at?: string
          id?: string
          product_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "bundle_items_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "bundles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      bundles: {
        Row: {
          created_at: string
          description: string
          id: string
          is_active: boolean
          name: string
          price_inr: number | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          id?: string
          is_active?: boolean
          name: string
          price_inr?: number | null
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          is_active?: boolean
          name?: string
          price_inr?: number | null
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      cart_items: {
        Row: {
          cart_id: string
          created_at: string
          id: string
          product_id: string
          quantity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cart_id: string
          created_at?: string
          id?: string
          product_id: string
          quantity?: number
          updated_at?: string
        }
        Update: {
          cart_id?: string
          created_at?: string
          id?: string
          product_id?: string
          quantity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cart_items_cart_id_fkey"
            columns: ["cart_id"]
            isOneToOne: false
            referencedRelation: "carts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      carts: {
        Row: {
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          description: string
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      coupons: {
        Row: {
          code: string
          created_at: string
          discount_kind: Database["public"]["Enums"]["discount_type"]
          discount_value: number
          expires_at: string | null
          id: string
          is_active: boolean
          max_uses: number | null
          minimum_order_inr: number
          starts_at: string | null
          updated_at: string
          uses_count: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          discount_kind: Database["public"]["Enums"]["discount_type"]
          discount_value: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          minimum_order_inr?: number
          starts_at?: string | null
          updated_at?: string
          uses_count?: number
        }
        Update: {
          code?: string
          created_at?: string
          discount_kind?: Database["public"]["Enums"]["discount_type"]
          discount_value?: number
          expires_at?: string | null
          id?: string
          is_active?: boolean
          max_uses?: number | null
          minimum_order_inr?: number
          starts_at?: string | null
          updated_at?: string
          uses_count?: number
        }
        Relationships: []
      }
      guest_email_verifications: {
        Row: {
          email: string
          expires_at: string
          status: string
          verification_token_hash: string | null
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          email: string
          expires_at?: string
          status?: string
          verification_token_hash?: string | null
          verified_at?: string
        }
        Update: {
          email?: string
          expires_at?: string
          status?: string
          verification_token_hash?: string | null
          verified_at?: string
        }
        Relationships: []
      }
      inventory_movements: {
        Row: {
          created_at: string
          id: string
          performed_by: string | null
          product_id: string
          quantity_delta: number
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          performed_by?: string | null
          product_id: string
          quantity_delta: number
          reason: string
        }
        Update: {
          created_at?: string
          id?: string
          performed_by?: string | null
          product_id?: string
          quantity_delta?: number
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      newsletter_subscribers: {
        Row: {
          email: string
          id: string
          subscribed_at: string
          unsubscribed_at: string | null
        }
        ComputedFields: never
        Insert: {
          email: string
          id?: string
          subscribed_at?: string
          unsubscribed_at?: string | null
        }
        Update: {
          email?: string
          id?: string
          subscribed_at?: string
          unsubscribed_at?: string | null
        }
        Relationships: []
      }
      order_items: {
        Row: {
          created_at: string
          id: string
          order_id: string
          product_id: string | null
          product_name: string
          product_slug: string
          quantity: number
          unit_price_inr: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          order_id: string
          product_id?: string | null
          product_name: string
          product_slug: string
          quantity: number
          unit_price_inr: number
        }
        Update: {
          created_at?: string
          id?: string
          order_id?: string
          product_id?: string | null
          product_name?: string
          product_slug?: string
          quantity?: number
          unit_price_inr?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          coupon_code: string | null
          delivered_at: string | null
          delivery_fee_inr: number | null
          email: string
          id: string
          order_number: string
          payment_status: Database["public"]["Enums"]["payment_status"]
          phone: string
          placed_at: string
          recipient_name: string
          shipping_address: NonNullable<Json>
          status: Database["public"]["Enums"]["order_status"]
          subtotal_inr: number
          total_inr: number | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          coupon_code?: string | null
          delivered_at?: string | null
          delivery_fee_inr?: number | null
          email: string
          id?: string
          order_number?: string
          payment_status?: Database["public"]["Enums"]["payment_status"]
          phone: string
          placed_at?: string
          recipient_name: string
          shipping_address: NonNullable<Json>
          status?: Database["public"]["Enums"]["order_status"]
          subtotal_inr: number
          total_inr?: number | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          coupon_code?: string | null
          delivered_at?: string | null
          delivery_fee_inr?: number | null
          email?: string
          id?: string
          order_number?: string
          payment_status?: Database["public"]["Enums"]["payment_status"]
          phone?: string
          placed_at?: string
          recipient_name?: string
          shipping_address?: NonNullable<Json>
          status?: Database["public"]["Enums"]["order_status"]
          subtotal_inr?: number
          total_inr?: number | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount_inr: number
          created_at: string
          currency: string
          gateway: string
          gateway_reference: string | null
          guest_confirmation_token_hash: string | null
          id: string
          order_id: string
          status: Database["public"]["Enums"]["payment_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_inr: number
          created_at?: string
          currency?: string
          gateway?: string
          gateway_reference?: string | null
          guest_confirmation_token_hash?: string | null
          id?: string
          order_id: string
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
        }
        Update: {
          amount_inr?: number
          created_at?: string
          currency?: string
          gateway?: string
          gateway_reference?: string | null
          guest_confirmation_token_hash?: string | null
          id?: string
          order_id?: string
          status?: Database["public"]["Enums"]["payment_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      product_images: {
        Row: {
          alt_text: string
          asset_key: string
          created_at: string
          id: string
          image_url: string | null
          is_primary: boolean
          product_id: string
          sort_order: number
          source_url: string
        }
        ComputedFields: never
        Insert: {
          alt_text: string
          asset_key: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_primary?: boolean
          product_id: string
          sort_order?: number
          source_url: string
        }
        Update: {
          alt_text?: string
          asset_key?: string
          created_at?: string
          id?: string
          image_url?: string | null
          is_primary?: boolean
          product_id?: string
          sort_order?: number
          source_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string
          created_at: string
          description: string
          id: string
          is_active: boolean
          is_featured: boolean
          name: string
          price_inr: number
          slug: string
          sort_order: number
          source_listing_url: string
          source_price_checked_at: string
          specifications: NonNullable<Json>
          stock_qty: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          created_at?: string
          description?: string
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name: string
          price_inr: number
          slug: string
          sort_order?: number
          source_listing_url: string
          source_price_checked_at?: string
          specifications?: NonNullable<Json>
          stock_qty?: number | null
          updated_at?: string
        }
        Update: {
          category_id?: string
          created_at?: string
          description?: string
          id?: string
          is_active?: boolean
          is_featured?: boolean
          name?: string
          price_inr?: number
          slug?: string
          sort_order?: number
          source_listing_url?: string
          source_price_checked_at?: string
          specifications?: NonNullable<Json>
          stock_qty?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      promotional_banners: {
        Row: {
          badge_text: string | null
          bg_gradient: string
          created_at: string
          cta_label: string | null
          cta_link: string | null
          headline: string
          id: string
          is_active: boolean
          sort_order: number
          subtext: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          badge_text?: string | null
          bg_gradient?: string
          created_at?: string
          cta_label?: string | null
          cta_link?: string | null
          headline: string
          id?: string
          is_active?: boolean
          sort_order?: number
          subtext?: string | null
          updated_at?: string
        }
        Update: {
          badge_text?: string | null
          bg_gradient?: string
          created_at?: string
          cta_label?: string | null
          cta_link?: string | null
          headline?: string
          id?: string
          is_active?: boolean
          sort_order?: number
          subtext?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      reviews: {
        Row: {
          body: string
          created_at: string
          id: string
          is_published: boolean
          product_id: string
          rating: number
          reviewer_name: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          id?: string
          is_published?: boolean
          product_id: string
          rating: number
          reviewer_name?: string | null
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          is_published?: boolean
          product_id?: string
          rating?: number
          reviewer_name?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      site_settings: {
        Row: {
          id: string
          is_public: boolean
          setting_key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_public?: boolean
          setting_key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          id?: string
          is_public?: boolean
          setting_key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      warranties: {
        Row: {
          claim_notes: string | null
          claimed_at: string | null
          created_at: string
          customer_email: string
          customer_name: string
          customer_phone: string | null
          delivered_at: string
          expires_at: string
          id: string
          order_id: string
          order_item_id: string
          order_number: string
          product_name: string
          product_slug: string | null
          registered_at: string
          status: string
          user_id: string | null
          warranty_number: string
        }
        ComputedFields: never
        Insert: {
          claim_notes?: string | null
          claimed_at?: string | null
          created_at?: string
          customer_email: string
          customer_name: string
          customer_phone?: string | null
          delivered_at: string
          expires_at: string
          id?: string
          order_id: string
          order_item_id: string
          order_number: string
          product_name: string
          product_slug?: string | null
          registered_at?: string
          status?: string
          user_id?: string | null
          warranty_number: string
        }
        Update: {
          claim_notes?: string | null
          claimed_at?: string | null
          created_at?: string
          customer_email?: string
          customer_name?: string
          customer_phone?: string | null
          delivered_at?: string
          expires_at?: string
          id?: string
          order_id?: string
          order_item_id?: string
          order_number?: string
          product_name?: string
          product_slug?: string | null
          registered_at?: string
          status?: string
          user_id?: string | null
          warranty_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "warranties_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warranties_order_item_id_fkey"
            columns: ["order_item_id"]
            isOneToOne: true
            referencedRelation: "order_items"
            referencedColumns: ["id"]
          },
        ]
      }
      wishlists: {
        Row: {
          created_at: string
          id: string
          product_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlists_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      check_admin_lockout: {
        Args: { _email: string }
        Returns: {
          failed_attempts: number
          is_locked: boolean
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      record_admin_login_attempt: {
        Args: { _email: string; _success: boolean }
        Returns: {
          failed_attempts: number
          is_locked: boolean
        }[]
      }
      set_product_stock: {
        Args: { _product_id: string; _quantity: number; _reason?: string }
        Returns: number
      }
    }
    Enums: {
      app_role: "admin"
      discount_type: "percentage" | "fixed"
      order_status:
        | "placed"
        | "processing"
        | "shipped"
        | "delivered"
        | "cancelled"
      payment_status: "unpaid" | "paid" | "failed" | "refunded"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin"],
      discount_type: ["percentage", "fixed"],
      order_status: [
        "placed",
        "processing",
        "shipped",
        "delivered",
        "cancelled",
      ],
      payment_status: ["unpaid", "paid", "failed", "refunded"],
    },
  },
} as const
