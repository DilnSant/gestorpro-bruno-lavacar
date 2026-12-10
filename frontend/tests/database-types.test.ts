import { expectTypeOf, it } from 'vitest';
import type { Database } from '../src/lib/database.types';

it('types every public Supabase table and application RPC', () => {
  expectTypeOf<keyof Database['public']['Tables']>().toEqualTypeOf<
    | 'Company'
    | 'profiles'
    | 'Client'
    | 'Vehicle'
    | 'CatalogItem'
    | 'TeamMember'
    | 'Upload'
    | 'Note'
    | 'Quote'
    | 'QuoteItem'
    | 'ServiceOrder'
    | 'ServiceOrderItem'
    | 'ServiceOrderResponsible'
  >();

  expectTypeOf<Database['public']['Functions']['create_service_order']['Args']>().toEqualTypeOf<{
    p_company_id: string | null;
    p_input: Record<string, unknown>;
  }>();
  expectTypeOf<Database['public']['Functions']['create_quote']['Args']>().toEqualTypeOf<{
    p_company_id: string | null;
    p_input: Record<string, unknown>;
  }>();
  expectTypeOf<
    Database['public']['Functions']['create_client_with_vehicle']['Args']['p_input']
  >().toEqualTypeOf<Record<string, unknown>>();
  expectTypeOf<Database['public']['Tables']['profiles']['Row']['role']>().toEqualTypeOf<
    'platform_admin' | 'company_admin' | 'staff'
  >();
  expectTypeOf<Database['public']['Tables']['ServiceOrder']['Row']['total_amount_cents']>()
    .toEqualTypeOf<number>();
  expectTypeOf<Database['public']['Tables']['Quote']['Row']['converted_to']>()
    .toEqualTypeOf<string | null>();
});
