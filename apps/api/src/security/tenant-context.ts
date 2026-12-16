import { AsyncLocalStorage } from "node:async_hooks";
import mongoose from "mongoose";
import type { Schema } from "mongoose";

export interface TenantContext {
  businessId: string | null;
}

export const tenantContext = new AsyncLocalStorage<TenantContext>();

export function tenantPlugin(schema: Schema) {
  if (!schema.path("businessId")) return;

  schema.pre("save", function () {
    const context = tenantContext.getStore();
    if (context?.businessId && !this.get("businessId")) {
      this.set("businessId", context.businessId);
    }
  });

  schema.pre("find", function () {
    const context = tenantContext.getStore();
    if (context?.businessId) this.setQuery({ ...this.getQuery(), businessId: context.businessId });
  });

  schema.pre("findOne", function () {
    const context = tenantContext.getStore();
    if (context?.businessId) this.setQuery({ ...this.getQuery(), businessId: context.businessId });
  });

  schema.pre("countDocuments", function () {
    const context = tenantContext.getStore();
    if (context?.businessId) this.setQuery({ ...this.getQuery(), businessId: context.businessId });
  });

  schema.pre("findOneAndUpdate", function () {
    const context = tenantContext.getStore();
    if (context?.businessId) this.setQuery({ ...this.getQuery(), businessId: context.businessId });
  });

  schema.pre("updateOne", function () {
    const context = tenantContext.getStore();
    if (context?.businessId) this.setQuery({ ...this.getQuery(), businessId: context.businessId });
  });

  schema.pre("updateMany", function () {
    const context = tenantContext.getStore();
    if (context?.businessId) this.setQuery({ ...this.getQuery(), businessId: context.businessId });
  });

  schema.pre("deleteOne", function () {
    const context = tenantContext.getStore();
    if (context?.businessId) this.setQuery({ ...this.getQuery(), businessId: context.businessId });
  });

  schema.pre("deleteMany", function () {
    const context = tenantContext.getStore();
    if (context?.businessId) this.setQuery({ ...this.getQuery(), businessId: context.businessId });
  });
}

mongoose.plugin(tenantPlugin);
