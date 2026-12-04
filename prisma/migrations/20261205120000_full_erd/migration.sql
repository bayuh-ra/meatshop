-- CreateEnum
CREATE TYPE "order_channel" AS ENUM ('online', 'walk_in', 'phone');

-- CreateEnum
CREATE TYPE "fulfillment" AS ENUM ('delivery', 'pickup');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('placed', 'awaiting_confirmation', 'confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'collected', 'cancelled', 'failed_delivery');

-- CreateEnum
CREATE TYPE "order_event_type" AS ENUM ('status_change', 'note', 'edit', 'weight_change', 'payment', 'rider', 'refund');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('gcash', 'maya', 'card', 'wallet', 'cod', 'pay_at_pickup');

-- CreateEnum
CREATE TYPE "payment_status" AS ENUM ('unpaid', 'partially_paid', 'paid', 'partially_refunded', 'refunded', 'failed');

-- CreateEnum
CREATE TYPE "payment_provider" AS ENUM ('paymongo', 'wallet', 'cash');

-- CreateEnum
CREATE TYPE "pick_status" AS ENUM ('pending', 'picked', 'short', 'out_of_stock', 'removed');

-- CreateEnum
CREATE TYPE "refund_kind" AS ENUM ('full', 'partial');

-- CreateEnum
CREATE TYPE "refund_status" AS ENUM ('pending', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "wallet_txn_type" AS ENUM ('refund_credit', 'order_payment', 'order_payment_reversal', 'adjustment');

-- CreateEnum
CREATE TYPE "discount_type" AS ENUM ('percentage', 'fixed');

-- CreateEnum
CREATE TYPE "applied_discount_type" AS ENUM ('percentage', 'fixed', 'special_program');

-- CreateEnum
CREATE TYPE "discount_source" AS ENUM ('store_discount', 'special_program');

-- CreateEnum
CREATE TYPE "discount_period" AS ENUM ('weekly', 'monthly');

-- CreateEnum
CREATE TYPE "application_status" AS ENUM ('pending', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "product_unit" AS ENUM ('kg', 'pack', 'piece', 'tray');

-- CreateEnum
CREATE TYPE "storage_type" AS ENUM ('fresh', 'frozen', 'shelf');

-- CreateEnum
CREATE TYPE "cut_fee_type" AS ENUM ('free', 'per_kg', 'per_piece');

-- CreateEnum
CREATE TYPE "movement_type" AS ENUM ('receiving', 'sale', 'refund_restock', 'adjustment', 'wastage', 'expiry_write_off', 'count_correction');

-- CreateEnum
CREATE TYPE "receiving_status" AS ENUM ('posted', 'awaiting_approval', 'rejected');

-- CreateEnum
CREATE TYPE "count_status" AS ENUM ('in_progress', 'completed');

-- CreateEnum
CREATE TYPE "fee_model" AS ENUM ('flat', 'distance', 'tiers');

-- CreateEnum
CREATE TYPE "vehicle_type" AS ENUM ('bicycle', 'motorcycle', 'car', 'van');

-- CreateEnum
CREATE TYPE "rider_status" AS ENUM ('online', 'offline', 'suspended');

-- CreateEnum
CREATE TYPE "pod_method" AS ENUM ('photo', 'pin', 'signature');

-- CreateEnum
CREATE TYPE "psgc_city_kind" AS ENUM ('city', 'municipality', 'sub_municipality');

-- CreateEnum
CREATE TYPE "theme_mode" AS ENUM ('light', 'dark');

-- CreateEnum
CREATE TYPE "email_template" AS ENUM ('password_reset', 'staff_invite', 'order_confirmation', 'refund_notice', 'support_message');

-- CreateEnum
CREATE TYPE "email_status" AS ENUM ('queued', 'sent', 'failed');

-- CreateEnum
CREATE TYPE "ticket_status" AS ENUM ('open', 'closed');

-- CreateTable
CREATE TABLE "psgc_regions" (
    "code" VARCHAR(10) NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "psgc_regions_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "psgc_provinces" (
    "code" VARCHAR(10) NOT NULL,
    "region_code" VARCHAR(10) NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "psgc_provinces_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "psgc_cities" (
    "code" VARCHAR(10) NOT NULL,
    "region_code" VARCHAR(10) NOT NULL,
    "province_code" VARCHAR(10),
    "name" TEXT NOT NULL,
    "kind" "psgc_city_kind" NOT NULL,

    CONSTRAINT "psgc_cities_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "psgc_barangays" (
    "code" VARCHAR(10) NOT NULL,
    "city_code" VARCHAR(10) NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "psgc_barangays_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "wallets" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "balance_cents" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_transactions" (
    "id" UUID NOT NULL,
    "wallet_id" UUID NOT NULL,
    "type" "wallet_txn_type" NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "balance_after_cents" INTEGER NOT NULL,
    "order_id" UUID,
    "refund_id" UUID,
    "reference_key" TEXT NOT NULL,
    "reason" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "branch_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "rider_id" UUID,
    "delivery_zone_id" UUID,
    "cod_remittance_id" UUID,
    "special_program_id" UUID,
    "channel" "order_channel" NOT NULL,
    "fulfillment" "fulfillment" NOT NULL,
    "status" "order_status" NOT NULL,
    "payment_method" "payment_method" NOT NULL,
    "payment_status" "payment_status" NOT NULL,
    "delivery_address" JSONB,
    "slot" TEXT NOT NULL,
    "subtotal_cents" INTEGER NOT NULL,
    "store_discount_cents" INTEGER NOT NULL,
    "special_discount_cents" INTEGER NOT NULL,
    "cut_fees_cents" INTEGER NOT NULL,
    "delivery_fee_cents" INTEGER NOT NULL,
    "total_cents" INTEGER NOT NULL,
    "wallet_applied_cents" INTEGER NOT NULL,
    "amount_due_cents" INTEGER NOT NULL,
    "refunded_cents" INTEGER NOT NULL,
    "special_id_type" TEXT,
    "special_id_masked" TEXT,
    "pickup_pin" VARCHAR(6) NOT NULL,
    "prep_minutes" INTEGER NOT NULL,
    "cold_chain" BOOLEAN NOT NULL,
    "max_delivery_mins" INTEGER,
    "reject_reason" TEXT,
    "cancel_reason" TEXT,
    "placed_at" TIMESTAMPTZ NOT NULL,
    "confirmed_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "cancelled_at" TIMESTAMPTZ,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "branch_product_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "sold_by_weight" BOOLEAN NOT NULL,
    "est_weight_g" INTEGER,
    "actual_weight_g" INTEGER,
    "unit_price_cents" INTEGER NOT NULL,
    "line_subtotal_cents" INTEGER NOT NULL,
    "total_discount_cents" INTEGER NOT NULL,
    "final_price_cents" INTEGER NOT NULL,
    "cut_option_id" UUID,
    "cut_name" TEXT,
    "cut_fee_cents" INTEGER NOT NULL,
    "special_eligible" BOOLEAN NOT NULL,
    "pick_status" "pick_status" NOT NULL,
    "note" TEXT,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_item_discounts" (
    "id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "source" "discount_source" NOT NULL,
    "discount_id" UUID,
    "special_program_id" UUID,
    "name" TEXT NOT NULL,
    "type" "applied_discount_type" NOT NULL,
    "value" DECIMAL(10,2) NOT NULL,
    "amount_deducted_cents" INTEGER NOT NULL,
    "apply_order" SMALLINT NOT NULL,

    CONSTRAINT "order_item_discounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_events" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "user_id" UUID,
    "type" "order_event_type" NOT NULL,
    "from_status" "order_status",
    "to_status" "order_status",
    "note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "provider" "payment_provider" NOT NULL,
    "payment_intent_id" TEXT,
    "method" "payment_method" NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "fee_cents" INTEGER,
    "intent_status" TEXT NOT NULL,
    "paid_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_webhook_events" (
    "id" UUID NOT NULL,
    "provider_event_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payment_intent_id" TEXT,
    "payload" JSONB NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL,
    "processed_at" TIMESTAMPTZ,
    "error" TEXT,

    CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "kind" "refund_kind" NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "refund_status" NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refund_items" (
    "id" UUID NOT NULL,
    "refund_id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "quantity" INTEGER,
    "weight_g" INTEGER,
    "amount_cents" INTEGER NOT NULL,
    "restock" BOOLEAN NOT NULL,

    CONSTRAINT "refund_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_zones" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "from_km" DECIMAL(5,2) NOT NULL,
    "radius_km" DECIMAL(5,2) NOT NULL,
    "fee_model" "fee_model" NOT NULL,
    "flat_fee_cents" INTEGER,
    "base_fee_cents" INTEGER,
    "per_km_cents" INTEGER,
    "free_above_cents" INTEGER,
    "min_order_cents" INTEGER NOT NULL,
    "eta_mins" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL,

    CONSTRAINT "delivery_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "riders" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "vehicle" "vehicle_type" NOT NULL,
    "plate_no" TEXT NOT NULL,
    "status" "rider_status" NOT NULL,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "last_seen_at" TIMESTAMPTZ,
    "nav_app" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proof_of_delivery" (
    "order_id" UUID NOT NULL,
    "rider_id" UUID NOT NULL,
    "method" "pod_method" NOT NULL,
    "photo_key" TEXT,
    "signature_key" TEXT,
    "pin_verified" BOOLEAN NOT NULL,
    "cash_collected_cents" INTEGER,
    "delivered_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "proof_of_delivery_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "cod_remittances" (
    "id" UUID NOT NULL,
    "rider_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "received_by" UUID NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL,
    "note" TEXT,

    CONSTRAINT "cod_remittances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "description" TEXT,
    "unit" "product_unit" NOT NULL,
    "size" TEXT,
    "sold_by_weight" BOOLEAN NOT NULL,
    "est_weight_g" INTEGER,
    "min_weight_g" INTEGER,
    "weight_choices_g" INTEGER[],
    "storage" "storage_type" NOT NULL,
    "special_discount_eligible" BOOLEAN NOT NULL,
    "is_active" BOOLEAN NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_images" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "alt_text" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "sort_order" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "parent_id" UUID,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "image_key" TEXT,
    "is_active" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_categories" (
    "product_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("product_id","category_id")
);

-- CreateTable
CREATE TABLE "cut_options" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "fee_cents" INTEGER NOT NULL,
    "fee_type" "cut_fee_type" NOT NULL,
    "prep_mins" INTEGER NOT NULL,
    "instructions" TEXT,
    "is_active" BOOLEAN NOT NULL,

    CONSTRAINT "cut_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_cut_options" (
    "product_id" UUID NOT NULL,
    "cut_option_id" UUID NOT NULL,

    CONSTRAINT "product_cut_options_pkey" PRIMARY KEY ("product_id","cut_option_id")
);

-- CreateTable
CREATE TABLE "branch_products" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "price_cents" INTEGER NOT NULL,
    "is_available" BOOLEAN NOT NULL,
    "reorder_point" INTEGER NOT NULL,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "branch_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discounts" (
    "id" UUID NOT NULL,
    "branch_product_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "discount_type" NOT NULL,
    "value" DECIMAL(10,2) NOT NULL,
    "starts_at" TIMESTAMPTZ NOT NULL,
    "ends_at" TIMESTAMPTZ,
    "is_active" BOOLEAN NOT NULL,
    "stackable" BOOLEAN NOT NULL,
    "priority" INTEGER NOT NULL,
    "min_quantity" INTEGER,
    "usage_limit" INTEGER,
    "per_customer_limit" INTEGER,
    "used_count" INTEGER NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "discounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "special_discount_programs" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rate_percent" DECIMAL(5,2) NOT NULL,
    "purchase_cap_cents" INTEGER NOT NULL,
    "period" "discount_period" NOT NULL,
    "week_start_day" SMALLINT NOT NULL,
    "carry_over_unused" BOOLEAN NOT NULL,
    "vat_exempt" BOOLEAN NOT NULL,
    "combinable_with_promos" BOOLEAN NOT NULL,
    "is_active" BOOLEAN NOT NULL,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "special_discount_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "special_discount_program_categories" (
    "program_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,

    CONSTRAINT "special_discount_program_categories_pkey" PRIMARY KEY ("program_id","category_id")
);

-- CreateTable
CREATE TABLE "special_discount_program_history" (
    "id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "changed_by" UUID NOT NULL,
    "old_values" JSONB NOT NULL,
    "new_values" JSONB NOT NULL,
    "changed_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "special_discount_program_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "special_discount_applications" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "id_type" TEXT NOT NULL,
    "id_number_encrypted" TEXT NOT NULL,
    "id_number_last4" CHAR(4) NOT NULL,
    "id_photo_key" TEXT NOT NULL,
    "status" "application_status" NOT NULL,
    "rejection_reason" TEXT,
    "reviewed_by" UUID,
    "reviewed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "special_discount_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "special_discount_usages" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "program_id" UUID NOT NULL,
    "period_start" DATE NOT NULL,
    "eligible_amount_used_cents" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "special_discount_usages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "special_discount_usage_entries" (
    "id" UUID NOT NULL,
    "usage_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "special_discount_usage_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_batches" (
    "id" UUID NOT NULL,
    "branch_product_id" UUID NOT NULL,
    "receiving_line_id" UUID,
    "batch_code" TEXT,
    "initial_quantity" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost_cents" INTEGER,
    "expiry_date" DATE NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL,
    "branch_product_id" UUID NOT NULL,
    "batch_id" UUID,
    "type" "movement_type" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT,
    "order_id" UUID,
    "refund_id" UUID,
    "receiving_id" UUID,
    "stock_count_id" UUID,
    "user_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "contact_person" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "terms" TEXT,
    "lead_days" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receivings" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID,
    "receipt_no" TEXT NOT NULL,
    "photo_key" TEXT,
    "status" "receiving_status" NOT NULL,
    "received_by" UUID NOT NULL,
    "approved_by" UUID,
    "received_at" TIMESTAMPTZ NOT NULL,
    "note" TEXT,

    CONSTRAINT "receivings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receiving_lines" (
    "id" UUID NOT NULL,
    "receiving_id" UUID NOT NULL,
    "branch_product_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "weight_g" INTEGER,
    "unit_cost_cents" INTEGER NOT NULL,
    "batch_code" TEXT,
    "expiry_date" DATE NOT NULL,

    CONSTRAINT "receiving_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_counts" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "counted_by" UUID NOT NULL,
    "status" "count_status" NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL,
    "completed_at" TIMESTAMPTZ,

    CONSTRAINT "stock_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_count_lines" (
    "stock_count_id" UUID NOT NULL,
    "branch_product_id" UUID NOT NULL,
    "expected_qty" INTEGER NOT NULL,
    "counted_qty" INTEGER NOT NULL,

    CONSTRAINT "stock_count_lines_pkey" PRIMARY KEY ("stock_count_id","branch_product_id")
);

-- CreateTable
CREATE TABLE "settings" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "branch_id" UUID,
    "value" JSONB NOT NULL,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "theme_settings" (
    "id" UUID NOT NULL,
    "primary_color" VARCHAR(7) NOT NULL,
    "accent_color" VARCHAR(7) NOT NULL,
    "logo_key" TEXT,
    "default_mode" "theme_mode" NOT NULL,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "theme_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_flags" (
    "key" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL,
    "description" TEXT,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "plan_limits" (
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "plan_limits_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "branch_id" UUID,
    "module_id" UUID,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" UUID,
    "detail" TEXT,
    "old_values" JSONB,
    "new_values" JSONB,
    "ip_address" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "order_id" UUID,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_logs" (
    "id" UUID NOT NULL,
    "to_email" TEXT NOT NULL,
    "template" "email_template" NOT NULL,
    "user_id" UUID,
    "order_id" UUID,
    "refund_id" UUID,
    "provider_message_id" TEXT,
    "status" "email_status" NOT NULL,
    "error" TEXT,
    "sent_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" UUID NOT NULL,
    "customer_id" UUID,
    "branch_id" UUID,
    "order_id" UUID,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" "ticket_status" NOT NULL,
    "emailed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "psgc_provinces_region_code_idx" ON "psgc_provinces"("region_code");

-- CreateIndex
CREATE INDEX "psgc_cities_region_code_idx" ON "psgc_cities"("region_code");

-- CreateIndex
CREATE INDEX "psgc_cities_province_code_idx" ON "psgc_cities"("province_code");

-- CreateIndex
CREATE INDEX "psgc_barangays_city_code_idx" ON "psgc_barangays"("city_code");

-- CreateIndex
CREATE UNIQUE INDEX "wallets_customer_id_key" ON "wallets"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_transactions_reference_key_key" ON "wallet_transactions"("reference_key");

-- CreateIndex
CREATE INDEX "wallet_transactions_wallet_id_idx" ON "wallet_transactions"("wallet_id");

-- CreateIndex
CREATE INDEX "wallet_transactions_order_id_idx" ON "wallet_transactions"("order_id");

-- CreateIndex
CREATE INDEX "wallet_transactions_refund_id_idx" ON "wallet_transactions"("refund_id");

-- CreateIndex
CREATE INDEX "wallet_transactions_created_by_idx" ON "wallet_transactions"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "orders_number_key" ON "orders"("number");

-- CreateIndex
CREATE UNIQUE INDEX "orders_idempotency_key_key" ON "orders"("idempotency_key");

-- CreateIndex
CREATE INDEX "orders_rider_id_idx" ON "orders"("rider_id");

-- CreateIndex
CREATE INDEX "orders_delivery_zone_id_idx" ON "orders"("delivery_zone_id");

-- CreateIndex
CREATE INDEX "orders_cod_remittance_id_idx" ON "orders"("cod_remittance_id");

-- CreateIndex
CREATE INDEX "orders_special_program_id_idx" ON "orders"("special_program_id");

-- CreateIndex
CREATE INDEX "orders_branch_id_status_placed_at_idx" ON "orders"("branch_id", "status", "placed_at");

-- CreateIndex
CREATE INDEX "orders_customer_id_placed_at_idx" ON "orders"("customer_id", "placed_at");

-- CreateIndex
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX "order_items_branch_product_id_idx" ON "order_items"("branch_product_id");

-- CreateIndex
CREATE INDEX "order_items_product_id_idx" ON "order_items"("product_id");

-- CreateIndex
CREATE INDEX "order_items_cut_option_id_idx" ON "order_items"("cut_option_id");

-- CreateIndex
CREATE INDEX "order_item_discounts_order_item_id_idx" ON "order_item_discounts"("order_item_id");

-- CreateIndex
CREATE INDEX "order_item_discounts_discount_id_idx" ON "order_item_discounts"("discount_id");

-- CreateIndex
CREATE INDEX "order_item_discounts_special_program_id_idx" ON "order_item_discounts"("special_program_id");

-- CreateIndex
CREATE INDEX "order_events_order_id_idx" ON "order_events"("order_id");

-- CreateIndex
CREATE INDEX "order_events_user_id_idx" ON "order_events"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_payment_intent_id_key" ON "payments"("payment_intent_id");

-- CreateIndex
CREATE INDEX "payments_order_id_idx" ON "payments"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_events_provider_event_id_key" ON "payment_webhook_events"("provider_event_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_idempotency_key_key" ON "refunds"("idempotency_key");

-- CreateIndex
CREATE INDEX "refunds_order_id_idx" ON "refunds"("order_id");

-- CreateIndex
CREATE INDEX "refunds_created_by_idx" ON "refunds"("created_by");

-- CreateIndex
CREATE INDEX "refund_items_refund_id_idx" ON "refund_items"("refund_id");

-- CreateIndex
CREATE INDEX "refund_items_order_item_id_idx" ON "refund_items"("order_item_id");

-- CreateIndex
CREATE INDEX "delivery_zones_branch_id_idx" ON "delivery_zones"("branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "riders_user_id_key" ON "riders"("user_id");

-- CreateIndex
CREATE INDEX "proof_of_delivery_rider_id_idx" ON "proof_of_delivery"("rider_id");

-- CreateIndex
CREATE INDEX "cod_remittances_rider_id_idx" ON "cod_remittances"("rider_id");

-- CreateIndex
CREATE INDEX "cod_remittances_branch_id_idx" ON "cod_remittances"("branch_id");

-- CreateIndex
CREATE INDEX "cod_remittances_received_by_idx" ON "cod_remittances"("received_by");

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE INDEX "products_created_by_idx" ON "products"("created_by");

-- CreateIndex
CREATE INDEX "product_images_product_id_idx" ON "product_images"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "categories_parent_id_idx" ON "categories"("parent_id");

-- CreateIndex
CREATE INDEX "branch_products_branch_id_idx" ON "branch_products"("branch_id");

-- CreateIndex
CREATE INDEX "branch_products_updated_by_idx" ON "branch_products"("updated_by");

-- CreateIndex
CREATE UNIQUE INDEX "branch_products_product_id_branch_id_key" ON "branch_products"("product_id", "branch_id");

-- CreateIndex
CREATE INDEX "discounts_branch_product_id_idx" ON "discounts"("branch_product_id");

-- CreateIndex
CREATE INDEX "discounts_created_by_idx" ON "discounts"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "special_discount_programs_code_key" ON "special_discount_programs"("code");

-- CreateIndex
CREATE INDEX "special_discount_programs_updated_by_idx" ON "special_discount_programs"("updated_by");

-- CreateIndex
CREATE INDEX "special_discount_program_history_program_id_idx" ON "special_discount_program_history"("program_id");

-- CreateIndex
CREATE INDEX "special_discount_program_history_changed_by_idx" ON "special_discount_program_history"("changed_by");

-- CreateIndex
CREATE INDEX "special_discount_applications_customer_id_idx" ON "special_discount_applications"("customer_id");

-- CreateIndex
CREATE INDEX "special_discount_applications_program_id_idx" ON "special_discount_applications"("program_id");

-- CreateIndex
CREATE INDEX "special_discount_applications_reviewed_by_idx" ON "special_discount_applications"("reviewed_by");

-- CreateIndex
CREATE INDEX "special_discount_usages_program_id_idx" ON "special_discount_usages"("program_id");

-- CreateIndex
CREATE UNIQUE INDEX "special_discount_usages_customer_id_program_id_period_start_key" ON "special_discount_usages"("customer_id", "program_id", "period_start");

-- CreateIndex
CREATE UNIQUE INDEX "special_discount_usage_entries_idempotency_key_key" ON "special_discount_usage_entries"("idempotency_key");

-- CreateIndex
CREATE INDEX "special_discount_usage_entries_usage_id_idx" ON "special_discount_usage_entries"("usage_id");

-- CreateIndex
CREATE INDEX "special_discount_usage_entries_order_id_idx" ON "special_discount_usage_entries"("order_id");

-- CreateIndex
CREATE INDEX "inventory_batches_branch_product_id_idx" ON "inventory_batches"("branch_product_id");

-- CreateIndex
CREATE INDEX "inventory_batches_receiving_line_id_idx" ON "inventory_batches"("receiving_line_id");

-- CreateIndex
CREATE INDEX "inventory_movements_branch_product_id_idx" ON "inventory_movements"("branch_product_id");

-- CreateIndex
CREATE INDEX "inventory_movements_batch_id_idx" ON "inventory_movements"("batch_id");

-- CreateIndex
CREATE INDEX "inventory_movements_order_id_idx" ON "inventory_movements"("order_id");

-- CreateIndex
CREATE INDEX "inventory_movements_refund_id_idx" ON "inventory_movements"("refund_id");

-- CreateIndex
CREATE INDEX "inventory_movements_receiving_id_idx" ON "inventory_movements"("receiving_id");

-- CreateIndex
CREATE INDEX "inventory_movements_stock_count_id_idx" ON "inventory_movements"("stock_count_id");

-- CreateIndex
CREATE INDEX "inventory_movements_user_id_idx" ON "inventory_movements"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "receivings_number_key" ON "receivings"("number");

-- CreateIndex
CREATE INDEX "receivings_branch_id_idx" ON "receivings"("branch_id");

-- CreateIndex
CREATE INDEX "receivings_supplier_id_idx" ON "receivings"("supplier_id");

-- CreateIndex
CREATE INDEX "receivings_received_by_idx" ON "receivings"("received_by");

-- CreateIndex
CREATE INDEX "receivings_approved_by_idx" ON "receivings"("approved_by");

-- CreateIndex
CREATE INDEX "receiving_lines_receiving_id_idx" ON "receiving_lines"("receiving_id");

-- CreateIndex
CREATE INDEX "receiving_lines_branch_product_id_idx" ON "receiving_lines"("branch_product_id");

-- CreateIndex
CREATE INDEX "stock_counts_branch_id_idx" ON "stock_counts"("branch_id");

-- CreateIndex
CREATE INDEX "stock_counts_counted_by_idx" ON "stock_counts"("counted_by");

-- CreateIndex
CREATE INDEX "settings_branch_id_idx" ON "settings"("branch_id");

-- CreateIndex
CREATE INDEX "settings_updated_by_idx" ON "settings"("updated_by");

-- CreateIndex
CREATE UNIQUE INDEX "settings_key_branch_id_key" ON "settings"("key", "branch_id");

-- CreateIndex
CREATE INDEX "theme_settings_updated_by_idx" ON "theme_settings"("updated_by");

-- CreateIndex
CREATE INDEX "feature_flags_updated_by_idx" ON "feature_flags"("updated_by");

-- CreateIndex
CREATE INDEX "plan_limits_updated_by_idx" ON "plan_limits"("updated_by");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_idx" ON "audit_logs"("user_id");

-- CreateIndex
CREATE INDEX "audit_logs_branch_id_idx" ON "audit_logs"("branch_id");

-- CreateIndex
CREATE INDEX "audit_logs_module_id_idx" ON "audit_logs"("module_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_idx" ON "notifications"("user_id");

-- CreateIndex
CREATE INDEX "notifications_order_id_idx" ON "notifications"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");

-- CreateIndex
CREATE INDEX "email_logs_user_id_idx" ON "email_logs"("user_id");

-- CreateIndex
CREATE INDEX "email_logs_order_id_idx" ON "email_logs"("order_id");

-- CreateIndex
CREATE INDEX "email_logs_refund_id_idx" ON "email_logs"("refund_id");

-- CreateIndex
CREATE INDEX "support_tickets_customer_id_idx" ON "support_tickets"("customer_id");

-- CreateIndex
CREATE INDEX "support_tickets_branch_id_idx" ON "support_tickets"("branch_id");

-- CreateIndex
CREATE INDEX "support_tickets_order_id_idx" ON "support_tickets"("order_id");

-- AddForeignKey
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_region_code_fkey" FOREIGN KEY ("region_code") REFERENCES "psgc_regions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "psgc_provinces"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_city_code_fkey" FOREIGN KEY ("city_code") REFERENCES "psgc_cities"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_barangay_code_fkey" FOREIGN KEY ("barangay_code") REFERENCES "psgc_barangays"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "psgc_provinces" ADD CONSTRAINT "psgc_provinces_region_code_fkey" FOREIGN KEY ("region_code") REFERENCES "psgc_regions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "psgc_cities" ADD CONSTRAINT "psgc_cities_region_code_fkey" FOREIGN KEY ("region_code") REFERENCES "psgc_regions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "psgc_cities" ADD CONSTRAINT "psgc_cities_province_code_fkey" FOREIGN KEY ("province_code") REFERENCES "psgc_provinces"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "psgc_barangays" ADD CONSTRAINT "psgc_barangays_city_code_fkey" FOREIGN KEY ("city_code") REFERENCES "psgc_cities"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "refunds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_rider_id_fkey" FOREIGN KEY ("rider_id") REFERENCES "riders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_delivery_zone_id_fkey" FOREIGN KEY ("delivery_zone_id") REFERENCES "delivery_zones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_cod_remittance_id_fkey" FOREIGN KEY ("cod_remittance_id") REFERENCES "cod_remittances"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_special_program_id_fkey" FOREIGN KEY ("special_program_id") REFERENCES "special_discount_programs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_branch_product_id_fkey" FOREIGN KEY ("branch_product_id") REFERENCES "branch_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_cut_option_id_fkey" FOREIGN KEY ("cut_option_id") REFERENCES "cut_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_item_discounts" ADD CONSTRAINT "order_item_discounts_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_item_discounts" ADD CONSTRAINT "order_item_discounts_discount_id_fkey" FOREIGN KEY ("discount_id") REFERENCES "discounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_item_discounts" ADD CONSTRAINT "order_item_discounts_special_program_id_fkey" FOREIGN KEY ("special_program_id") REFERENCES "special_discount_programs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refund_items" ADD CONSTRAINT "refund_items_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "refunds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refund_items" ADD CONSTRAINT "refund_items_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "riders" ADD CONSTRAINT "riders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proof_of_delivery" ADD CONSTRAINT "proof_of_delivery_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proof_of_delivery" ADD CONSTRAINT "proof_of_delivery_rider_id_fkey" FOREIGN KEY ("rider_id") REFERENCES "riders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cod_remittances" ADD CONSTRAINT "cod_remittances_rider_id_fkey" FOREIGN KEY ("rider_id") REFERENCES "riders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cod_remittances" ADD CONSTRAINT "cod_remittances_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cod_remittances" ADD CONSTRAINT "cod_remittances_received_by_fkey" FOREIGN KEY ("received_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_cut_options" ADD CONSTRAINT "product_cut_options_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_cut_options" ADD CONSTRAINT "product_cut_options_cut_option_id_fkey" FOREIGN KEY ("cut_option_id") REFERENCES "cut_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_products" ADD CONSTRAINT "branch_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_products" ADD CONSTRAINT "branch_products_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_products" ADD CONSTRAINT "branch_products_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discounts" ADD CONSTRAINT "discounts_branch_product_id_fkey" FOREIGN KEY ("branch_product_id") REFERENCES "branch_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discounts" ADD CONSTRAINT "discounts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_programs" ADD CONSTRAINT "special_discount_programs_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_program_categories" ADD CONSTRAINT "special_discount_program_categories_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "special_discount_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_program_categories" ADD CONSTRAINT "special_discount_program_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_program_history" ADD CONSTRAINT "special_discount_program_history_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "special_discount_programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_program_history" ADD CONSTRAINT "special_discount_program_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_applications" ADD CONSTRAINT "special_discount_applications_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_applications" ADD CONSTRAINT "special_discount_applications_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "special_discount_programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_applications" ADD CONSTRAINT "special_discount_applications_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_usages" ADD CONSTRAINT "special_discount_usages_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_usages" ADD CONSTRAINT "special_discount_usages_program_id_fkey" FOREIGN KEY ("program_id") REFERENCES "special_discount_programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_usage_entries" ADD CONSTRAINT "special_discount_usage_entries_usage_id_fkey" FOREIGN KEY ("usage_id") REFERENCES "special_discount_usages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "special_discount_usage_entries" ADD CONSTRAINT "special_discount_usage_entries_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_branch_product_id_fkey" FOREIGN KEY ("branch_product_id") REFERENCES "branch_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_receiving_line_id_fkey" FOREIGN KEY ("receiving_line_id") REFERENCES "receiving_lines"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_branch_product_id_fkey" FOREIGN KEY ("branch_product_id") REFERENCES "branch_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "inventory_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "refunds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_receiving_id_fkey" FOREIGN KEY ("receiving_id") REFERENCES "receivings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_stock_count_id_fkey" FOREIGN KEY ("stock_count_id") REFERENCES "stock_counts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivings" ADD CONSTRAINT "receivings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivings" ADD CONSTRAINT "receivings_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivings" ADD CONSTRAINT "receivings_received_by_fkey" FOREIGN KEY ("received_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receivings" ADD CONSTRAINT "receivings_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_lines" ADD CONSTRAINT "receiving_lines_receiving_id_fkey" FOREIGN KEY ("receiving_id") REFERENCES "receivings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receiving_lines" ADD CONSTRAINT "receiving_lines_branch_product_id_fkey" FOREIGN KEY ("branch_product_id") REFERENCES "branch_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_counted_by_fkey" FOREIGN KEY ("counted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_stock_count_id_fkey" FOREIGN KEY ("stock_count_id") REFERENCES "stock_counts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_branch_product_id_fkey" FOREIGN KEY ("branch_product_id") REFERENCES "branch_products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settings" ADD CONSTRAINT "settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settings" ADD CONSTRAINT "settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "theme_settings" ADD CONSTRAINT "theme_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feature_flags" ADD CONSTRAINT "feature_flags_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_limits" ADD CONSTRAINT "plan_limits_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "modules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "refunds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

