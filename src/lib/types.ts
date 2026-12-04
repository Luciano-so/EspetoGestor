export type UserRole = 'admin' | 'operator';

export interface AppUser {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  role: UserRole;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductCategory {
  id: string;
  name: string;
  /** Funcionalidades que os produtos da categoria usam. */
  uses_price_variants?: boolean;
  uses_sides?: boolean;
  uses_option_group?: boolean;
  uses_item_options?: boolean;
  uses_grill?: boolean;
  uses_kitchen?: boolean;
  active?: boolean;
}

/** Regras de um acompanhamento dentro de uma variação compartilhada. */
export interface TemplateSide {
  side_id: string;
  is_default: boolean;
  can_remove: boolean;
  can_swap: boolean;
  as_substitute: boolean;
  as_extra: boolean;
  swap_price: number;
  extra_price: number;
  sort_order: number;
}

/** Variação compartilhada (tela Configurar produtos → Variações): define os acompanhamentos. */
export interface VariationTemplate {
  id: string;
  name: string;
  description: string | null;
  allow_extra: boolean;
  active: boolean;
  sides: TemplateSide[];
  category_ids: string[];
}

/** Grupo de opções — exclusivo para o ponto da carne. */
export interface OptionGroup {
  id: string;
  name: string;
  required: boolean;
  default_option: string | null;
  active: boolean;
  items: string[];
  category_ids: string[];
}

export interface Product {
  id: string;
  name: string;
  category_id: string | null;
  unit: string;
  sale_price: number;
  cost_price: number | null;
  current_stock: number;
  min_stock: number;
  product_options?: ProductOption[];
  product_variants?: ProductVariant[];
  product_sides?: ProductSide[];
  allow_extra_sides?: boolean;
  template_id?: string | null;
  option_group_id?: string | null;
  /** Preenchidos a partir do grupo de opções vinculado. */
  option_required?: boolean;
  option_default?: string | null;
  option_group_name?: string | null;
  prep_sector: PrepSector;
  prep_flow: PrepFlow;
  description?: string | null;
  track_stock: boolean;
  active: boolean;
  sellable?: boolean;
  show_on_menu?: boolean;
  lock_after_production?: boolean;
  prep_minutes_grill?: number | null;
  prep_minutes_kitchen?: number | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  product_categories?: { name: string } | null;
}

export type ComandaStatus = 'open' | 'awaiting_payment' | 'closed' | 'cancelled';

export type OrderType = 'table' | 'counter' | 'takeaway' | 'delivery';

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  table: 'Mesa',
  counter: 'Balcão',
  takeaway: 'Viagem',
  delivery: 'Delivery',
};

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  birthday: string | null;
  address: string | null;
  notes: string | null;
  loyalty_stamps: number;
  active: boolean;
  created_at: string;
}

export interface LoyaltyTransaction {
  id: string;
  customer_id: string;
  comanda_id: string | null;
  stamps: number;
  balance_after: number;
  reason: string;
  user_name: string | null;
  created_at: string;
}

export interface LoyaltyConfig {
  enabled: boolean;
  category: string;
  stamps_needed: number;
  reward_variant: string;
}

export interface Comanda {
  id: string;
  table_id: string | null;
  order_type?: OrderType;
  code?: number | null;
  label?: string | null;
  customer_id?: string | null;
  customer_phone?: string | null;
  delivery_address?: string | null;
  delivery_fee?: number;
  service_fee_enabled?: boolean;
  service_fee_percent?: number;
  discount_amount?: number;
  discount_reason?: string | null;
  origin?: string;
  customers?: { id: string; name: string; phone: string | null; loyalty_stamps: number } | null;
  status: ComandaStatus;
  /** Código que o cliente usa para ver a conta; some quando a comanda é encerrada. */
  access_code?: string | null;
  opened_by: string | null;
  closed_by: string | null;
  customer_name: string | null;
  notes: string | null;
  cancel_reason: string | null;
  opened_at: string;
  closed_at: string | null;
  dining_tables?: { number: number };
  comanda_items?: ComandaItem[];
  comanda_orders?: ComandaOrder[];
  app_users?: { name: string } | null;
}

export interface ComandaOrder {
  id: string;
  comanda_id: string;
  number: number;
  sent_at: string;
  sent_by_name: string | null;
}

export interface ComandaItem {
  id: string;
  comanda_id: string;
  product_id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  total: number;
  notes?: string | null;
  option_label?: string | null;
  variant_label?: string | null;
  /** Este item vai para viagem (embalar), mesmo numa comanda de mesa. */
  takeaway?: boolean;
  prep_sector?: PrepSector;
  prep_status?: PrepStatus;
  prep_flow?: PrepFlow;
  delivered_by_name?: string | null;
  cancelled_quantity?: number;
  delivered_quantity?: number;
  is_courtesy?: boolean;
  courtesy_reason?: string | null;
  origin?: string;
  loyalty_reward?: boolean;
  item_description?: string | null;
  sides?: ItemSide[] | null;
  order_id?: string | null;
  sent_at?: string | null;
  preparing_at?: string | null;
  ready_at?: string | null;
  delivered_at?: string | null;
  prep_updated_at?: string | null;
  created_at: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  name: string;
  price: number;
  prep_flow?: PrepFlow | null;
  template_id?: string | null;
  description?: string | null;
  prep_minutes_grill?: number | null;
  prep_minutes_kitchen?: number | null;
  sort_order: number;
}

/** Acompanhamento do catálogo (tela Acompanhamentos). */
export interface Side {
  id: string;
  name: string;
  available: boolean;
  stock_product_id: string | null;
  active: boolean;
}

/** Acompanhamento configurado no produto (padrão ou opção de troca/extra). */
export interface ProductSide {
  id: string;
  product_id: string;
  side_id?: string | null;
  name: string;
  is_default: boolean;
  can_remove: boolean;
  can_swap: boolean;
  as_substitute: boolean;
  as_extra: boolean;
  swap_price: number;
  extra_price: number;
  stock_product_id: string | null;
  available: boolean;
  /** Variação a que pertence (pelo nome); null = produto todo. */
  variant_name?: string | null;
  sort_order: number;
}

/** Cópia da composição escolhida, gravada no item da comanda. */
export type ItemSideAction = 'keep' | 'swap' | 'remove' | 'extra';
export interface ItemSide {
  name: string;
  action: ItemSideAction;
  /** Para 'swap': acompanhamento original substituído. */
  from?: string | null;
  price: number;
  stock_product_id?: string | null;
}

export interface ProductOption {
  id: string;
  product_id: string;
  label: string;
  sort_order: number;
}

/** Código da forma de pagamento (cadastrada na tabela payment_methods; ex.: cash, pix, vale_refeicao). */
export type PaymentMethod = string;

export interface SalePayment {
  method: PaymentMethod;
  amount: number;
}

export interface Sale {
  id: string;
  comanda_id: string | null;
  total: number;
  payments: SalePayment[];
  sold_by: string | null;
  created_at: string;
}

export type CashSessionStatus = 'open' | 'closed';

export interface CashSession {
  /** Total vendido por forma de pagamento (código -> valor), calculado pelo banco. */
  methods?: Record<string, number>;
  id: string;
  status: CashSessionStatus;
  opening_amount: number;
  closing_amount: number | null;
  expected_amount: number | null;
  difference: number | null;
  total_sales_cash: number;
  total_sales_pix: number;
  total_sales_card_debit: number;
  total_sales_card_credit: number;
  total_entries: number;
  total_withdrawals: number;
  total_expenses: number;
  opened_by: string | null;
  closed_by: string | null;
  opened_at: string;
  closed_at: string | null;
}

export type ManualMovementType = 'entry' | 'withdrawal' | 'expense';
/** Vendas geram 'sale_<codigo da forma de pagamento>'. */
export type CashMovementType = ManualMovementType | `sale_${string}`;

export interface CashMovement {
  id: string;
  session_id: string;
  type: CashMovementType;
  description: string;
  amount: number;
  comanda_id: string | null;
  user_id: string | null;
  created_at: string;
}

export type StockMovementType = 'in' | 'out' | 'sale' | 'adjustment';

export interface StockMovement {
  id: string;
  product_id: string;
  type: StockMovementType;
  quantity: number;
  description: string | null;
  user_id: string | null;
  user_name?: string | null;
  balance_before?: number | null;
  balance_after?: number | null;
  created_at: string;
}

export interface TableWithState {
  id: string;
  number: number;
  /** Código do QR da mesa (usado no endereço do cliente). */
  qr_token?: string;
  seats: number;
  active: boolean;
  comanda: Comanda | null;
}

export interface ComandaEvent {
  id: string;
  comanda_id: string;
  event_type: string;
  description: string;
  data: Record<string, unknown> | null;
  user_id: string | null;
  user_name: string | null;
  created_at: string;
}

export type PrepSector = 'kitchen' | 'buffet' | 'other';
export type PrepFlow = 'none' | 'kitchen' | 'grill' | 'grill_kitchen';
export type PrepStatus =
  | 'draft' | 'none' | 'waiting_production' | 'in_production' | 'waiting_kitchen' | 'waiting_grill' | 'ready' | 'delivered' | 'cancelled';
export type StageSector = 'grill' | 'kitchen';
export type StageStatus = 'pending' | 'in_progress' | 'done';

export const PREP_SECTOR_LABELS: Record<PrepSector, string> = {
  kitchen: 'Cozinha',
  buffet: 'Buffet',
  other: 'Outros',
};

export const PREP_FLOW_LABELS: Record<PrepFlow, string> = {
  none: 'Sem produção',
  kitchen: 'Somente cozinha',
  grill: 'Somente churrasqueira',
  grill_kitchen: 'Churrasqueira + cozinha',
};

export const PREP_STATUS_LABELS: Record<PrepStatus, string> = {
  draft: 'Não enviado',
  none: 'Sem produção',
  waiting_production: 'Aguardando produção',
  in_production: 'Em produção',
  waiting_kitchen: 'Aguardando complementos',
  waiting_grill: 'Aguardando churrasqueira',
  ready: 'Aguardando entrega',
  delivered: 'Entregue',
  cancelled: 'Cancelado',
};

export const STAGE_SECTOR_LABELS: Record<StageSector, string> = {
  grill: 'Churrasqueira',
  kitchen: 'Cozinha',
};

export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  pending: 'Aguardando',
  in_progress: 'Em preparo',
  done: 'Pronto',
};

export interface ItemStage {
  id: string;
  comanda_item_id: string;
  comanda_id: string;
  sector: StageSector;
  status: StageStatus;
  started_at: string | null;
  started_by_name: string | null;
  finished_at: string | null;
  finished_by_name: string | null;
  estimated_minutes?: number | null;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  cancel_ack_at?: string | null;
  cancel_ack_by_name?: string | null;
  created_at: string;
}
