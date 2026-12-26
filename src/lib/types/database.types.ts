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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      addons: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          price_paise: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          is_active?: boolean
          name: string
          price_paise?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          price_paise?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          actor_type: string
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          metadata: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_type: string
          created_at?: string
          entity_id: string
          entity_type: string
          id: string
          metadata?: NonNullable<Json>
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_type?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
        }
        Relationships: []
      }
      bill_line_addons: {
        Row: {
          addon_id: string | null
          addon_name_snapshot: string
          bill_line_id: string
          id: string
          unit_price_paise: number
        }
        ComputedFields: never
        Insert: {
          addon_id?: string | null
          addon_name_snapshot: string
          bill_line_id: string
          id: string
          unit_price_paise?: number
        }
        Update: {
          addon_id?: string | null
          addon_name_snapshot?: string
          bill_line_id?: string
          id?: string
          unit_price_paise?: number
        }
        Relationships: [
          {
            foreignKeyName: "bill_line_addons_addon_id_fkey"
            columns: ["addon_id"]
            isOneToOne: false
            referencedRelation: "addons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_line_addons_bill_line_id_fkey"
            columns: ["bill_line_id"]
            isOneToOne: false
            referencedRelation: "bill_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      bill_lines: {
        Row: {
          addons_total_paise: number
          bill_id: string
          est_cogs_paise: number
          hsn_sac_snapshot: string | null
          id: string
          item_name_snapshot: string
          line_cgst_paise: number
          line_discount_paise: number
          line_sgst_paise: number
          line_subtotal_paise: number
          line_taxable_paise: number
          line_total_paise: number
          menu_item_id: string | null
          quantity: number
          size_id: string | null
          size_name_snapshot: string | null
          sort_order: number
          tax_rate_bps_snapshot: number
          unit_price_paise: number
        }
        ComputedFields: never
        Insert: {
          addons_total_paise?: number
          bill_id: string
          est_cogs_paise?: number
          hsn_sac_snapshot?: string | null
          id: string
          item_name_snapshot: string
          line_cgst_paise?: number
          line_discount_paise?: number
          line_sgst_paise?: number
          line_subtotal_paise: number
          line_taxable_paise: number
          line_total_paise: number
          menu_item_id?: string | null
          quantity: number
          size_id?: string | null
          size_name_snapshot?: string | null
          sort_order?: number
          tax_rate_bps_snapshot?: number
          unit_price_paise: number
        }
        Update: {
          addons_total_paise?: number
          bill_id?: string
          est_cogs_paise?: number
          hsn_sac_snapshot?: string | null
          id?: string
          item_name_snapshot?: string
          line_cgst_paise?: number
          line_discount_paise?: number
          line_sgst_paise?: number
          line_subtotal_paise?: number
          line_taxable_paise?: number
          line_total_paise?: number
          menu_item_id?: string | null
          quantity?: number
          size_id?: string | null
          size_name_snapshot?: string | null
          sort_order?: number
          tax_rate_bps_snapshot?: number
          unit_price_paise?: number
        }
        Relationships: [
          {
            foreignKeyName: "bill_lines_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_lines_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bill_lines_size_id_fkey"
            columns: ["size_id"]
            isOneToOne: false
            referencedRelation: "item_sizes"
            referencedColumns: ["id"]
          },
        ]
      }
      bills: {
        Row: {
          applied_coupon_id: string | null
          applied_offer_rule_id: string | null
          applied_reward_id: string | null
          bill_number: string
          bill_seq: number
          business_date: string
          cancel_flagged_review: boolean
          cancel_juice_already_made: boolean | null
          cancel_reason: string | null
          cancelled_at: string | null
          cgst_paise: number
          check_in_id: string | null
          created_at: string
          customer_id: string | null
          customer_name_snapshot: string | null
          customer_phone_snapshot: string | null
          device_id: string
          discount_label_snapshot: string | null
          discount_paise: number
          discount_source_type: string | null
          financial_year: string
          gst_mode: string
          id: string
          paid_at: string
          price_tax_mode: string
          round_off_paise: number
          sgst_paise: number
          shop_address_snapshot: string | null
          shop_gstin_snapshot: string | null
          shop_name_snapshot: string
          status: string
          subtotal_paise: number
          taxable_paise: number
          token_number: number
          total_paise: number
          updated_at: string
          whatsapp_opened_at: string | null
          whatsapp_status: string
        }
        ComputedFields: never
        Insert: {
          applied_coupon_id?: string | null
          applied_offer_rule_id?: string | null
          applied_reward_id?: string | null
          bill_number: string
          bill_seq: number
          business_date: string
          cancel_flagged_review?: boolean
          cancel_juice_already_made?: boolean | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cgst_paise?: number
          check_in_id?: string | null
          created_at?: string
          customer_id?: string | null
          customer_name_snapshot?: string | null
          customer_phone_snapshot?: string | null
          device_id?: string
          discount_label_snapshot?: string | null
          discount_paise?: number
          discount_source_type?: string | null
          financial_year: string
          gst_mode: string
          id: string
          paid_at?: string
          price_tax_mode: string
          round_off_paise?: number
          sgst_paise?: number
          shop_address_snapshot?: string | null
          shop_gstin_snapshot?: string | null
          shop_name_snapshot: string
          status?: string
          subtotal_paise: number
          taxable_paise: number
          token_number: number
          total_paise: number
          updated_at?: string
          whatsapp_opened_at?: string | null
          whatsapp_status?: string
        }
        Update: {
          applied_coupon_id?: string | null
          applied_offer_rule_id?: string | null
          applied_reward_id?: string | null
          bill_number?: string
          bill_seq?: number
          business_date?: string
          cancel_flagged_review?: boolean
          cancel_juice_already_made?: boolean | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cgst_paise?: number
          check_in_id?: string | null
          created_at?: string
          customer_id?: string | null
          customer_name_snapshot?: string | null
          customer_phone_snapshot?: string | null
          device_id?: string
          discount_label_snapshot?: string | null
          discount_paise?: number
          discount_source_type?: string | null
          financial_year?: string
          gst_mode?: string
          id?: string
          paid_at?: string
          price_tax_mode?: string
          round_off_paise?: number
          sgst_paise?: number
          shop_address_snapshot?: string | null
          shop_gstin_snapshot?: string | null
          shop_name_snapshot?: string
          status?: string
          subtotal_paise?: number
          taxable_paise?: number
          token_number?: number
          total_paise?: number
          updated_at?: string
          whatsapp_opened_at?: string | null
          whatsapp_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bills_applied_coupon_id_fkey"
            columns: ["applied_coupon_id"]
            isOneToOne: false
            referencedRelation: "coupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bills_applied_offer_rule_id_fkey"
            columns: ["applied_offer_rule_id"]
            isOneToOne: false
            referencedRelation: "offer_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bills_applied_reward_fk"
            columns: ["applied_reward_id"]
            isOneToOne: false
            referencedRelation: "rewards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bills_check_in_id_fkey"
            columns: ["check_in_id"]
            isOneToOne: false
            referencedRelation: "check_ins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bills_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      check_ins: {
        Row: {
          checked_in_at: string
          customer_id: string
          expires_at: string
          id: string
          resolved_at: string | null
          resolved_bill_id: string | null
          source: string
          status: string
        }
        ComputedFields: never
        Insert: {
          checked_in_at?: string
          customer_id: string
          expires_at: string
          id: string
          resolved_at?: string | null
          resolved_bill_id?: string | null
          source?: string
          status?: string
        }
        Update: {
          checked_in_at?: string
          customer_id?: string
          expires_at?: string
          id?: string
          resolved_at?: string | null
          resolved_bill_id?: string | null
          source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "check_ins_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "check_ins_resolved_bill_fk"
            columns: ["resolved_bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
        ]
      }
      coupon_batches: {
        Row: {
          created_at: string
          discount_type: string
          discount_value: number
          expires_at: string
          id: string
          max_discount_paise: number | null
          min_bill_paise: number
          name: string
          quantity: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discount_type: string
          discount_value: number
          expires_at: string
          id: string
          max_discount_paise?: number | null
          min_bill_paise?: number
          name: string
          quantity: number
        }
        Update: {
          created_at?: string
          discount_type?: string
          discount_value?: number
          expires_at?: string
          id?: string
          max_discount_paise?: number | null
          min_bill_paise?: number
          name?: string
          quantity?: number
        }
        Relationships: []
      }
      coupons: {
        Row: {
          batch_id: string | null
          created_at: string
          discount_type: string
          discount_value: number
          expires_at: string
          id: string
          label: string
          max_discount_paise: number | null
          min_bill_paise: number
          status: string
          token: string
          token_hash: string
          updated_at: string
          used_at: string | null
          used_bill_id: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          created_at?: string
          discount_type: string
          discount_value: number
          expires_at: string
          id: string
          label: string
          max_discount_paise?: number | null
          min_bill_paise?: number
          status?: string
          token: string
          token_hash: string
          updated_at?: string
          used_at?: string | null
          used_bill_id?: string | null
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          discount_type?: string
          discount_value?: number
          expires_at?: string
          id?: string
          label?: string
          max_discount_paise?: number | null
          min_bill_paise?: number
          status?: string
          token?: string
          token_hash?: string
          updated_at?: string
          used_at?: string | null
          used_bill_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coupons_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "coupon_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coupons_used_bill_fk"
            columns: ["used_bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_cards: {
        Row: {
          blocked_at: string | null
          blocked_reason: string | null
          customer_id: string
          id: string
          issued_at: string
          qr_token: string
          status: string
        }
        ComputedFields: never
        Insert: {
          blocked_at?: string | null
          blocked_reason?: string | null
          customer_id: string
          id: string
          issued_at?: string
          qr_token: string
          status?: string
        }
        Update: {
          blocked_at?: string | null
          blocked_reason?: string | null
          customer_id?: string
          id?: string
          issued_at?: string
          qr_token?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_cards_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          birthday: string | null
          channel: string
          completed_boards: number
          consent_offers: boolean
          consent_updated_at: string | null
          created_at: string
          current_stickers: number
          deletion_requested_at: string | null
          has_web_login: boolean
          id: string
          last_visit_at: string | null
          merged_into_customer_id: string | null
          name: string
          notes: string | null
          phone: string | null
          referral_code: string
          status: string
          total_spent_paise: number
          total_visits: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          birthday?: string | null
          channel?: string
          completed_boards?: number
          consent_offers?: boolean
          consent_updated_at?: string | null
          created_at?: string
          current_stickers?: number
          deletion_requested_at?: string | null
          has_web_login?: boolean
          id: string
          last_visit_at?: string | null
          merged_into_customer_id?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          referral_code: string
          status?: string
          total_spent_paise?: number
          total_visits?: number
          updated_at?: string
        }
        Update: {
          birthday?: string | null
          channel?: string
          completed_boards?: number
          consent_offers?: boolean
          consent_updated_at?: string | null
          created_at?: string
          current_stickers?: number
          deletion_requested_at?: string | null
          has_web_login?: boolean
          id?: string
          last_visit_at?: string | null
          merged_into_customer_id?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          referral_code?: string
          status?: string
          total_spent_paise?: number
          total_visits?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_merged_into_customer_id_fkey"
            columns: ["merged_into_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      day_closings: {
        Row: {
          business_date: string
          cash_expenses_paise: number
          cash_refunds_paise: number
          cash_sales_paise: number
          closed_at: string
          counted_cash_paise: number
          difference_paise: number
          expected_cash_paise: number
          id: string
          notes: string | null
          opening_cash_paise: number
          status: string
          upi_sales_paise: number
          upi_verified_note: string | null
        }
        ComputedFields: never
        Insert: {
          business_date: string
          cash_expenses_paise?: number
          cash_refunds_paise?: number
          cash_sales_paise?: number
          closed_at?: string
          counted_cash_paise: number
          difference_paise: number
          expected_cash_paise: number
          id: string
          notes?: string | null
          opening_cash_paise: number
          status?: string
          upi_sales_paise?: number
          upi_verified_note?: string | null
        }
        Update: {
          business_date?: string
          cash_expenses_paise?: number
          cash_refunds_paise?: number
          cash_sales_paise?: number
          closed_at?: string
          counted_cash_paise?: number
          difference_paise?: number
          expected_cash_paise?: number
          id?: string
          notes?: string | null
          opening_cash_paise?: number
          status?: string
          upi_sales_paise?: number
          upi_verified_note?: string | null
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount_paise: number
          business_date: string
          category: string
          created_at: string
          id: string
          method: string
          note: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          business_date: string
          category: string
          created_at?: string
          id: string
          method?: string
          note: string
        }
        Update: {
          amount_paise?: number
          business_date?: string
          category?: string
          created_at?: string
          id?: string
          method?: string
          note?: string
        }
        Relationships: []
      }
      fy_bill_counters: {
        Row: {
          financial_year: string
          last_bill_seq: number
          last_token_date: string | null
          last_token_number: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          financial_year: string
          last_bill_seq?: number
          last_token_date?: string | null
          last_token_number?: number
          updated_at?: string
        }
        Update: {
          financial_year?: string
          last_bill_seq?: number
          last_token_date?: string | null
          last_token_number?: number
          updated_at?: string
        }
        Relationships: []
      }
      item_sizes: {
        Row: {
          id: string
          is_active: boolean
          is_default: boolean
          menu_item_id: string
          name: string
          price_paise: number
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          id: string
          is_active?: boolean
          is_default?: boolean
          menu_item_id: string
          name: string
          price_paise: number
          sort_order?: number
        }
        Update: {
          id?: string
          is_active?: boolean
          is_default?: boolean
          menu_item_id?: string
          name?: string
          price_paise?: number
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "item_sizes_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_item_addons: {
        Row: {
          addon_id: string
          menu_item_id: string
          price_override_paise: number | null
        }
        ComputedFields: never
        Insert: {
          addon_id: string
          menu_item_id: string
          price_override_paise?: number | null
        }
        Update: {
          addon_id?: string
          menu_item_id?: string
          price_override_paise?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "menu_item_addons_addon_id_fkey"
            columns: ["addon_id"]
            isOneToOne: false
            referencedRelation: "addons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menu_item_addons_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_items: {
        Row: {
          base_price_paise: number
          category_id: string
          created_at: string
          description: string | null
          hsn_sac_code: string | null
          id: string
          is_active: boolean
          is_sold_out: boolean
          label: string | null
          name: string
          photo_url: string | null
          sort_order: number
          tax_rate_bps: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_price_paise: number
          category_id: string
          created_at?: string
          description?: string | null
          hsn_sac_code?: string | null
          id: string
          is_active?: boolean
          is_sold_out?: boolean
          label?: string | null
          name: string
          photo_url?: string | null
          sort_order?: number
          tax_rate_bps?: number
          updated_at?: string
        }
        Update: {
          base_price_paise?: number
          category_id?: string
          created_at?: string
          description?: string | null
          hsn_sac_code?: string | null
          id?: string
          is_active?: boolean
          is_sold_out?: boolean
          label?: string | null
          name?: string
          photo_url?: string | null
          sort_order?: number
          tax_rate_bps?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      message_log: {
        Row: {
          audience_key: string | null
          bill_id: string | null
          customer_id: string
          id: string
          message_text: string
          opened_at: string
          status: string
          template_id: string | null
        }
        ComputedFields: never
        Insert: {
          audience_key?: string | null
          bill_id?: string | null
          customer_id: string
          id: string
          message_text: string
          opened_at?: string
          status?: string
          template_id?: string | null
        }
        Update: {
          audience_key?: string | null
          bill_id?: string | null
          customer_id?: string
          id?: string
          message_text?: string
          opened_at?: string
          status?: string
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "message_log_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_log_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_log_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "message_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      message_templates: {
        Row: {
          body: string
          category: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          category: string
          id: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          body?: string
          category?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      offer_rules: {
        Row: {
          birthday_days_after: number
          birthday_days_before: number
          created_at: string
          description: string | null
          discount_type: string
          discount_value: number
          eligible_menu_item_ids: string[] | null
          ends_at: string | null
          id: string
          is_active: boolean
          max_discount_paise: number | null
          milestone_slot: number | null
          min_bill_paise: number
          name: string
          offer_type: string
          priority: number
          starts_at: string | null
          updated_at: string
          validity_days: number
        }
        ComputedFields: never
        Insert: {
          birthday_days_after?: number
          birthday_days_before?: number
          created_at?: string
          description?: string | null
          discount_type: string
          discount_value: number
          eligible_menu_item_ids?: string[] | null
          ends_at?: string | null
          id: string
          is_active?: boolean
          max_discount_paise?: number | null
          milestone_slot?: number | null
          min_bill_paise?: number
          name: string
          offer_type: string
          priority?: number
          starts_at?: string | null
          updated_at?: string
          validity_days?: number
        }
        Update: {
          birthday_days_after?: number
          birthday_days_before?: number
          created_at?: string
          description?: string | null
          discount_type?: string
          discount_value?: number
          eligible_menu_item_ids?: string[] | null
          ends_at?: string | null
          id?: string
          is_active?: boolean
          max_discount_paise?: number | null
          milestone_slot?: number | null
          min_bill_paise?: number
          name?: string
          offer_type?: string
          priority?: number
          starts_at?: string | null
          updated_at?: string
          validity_days?: number
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount_paise: number
          bill_id: string
          business_date: string
          cash_received_paise: number | null
          change_paise: number | null
          confirmed_at: string
          direction: string
          id: string
          method: string
          upi_ref_note: string | null
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          bill_id: string
          business_date: string
          cash_received_paise?: number | null
          change_paise?: number | null
          confirmed_at?: string
          direction?: string
          id: string
          method: string
          upi_ref_note?: string | null
        }
        Update: {
          amount_paise?: number
          bill_id?: string
          business_date?: string
          cash_received_paise?: number | null
          change_paise?: number | null
          confirmed_at?: string
          direction?: string
          id?: string
          method?: string
          upi_ref_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
        ]
      }
      purchases: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          purchase_date: string
          qty_base_unit: number
          receipt_ref: string | null
          stock_item_id: string
          supplier_id: string | null
          total_cost_paise: number
          unit_cost_paise: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          notes?: string | null
          purchase_date: string
          qty_base_unit: number
          receipt_ref?: string | null
          stock_item_id: string
          supplier_id?: string | null
          total_cost_paise: number
          unit_cost_paise: number
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          purchase_date?: string
          qty_base_unit?: number
          receipt_ref?: string | null
          stock_item_id?: string
          supplier_id?: string | null
          total_cost_paise?: number
          unit_cost_paise?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchases_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      recipes: {
        Row: {
          addon_id: string | null
          id: string
          menu_item_id: string | null
          qty_delta: number
          size_id: string | null
          stock_item_id: string
        }
        ComputedFields: never
        Insert: {
          addon_id?: string | null
          id: string
          menu_item_id?: string | null
          qty_delta: number
          size_id?: string | null
          stock_item_id: string
        }
        Update: {
          addon_id?: string | null
          id?: string
          menu_item_id?: string | null
          qty_delta?: number
          size_id?: string | null
          stock_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recipes_addon_id_fkey"
            columns: ["addon_id"]
            isOneToOne: false
            referencedRelation: "addons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_menu_item_id_fkey"
            columns: ["menu_item_id"]
            isOneToOne: false
            referencedRelation: "menu_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_size_id_fkey"
            columns: ["size_id"]
            isOneToOne: false
            referencedRelation: "item_sizes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recipes_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          channel: string
          converted_at: string | null
          created_at: string
          id: string
          qualifying_bill_id: string | null
          referred_customer_id: string
          referrer_customer_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          converted_at?: string | null
          created_at?: string
          id: string
          qualifying_bill_id?: string | null
          referred_customer_id: string
          referrer_customer_id: string
          status?: string
        }
        Update: {
          channel?: string
          converted_at?: string | null
          created_at?: string
          id?: string
          qualifying_bill_id?: string | null
          referred_customer_id?: string
          referrer_customer_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_qualifying_bill_id_fkey"
            columns: ["qualifying_bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referred_customer_id_fkey"
            columns: ["referred_customer_id"]
            isOneToOne: true
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_customer_id_fkey"
            columns: ["referrer_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      rewards: {
        Row: {
          birthday_year: number | null
          conditions_text: string
          customer_id: string
          discount_type: string
          discount_value: number
          eligible_menu_item_ids: string[] | null
          expires_at: string
          flagged_after_source_cancel: boolean
          id: string
          issued_at: string
          max_discount_paise: number | null
          milestone_slot: number | null
          min_bill_paise: number
          offer_rule_id: string | null
          referral_id: string | null
          revoked_reason: string | null
          source_bill_id: string | null
          source_type: string
          status: string
          title: string
          updated_at: string
          used_at: string | null
          used_bill_id: string | null
        }
        ComputedFields: never
        Insert: {
          birthday_year?: number | null
          conditions_text: string
          customer_id: string
          discount_type: string
          discount_value: number
          eligible_menu_item_ids?: string[] | null
          expires_at: string
          flagged_after_source_cancel?: boolean
          id: string
          issued_at?: string
          max_discount_paise?: number | null
          milestone_slot?: number | null
          min_bill_paise?: number
          offer_rule_id?: string | null
          referral_id?: string | null
          revoked_reason?: string | null
          source_bill_id?: string | null
          source_type: string
          status?: string
          title: string
          updated_at?: string
          used_at?: string | null
          used_bill_id?: string | null
        }
        Update: {
          birthday_year?: number | null
          conditions_text?: string
          customer_id?: string
          discount_type?: string
          discount_value?: number
          eligible_menu_item_ids?: string[] | null
          expires_at?: string
          flagged_after_source_cancel?: boolean
          id?: string
          issued_at?: string
          max_discount_paise?: number | null
          milestone_slot?: number | null
          min_bill_paise?: number
          offer_rule_id?: string | null
          referral_id?: string | null
          revoked_reason?: string | null
          source_bill_id?: string | null
          source_type?: string
          status?: string
          title?: string
          updated_at?: string
          used_at?: string | null
          used_bill_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rewards_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rewards_offer_rule_id_fkey"
            columns: ["offer_rule_id"]
            isOneToOne: false
            referencedRelation: "offer_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rewards_referral_id_fkey"
            columns: ["referral_id"]
            isOneToOne: false
            referencedRelation: "referrals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rewards_source_bill_id_fkey"
            columns: ["source_bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rewards_used_bill_id_fkey"
            columns: ["used_bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_settings: {
        Row: {
          address_line: string | null
          checkin_expiry_minutes: number
          city: string | null
          contact_phone: string | null
          default_reward_validity_days: number
          google_review_url: string | null
          gst_mode: string
          gstin: string | null
          id: number
          instagram_url: string | null
          invoice_prefix: string
          logo_url: string | null
          low_stock_days_cover: number
          min_bill_for_sticker_paise: number
          opening_cash_default_paise: number
          pincode: string | null
          price_tax_mode: string
          privacy_notice_md: string | null
          shop_name: string
          shop_qr_token: string
          state_code: string | null
          state_name: string | null
          sticker_board_size: number
          tagline: string | null
          updated_at: string
          upi_id: string | null
          upi_payee_name: string | null
          whatsapp_phone: string | null
        }
        ComputedFields: never
        Insert: {
          address_line?: string | null
          checkin_expiry_minutes?: number
          city?: string | null
          contact_phone?: string | null
          default_reward_validity_days?: number
          google_review_url?: string | null
          gst_mode?: string
          gstin?: string | null
          id?: number
          instagram_url?: string | null
          invoice_prefix?: string
          logo_url?: string | null
          low_stock_days_cover?: number
          min_bill_for_sticker_paise?: number
          opening_cash_default_paise?: number
          pincode?: string | null
          price_tax_mode?: string
          privacy_notice_md?: string | null
          shop_name?: string
          shop_qr_token: string
          state_code?: string | null
          state_name?: string | null
          sticker_board_size?: number
          tagline?: string | null
          updated_at?: string
          upi_id?: string | null
          upi_payee_name?: string | null
          whatsapp_phone?: string | null
        }
        Update: {
          address_line?: string | null
          checkin_expiry_minutes?: number
          city?: string | null
          contact_phone?: string | null
          default_reward_validity_days?: number
          google_review_url?: string | null
          gst_mode?: string
          gstin?: string | null
          id?: number
          instagram_url?: string | null
          invoice_prefix?: string
          logo_url?: string | null
          low_stock_days_cover?: number
          min_bill_for_sticker_paise?: number
          opening_cash_default_paise?: number
          pincode?: string | null
          price_tax_mode?: string
          privacy_notice_md?: string | null
          shop_name?: string
          shop_qr_token?: string
          state_code?: string | null
          state_name?: string | null
          sticker_board_size?: number
          tagline?: string | null
          updated_at?: string
          upi_id?: string | null
          upi_payee_name?: string | null
          whatsapp_phone?: string | null
        }
        Relationships: []
      }
      sticker_events: {
        Row: {
          bill_id: string
          board_number: number
          created_at: string
          customer_id: string
          delta: number
          event_type: string
          id: string
          seen_by_customer: boolean
          slot_number: number
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          board_number: number
          created_at?: string
          customer_id: string
          delta: number
          event_type: string
          id: string
          seen_by_customer?: boolean
          slot_number: number
        }
        Update: {
          bill_id?: string
          board_number?: number
          created_at?: string
          customer_id?: string
          delta?: number
          event_type?: string
          id?: string
          seen_by_customer?: boolean
          slot_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "sticker_events_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sticker_events_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_items: {
        Row: {
          avg_cost_paise_per_unit: number
          base_unit: string
          created_at: string
          current_qty: number
          display_unit: string
          id: string
          is_active: boolean
          low_stock_qty: number
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avg_cost_paise_per_unit?: number
          base_unit: string
          created_at?: string
          current_qty?: number
          display_unit: string
          id: string
          is_active?: boolean
          low_stock_qty?: number
          name: string
          updated_at?: string
        }
        Update: {
          avg_cost_paise_per_unit?: number
          base_unit?: string
          created_at?: string
          current_qty?: number
          display_unit?: string
          id?: string
          is_active?: boolean
          low_stock_qty?: number
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          avg_cost_snapshot: number
          bill_id: string | null
          bill_line_id: string | null
          business_date: string
          cost_delta_paise: number
          created_at: string
          id: string
          movement_type: string
          purchase_id: string | null
          qty_delta: number
          reason: string | null
          stock_item_id: string
        }
        ComputedFields: never
        Insert: {
          avg_cost_snapshot?: number
          bill_id?: string | null
          bill_line_id?: string | null
          business_date: string
          cost_delta_paise?: number
          created_at?: string
          id: string
          movement_type: string
          purchase_id?: string | null
          qty_delta: number
          reason?: string | null
          stock_item_id: string
        }
        Update: {
          avg_cost_snapshot?: number
          bill_id?: string | null
          bill_line_id?: string | null
          business_date?: string
          cost_delta_paise?: number
          created_at?: string
          id?: string
          movement_type?: string
          purchase_id?: string | null
          qty_delta?: number
          reason?: string | null
          stock_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_bill_line_id_fkey"
            columns: ["bill_line_id"]
            isOneToOne: false
            referencedRelation: "bill_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_stock_item_id_fkey"
            columns: ["stock_item_id"]
            isOneToOne: false
            referencedRelation: "stock_items"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          is_active?: boolean
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sync_outbox: {
        Row: {
          client_seq: number
          created_at: string
          device_id: string
          entity_type: string
          error_message: string | null
          id: string
          idempotency_key: string
          operation: string
          payload_json: NonNullable<Json>
          status: string
          synced_at: string | null
        }
        ComputedFields: never
        Insert: {
          client_seq: number
          created_at?: string
          device_id: string
          entity_type: string
          error_message?: string | null
          id: string
          idempotency_key: string
          operation: string
          payload_json: NonNullable<Json>
          status?: string
          synced_at?: string | null
        }
        Update: {
          client_seq?: number
          created_at?: string
          device_id?: string
          entity_type?: string
          error_message?: string | null
          id?: string
          idempotency_key?: string
          operation?: string
          payload_json?: NonNullable<Json>
          status?: string
          synced_at?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      public_shop_info: {
        Row: {
          default_reward_validity_days: number | null
          google_review_url: string | null
          instagram_url: string | null
          logo_url: string | null
          privacy_notice_md: string | null
          shop_name: string | null
          sticker_board_size: number | null
          tagline: string | null
          whatsapp_phone: string | null
        }
        ComputedFields: never
        Insert: {
          default_reward_validity_days?: number | null
          google_review_url?: string | null
          instagram_url?: string | null
          logo_url?: string | null
          privacy_notice_md?: string | null
          shop_name?: string | null
          sticker_board_size?: number | null
          tagline?: string | null
          whatsapp_phone?: string | null
        }
        Update: {
          default_reward_validity_days?: number | null
          google_review_url?: string | null
          instagram_url?: string | null
          logo_url?: string | null
          privacy_notice_md?: string | null
          shop_name?: string | null
          sticker_board_size?: number | null
          tagline?: string | null
          whatsapp_phone?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
