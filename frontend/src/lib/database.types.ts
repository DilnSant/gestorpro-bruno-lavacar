type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Relation<
  Name extends string,
  Columns extends string[],
  ReferencedRelation extends string,
  ReferencedColumns extends string[],
> = {
  foreignKeyName: Name;
  columns: Columns;
  isOneToOne: false;
  referencedRelation: ReferencedRelation;
  referencedColumns: ReferencedColumns;
};

type Table<
  Row,
  Insert = Partial<Row>,
  Update = Partial<Row>,
  Relationships extends Relation<string, string[], string, string[]>[] = [],
> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: Relationships;
};

type TableWithRelationships<
  Row,
  Insert,
  Relationships extends Relation<string, string[], string, string[]>[],
> = {
  Row: Row;
  Insert: Insert;
  Update: Partial<Row>;
  Relationships: Relationships;
};

export type Database = {
  public: {
    Tables: {
      Company: Table<
        {
          id: string;
          name: string;
          trade_name: string | null;
          legal_name: string | null;
          status: 'active' | 'inactive' | 'pending';
          deleted_at: string | null;
          logo_storage_key: string | null;
          logo_url: string | null;
          primary_color: string;
          slogan: string | null;
          phone: string | null;
          email: string | null;
          address: string | null;
          city_state: string | null;
          website: string | null;
          instagram: string | null;
          facebook: string | null;
          cnpj: string | null;
          domain: string | null;
          createdAt: string;
          updatedAt: string;
        },
        {
          id?: string;
          name: string;
          trade_name?: string | null;
          legal_name?: string | null;
          status?: 'active' | 'inactive' | 'pending';
          deleted_at?: string | null;
          logo_storage_key?: string | null;
          logo_url?: string | null;
          primary_color?: string;
          slogan?: string | null;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          city_state?: string | null;
          website?: string | null;
          instagram?: string | null;
          facebook?: string | null;
          cnpj?: string | null;
          domain?: string | null;
          createdAt?: string;
          updatedAt?: string;
        }
      >;
      profiles: Table<
        {
          id: string;
          display_name: string;
          role: 'platform_admin' | 'company_admin' | 'staff';
          company_id: string | null;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        },
        {
          id: string;
          display_name: string;
          role: 'platform_admin' | 'company_admin' | 'staff';
          company_id?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          display_name?: string;
          role?: 'platform_admin' | 'company_admin' | 'staff';
          company_id?: string | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        },
        [
          Relation<'profiles_company_id_fkey', ['company_id'], 'Company', ['id']>,
        ]
      >;
      Client: Table<
        {
          id: string;
          company_id: string;
          name: string;
          cpf_cnpj: string | null;
          phone: string | null;
          email: string | null;
          address: string | null;
          notes: string | null;
          createdAt: string;
          updatedAt: string;
        },
        {
          id?: string;
          company_id?: string;
          name: string;
          cpf_cnpj?: string | null;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          notes?: string | null;
          createdAt?: string;
          updatedAt?: string;
        },
        {
          id?: string;
          company_id?: string;
          name?: string;
          cpf_cnpj?: string | null;
          phone?: string | null;
          email?: string | null;
          address?: string | null;
          notes?: string | null;
          createdAt?: string;
          updatedAt?: string;
        },
        [
          Relation<'Client_company_id_fkey', ['company_id'], 'Company', ['id']>,
        ]
      >;
      Vehicle: Table<
        {
          id: string;
          company_id: string;
          client_id: string;
          plate: string;
          brand: string | null;
          model: string | null;
          year: number | null;
          color: string | null;
          porte: string | null;
          km: number | null;
          chassis: string | null;
          notes: string | null;
          createdAt: string;
          updatedAt: string;
        },
        {
          id?: string;
          company_id?: string;
          client_id: string;
          plate: string;
          brand?: string | null;
          model?: string | null;
          year?: number | null;
          color?: string | null;
          porte?: string | null;
          km?: number | null;
          chassis?: string | null;
          notes?: string | null;
          createdAt?: string;
          updatedAt?: string;
        },
        {
          id?: string;
          company_id?: string;
          client_id?: string;
          plate?: string;
          brand?: string | null;
          model?: string | null;
          year?: number | null;
          color?: string | null;
          porte?: string | null;
          km?: number | null;
          chassis?: string | null;
          notes?: string | null;
          createdAt?: string;
          updatedAt?: string;
        },
        [
          Relation<'Vehicle_company_id_fkey', ['company_id'], 'Company', ['id']>,
          Relation<
            'vehicle_client_same_company_fk',
            ['client_id', 'company_id'],
            'Client',
            ['id', 'company_id']
          >,
        ]
      >;
      CatalogItem: Table<
        {
          id: string;
          company_id: string;
          name: string;
          type: 'servico' | 'produto';
          category: string;
          description: string | null;
          unit_price_cents: number;
          stock_quantity: number;
          active: boolean;
          createdAt: string;
          updatedAt: string;
        },
        {
          id?: string;
          company_id?: string;
          name: string;
          type?: 'servico' | 'produto';
          category?: string;
          description?: string | null;
          unit_price_cents?: number;
          stock_quantity?: number;
          active?: boolean;
          createdAt?: string;
          updatedAt?: string;
        }
      >;
      TeamMember: Table<
        {
          id: string;
          company_id: string;
          name: string;
          role: string;
          email: string | null;
          profile_id: string | null;
          phone: string | null;
          commission_percent: number;
          active: boolean;
          createdAt: string;
          updatedAt: string;
        },
        {
          id?: string;
          company_id?: string;
          name: string;
          role: string;
          email?: string | null;
          profile_id?: string | null;
          phone?: string | null;
          commission_percent?: number;
          active?: boolean;
          createdAt?: string;
          updatedAt?: string;
        },
        {
          id?: string;
          company_id?: string;
          name?: string;
          role?: string;
          email?: string | null;
          profile_id?: string | null;
          phone?: string | null;
          commission_percent?: number;
          active?: boolean;
          createdAt?: string;
          updatedAt?: string;
        },
        [Relation<'team_member_profile_same_company_fk', ['profile_id', 'company_id'], 'profiles', ['id', 'company_id']>]
      >;
      Upload: Table<
        {
          id: string;
          company_id: string;
          uploaded_by: string | null;
          storage_key: string;
          original_name: string;
          mime_type: string;
          size_bytes: number;
          checksum_sha256: string | null;
          deleted_at: string | null;
          createdAt: string;
        },
        {
          id?: string;
          company_id?: string;
          uploaded_by?: string | null;
          storage_key: string;
          original_name: string;
          mime_type: string;
          size_bytes?: number;
          checksum_sha256?: string | null;
          deleted_at?: string | null;
          createdAt?: string;
        }
      >;
      Note: Table<
        {
          id: string;
          company_id: string;
          title: string;
          content: string | null;
          type: 'general' | 'service_order' | 'client' | 'vehicle';
          related_id: string | null;
          file_urls: string | null;
          createdAt: string;
          updatedAt: string;
        },
        {
          id?: string;
          company_id?: string;
          title: string;
          content?: string | null;
          type?: 'general' | 'service_order' | 'client' | 'vehicle';
          related_id?: string | null;
          file_urls?: string | null;
          createdAt?: string;
          updatedAt?: string;
        }
      >;
      Quote: TableWithRelationships<
        {
          id: string;
          company_id: string;
          quote_number: string;
          client_id: string;
          vehicle_id: string;
          client_name_snapshot: string;
          vehicle_plate_snapshot: string;
          vehicle_desc_snapshot: string;
          client_phone_snapshot: string | null;
          vehicle_color_snapshot: string | null;
          vehicle_porte_snapshot: string | null;
          vehicle_km_snapshot: number | null;
          status: 'draft' | 'sent' | 'approved' | 'rejected' | 'converted';
          valid_until: string | null;
          checklist_avarias: string | null;
          payment_method: string | null;
          description: string | null;
          notes: string | null;
          labor_total_cents: number;
          parts_total_cents: number;
          discount_cents: number;
          total_amount_cents: number;
          converted_to: string | null;
          createdAt: string;
          updatedAt: string;
        },
        {
          id?: string;
          company_id?: string;
          quote_number?: string;
          client_id: string;
          vehicle_id: string;
          client_name_snapshot?: string;
          vehicle_plate_snapshot?: string;
          vehicle_desc_snapshot?: string;
          client_phone_snapshot?: string | null;
          vehicle_color_snapshot?: string | null;
          vehicle_porte_snapshot?: string | null;
          vehicle_km_snapshot?: number | null;
          status?: 'draft' | 'sent' | 'approved' | 'rejected' | 'converted';
          valid_until?: string | null;
          checklist_avarias?: string | null;
          payment_method?: string | null;
          description?: string | null;
          notes?: string | null;
          labor_total_cents?: number;
          parts_total_cents?: number;
          discount_cents?: number;
          total_amount_cents?: number;
          converted_to?: string | null;
          createdAt?: string;
          updatedAt?: string;
        },
        [
          Relation<'Quote_company_id_fkey', ['company_id'], 'Company', ['id']>,
          Relation<
            'quote_client_same_company_fk',
            ['client_id', 'company_id'],
            'Client',
            ['id', 'company_id']
          >,
          Relation<
            'quote_vehicle_same_company_fk',
            ['vehicle_id', 'company_id'],
            'Vehicle',
            ['id', 'company_id']
          >,
          Relation<
            'quote_converted_order_same_company_fk',
            ['converted_to', 'company_id'],
            'ServiceOrder',
            ['id', 'company_id']
          >,
        ]
      >;
      QuoteItem: Table<
        {
          id: string;
          company_id: string;
          quote_id: string;
          type: 'service' | 'part';
          catalog_item_id: string | null;
          description: string;
          quantity: number;
          unit_price_cents: number;
          total_cents: number;
          position: number;
          createdAt: string;
        },
        {
          id?: string;
          company_id?: string;
          quote_id: string;
          type: 'service' | 'part';
          catalog_item_id?: string | null;
          description: string;
          quantity?: number;
          unit_price_cents: number;
          total_cents?: number;
          position?: number;
          createdAt?: string;
        }
      >;
      ServiceOrder: TableWithRelationships<
        {
          id: string;
          company_id: string;
          order_number: string;
          client_id: string;
          vehicle_id: string;
          client_name_snapshot: string;
          vehicle_plate_snapshot: string;
          vehicle_desc_snapshot: string;
          client_phone_snapshot: string | null;
          vehicle_color_snapshot: string | null;
          vehicle_porte_snapshot: string | null;
          vehicle_km_snapshot: number | null;
          status:
            | 'pending'
            | 'in_progress'
            | 'waiting_parts'
            | 'completed'
            | 'delivered'
            | 'cancelled';
          entry_date: string | null;
          entry_time: string | null;
          estimated_date: string | null;
          completion_date: string | null;
          checklist_avarias: string | null;
          payment_method: string | null;
          description: string | null;
          notes: string | null;
          labor_total_cents: number;
          parts_total_cents: number;
          discount_cents: number;
          total_amount_cents: number;
          from_quote_id: string | null;
          created_by_id: string | null;
          createdAt: string;
          updatedAt: string;
        },
        {
          id?: string;
          company_id?: string;
          order_number?: string;
          client_id: string;
          vehicle_id: string;
          client_name_snapshot?: string;
          vehicle_plate_snapshot?: string;
          vehicle_desc_snapshot?: string;
          client_phone_snapshot?: string | null;
          vehicle_color_snapshot?: string | null;
          vehicle_porte_snapshot?: string | null;
          vehicle_km_snapshot?: number | null;
          status?:
            | 'pending'
            | 'in_progress'
            | 'waiting_parts'
            | 'completed'
            | 'delivered'
            | 'cancelled';
          entry_date?: string | null;
          entry_time?: string | null;
          estimated_date?: string | null;
          completion_date?: string | null;
          checklist_avarias?: string | null;
          payment_method?: string | null;
          description?: string | null;
          notes?: string | null;
          labor_total_cents?: number;
          parts_total_cents?: number;
          discount_cents?: number;
          total_amount_cents?: number;
          from_quote_id?: string | null;
          created_by_id?: string | null;
          createdAt?: string;
          updatedAt?: string;
        },
        [
          Relation<
            'ServiceOrder_company_id_fkey',
            ['company_id'],
            'Company',
            ['id']
          >,
          Relation<
            'service_order_client_same_company_fk',
            ['client_id', 'company_id'],
            'Client',
            ['id', 'company_id']
          >,
          Relation<
            'service_order_vehicle_same_company_fk',
            ['vehicle_id', 'company_id'],
            'Vehicle',
            ['id', 'company_id']
          >,
          Relation<
            'service_order_quote_same_company_fk',
            ['from_quote_id', 'company_id'],
            'Quote',
            ['id', 'company_id']
          >,
        ]
      >;
      ServiceOrderItem: Table<
        {
          id: string;
          company_id: string;
          service_order_id: string;
          type: 'service' | 'part';
          catalog_item_id: string | null;
          description: string;
          quantity: number;
          unit_price_cents: number;
          total_cents: number;
          position: number;
          createdAt: string;
        },
        {
          id?: string;
          company_id?: string;
          service_order_id: string;
          type: 'service' | 'part';
          catalog_item_id?: string | null;
          description: string;
          quantity?: number;
          unit_price_cents: number;
          total_cents?: number;
          position?: number;
          createdAt?: string;
        }
      >;
      ServiceOrderResponsible: Table<
        {
          company_id: string;
          service_order_id: string;
          team_member_id: string;
        },
        {
          company_id?: string;
          service_order_id: string;
          team_member_id: string;
        }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      create_client_with_vehicle: {
        Args: { p_input: Json };
        Returns: Database['public']['Tables']['Client']['Row'];
      };
      create_service_order: {
        Args: { p_company_id: string | null; p_input: Json };
        Returns: Database['public']['Tables']['ServiceOrder']['Row'];
      };
      update_service_order: {
        Args: { p_id: string; p_input: Json };
        Returns: Database['public']['Tables']['ServiceOrder']['Row'];
      };
      transition_service_order: {
        Args: { p_id: string; p_status: string };
        Returns: Database['public']['Tables']['ServiceOrder']['Row'];
      };
      delete_service_order: {
        Args: { p_id: string };
        Returns: undefined;
      };
      create_quote: {
        Args: { p_company_id: string | null; p_input: Json };
        Returns: Database['public']['Tables']['Quote']['Row'];
      };
      update_quote: {
        Args: { p_id: string; p_input: Json };
        Returns: Database['public']['Tables']['Quote']['Row'];
      };
      delete_quote: {
        Args: { p_id: string };
        Returns: undefined;
      };
      recalculate_service_order_totals: {
        Args: { p_service_order_id: string };
        Returns: Database['public']['Tables']['ServiceOrder']['Row'];
      };
      recalculate_quote_totals: {
        Args: { p_quote_id: string };
        Returns: Database['public']['Tables']['Quote']['Row'];
      };
      convert_quote_to_service_order: {
        Args: { p_quote_id: string };
        Returns: Database['public']['Tables']['ServiceOrder']['Row'];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
