-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "personal_id" INTEGER NOT NULL,
    "familia" UUID NOT NULL,
    "hash_token" TEXT NOT NULL,
    "revocado" BOOLEAN NOT NULL DEFAULT false,
    "expira_en" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "refresh_tokens_personal_id_familia_idx" ON "refresh_tokens"("personal_id", "familia");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "personal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RLS
ALTER TABLE "refresh_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "refresh_tokens" FORCE ROW LEVEL SECURITY;

CREATE POLICY "tenant_isolation_refresh_tokens" ON "refresh_tokens"
    AS PERMISSIVE FOR ALL
    TO public
    USING ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid)
    WITH CHECK ("tenant_id" = current_setting('app.current_tenant_id', true)::uuid);
