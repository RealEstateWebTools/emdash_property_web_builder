/**
 * EmDash plugin runtime for pwb-valuation.
 *
 * Handles:
 *   - POST        /_emdash/api/plugins/pwb-valuation/submit  (public)
 *   - GET         /_emdash/api/plugins/pwb-valuation/list    (admin-only, cursor-paginated)
 *   - POST|PATCH  /_emdash/api/plugins/pwb-valuation/status  (admin-only, update request status)
 *   - POST|DELETE /_emdash/api/plugins/pwb-valuation/delete  (admin-only, delete request)
 *   - POST        /_emdash/api/plugins/pwb-valuation/admin   (Block Kit admin UI)
 */

import { PluginRouteError } from "emdash";
import { consumeRateLimit, VALUATION_RATE_LIMIT } from "./rate-limit.js";

export const VALUATION_LIMITS = Object.freeze({
  name: 120,
  email: 254,
  phone: 40,
  address: 300,
  notes: 2000,
});

export const ALLOWED_PROPERTY_TYPES = Object.freeze([
  "house",
  "apartment",
  "villa",
  "townhouse",
  "commercial",
  "land",
  "other",
]);

export const ALLOWED_BEDROOMS = Object.freeze([
  "studio",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6+",
]);

export const ALLOWED_CONDITIONS = Object.freeze([
  "excellent",
  "good",
  "needs_work",
  "unknown",
]);

export const VALUATION_STATUSES = Object.freeze([
  "new",
  "reviewed",
  "contacted",
  "completed",
  "archived",
]);

const PROPERTY_TYPE_SET = new Set(["", ...ALLOWED_PROPERTY_TYPES]);
const BEDROOMS_SET = new Set(["", ...ALLOWED_BEDROOMS]);
const CONDITION_SET = new Set(["", ...ALLOWED_CONDITIONS]);
const STATUS_SET = new Set(VALUATION_STATUSES);

const STATUS_LABELS = Object.freeze({
  new: "New",
  reviewed: "Reviewed",
  contacted: "Contacted",
  completed: "Completed",
  archived: "Archived",
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SINGLE_LINE_CONTROL = /[\r\n\0]/;
const DEFAULT_LIST_LIMIT = 50;
const MAX_LIST_LIMIT = 100;
const ADMIN_PAGE_SIZE = 50;
const TABLE_BLOCK_PREFIX = "valuations-table";

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function isValidEmail(email) {
  if (!email || email.length > VALUATION_LIMITS.email) return false;
  if (SINGLE_LINE_CONTROL.test(email) || !EMAIL_PATTERN.test(email)) return false;
  const atIndex = email.indexOf("@");
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  if (local.length === 0 || local.length > 64 || domain.length === 0 || domain.length > 253) {
    return false;
  }
  if (local.includes("..") || domain.includes("..") || domain.startsWith(".") || domain.endsWith(".")) {
    return false;
  }
  return true;
}

/**
 * Validate and normalize a public valuation submission.
 * Returns `{ ok: true, value }` or `{ ok: false, message }`.
 */
export function validateValuationSubmission(input) {
  const body = isRecord(input) ? input : {};

  const name = readString(body.name);
  const email = readString(body.email);
  const phone = readString(body.phone);
  const address = readString(body.address);
  const propertyType = readString(body.property_type);
  const bedrooms = readString(body.bedrooms);
  const condition = readString(body.condition);
  const notes = readString(body.notes);

  if (!name || !email || !address) {
    return { ok: false, message: "name, email, and address are required" };
  }

  if (SINGLE_LINE_CONTROL.test(name) || name.length > VALUATION_LIMITS.name) {
    return { ok: false, message: `name must be a single line of at most ${VALUATION_LIMITS.name} characters` };
  }

  if (!isValidEmail(email)) {
    return { ok: false, message: "email must be a valid email address" };
  }

  if (phone && (SINGLE_LINE_CONTROL.test(phone) || phone.length > VALUATION_LIMITS.phone)) {
    return { ok: false, message: `phone must be a single line of at most ${VALUATION_LIMITS.phone} characters` };
  }

  if (SINGLE_LINE_CONTROL.test(address) || address.length > VALUATION_LIMITS.address) {
    return { ok: false, message: `address must be a single line of at most ${VALUATION_LIMITS.address} characters` };
  }

  if (!PROPERTY_TYPE_SET.has(propertyType)) {
    return { ok: false, message: `property_type must be one of: ${ALLOWED_PROPERTY_TYPES.join(", ")}` };
  }

  if (!BEDROOMS_SET.has(bedrooms)) {
    return { ok: false, message: `bedrooms must be one of: ${ALLOWED_BEDROOMS.join(", ")}` };
  }

  if (!CONDITION_SET.has(condition)) {
    return { ok: false, message: `condition must be one of: ${ALLOWED_CONDITIONS.join(", ")}` };
  }

  if (notes.includes("\0") || notes.length > VALUATION_LIMITS.notes) {
    return { ok: false, message: `notes must be at most ${VALUATION_LIMITS.notes} characters` };
  }

  return {
    ok: true,
    value: {
      name,
      email,
      phone,
      address,
      propertyType,
      bedrooms,
      condition,
      notes,
    },
  };
}

function normalizeStatusFilter(value) {
  return typeof value === "string" && STATUS_SET.has(value) ? value : undefined;
}

function parseIdParam(value) {
  const id = readString(value);
  if (!id || id.length > 128 || SINGLE_LINE_CONTROL.test(id)) return null;
  return id;
}

function parseListQuery(input) {
  const params = isRecord(input) ? input : {};

  let limit = DEFAULT_LIST_LIMIT;
  if (params.limit !== undefined && params.limit !== "") {
    const parsed = Number(params.limit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIST_LIMIT) {
      throw new PluginRouteError(
        "VALIDATION_ERROR",
        `limit must be an integer between 1 and ${MAX_LIST_LIMIT}`,
        422,
      );
    }
    limit = parsed;
  }

  let cursor;
  if (params.cursor !== undefined && params.cursor !== "") {
    if (typeof params.cursor !== "string" || params.cursor.length > 512) {
      throw new PluginRouteError("VALIDATION_ERROR", "cursor must be a non-empty string", 422);
    }
    cursor = params.cursor;
  }

  let status;
  if (params.status !== undefined && params.status !== "") {
    if (typeof params.status !== "string" || !STATUS_SET.has(params.status)) {
      throw new PluginRouteError(
        "VALIDATION_ERROR",
        `status must be one of: ${VALUATION_STATUSES.join(", ")}`,
        422,
      );
    }
    status = params.status;
  }

  return { limit, cursor, status };
}

function extractFilterFromBlockId(blockId) {
  if (typeof blockId !== "string" || !blockId.startsWith(`${TABLE_BLOCK_PREFIX}:`)) return undefined;
  return normalizeStatusFilter(blockId.slice(TABLE_BLOCK_PREFIX.length + 1));
}

export function buildValuationRows(items, filterStatus) {
  return items.map((item) => ({
    name: item.data.name || "—",
    email: item.data.email || "—",
    phone: item.data.phone || "—",
    address: item.data.address || "—",
    propertyType: item.data.propertyType || "—",
    bedrooms: item.data.bedrooms || "—",
    condition: item.data.condition || "—",
    status: item.data.status ?? "new",
    createdAt: item.data.createdAt ?? "—",
    actions: {
      type: "button",
      action_id: "view_valuation",
      label: "Manage",
      style: "secondary",
      value: {
        id: item.id,
        ...(filterStatus ? { filterStatus } : {}),
      },
    },
  }));
}

export function buildListBlocks(result, options = {}) {
  const {
    filterStatus,
    counts,
    isPaginated = false,
    banner,
  } = options;

  const blocks = [{ type: "header", text: "Valuation Requests" }];

  if (banner) {
    blocks.push({
      type: "banner",
      variant: banner.variant ?? "default",
      title: banner.title,
      ...(banner.description ? { description: banner.description } : {}),
    });
  }

  blocks.push({
    type: "actions",
    elements: [
      {
        type: "button",
        action_id: "filter_status",
        label: "All",
        value: "all",
        style: filterStatus ? "secondary" : "primary",
      },
      ...VALUATION_STATUSES.map((status) => ({
        type: "button",
        action_id: "filter_status",
        label: STATUS_LABELS[status],
        value: status,
        style: filterStatus === status ? "primary" : "secondary",
      })),
    ],
  });

  if (result.items.length === 0) {
    blocks.push({
      type: "section",
      text: filterStatus
        ? `No ${STATUS_LABELS[filterStatus].toLowerCase()} valuation requests found.`
        : "No valuation requests yet.",
    });
    if (isPaginated) {
      blocks.push({
        type: "actions",
        elements: [
          {
            type: "button",
            action_id: "filter_status",
            label: "← First page",
            value: filterStatus ?? "all",
            style: "secondary",
          },
        ],
      });
    }
    return blocks;
  }

  const totalValue = counts?.total ?? result.items.length;
  const newValue = counts?.newCount ?? result.items.filter((i) => i.data.status === "new").length;
  const statsItems = [
    { label: "Total", value: String(totalValue) },
    { label: "New", value: String(newValue) },
  ];
  if (filterStatus) {
    statsItems.push({ label: "Filter", value: STATUS_LABELS[filterStatus] });
  }

  blocks.push(
    {
      type: "stats",
      items: statsItems,
    },
    { type: "divider" },
    {
      type: "table",
      block_id: filterStatus ? `${TABLE_BLOCK_PREFIX}:${filterStatus}` : TABLE_BLOCK_PREFIX,
      page_action_id: "paginate_valuations",
      ...(result.hasMore && result.cursor ? { next_cursor: result.cursor } : {}),
      columns: [
        { key: "name", label: "Name", format: "text" },
        { key: "email", label: "Email", format: "text" },
        { key: "address", label: "Address", format: "text" },
        { key: "propertyType", label: "Type", format: "text" },
        { key: "bedrooms", label: "Beds", format: "text" },
        { key: "condition", label: "Condition", format: "text" },
        { key: "status", label: "Status", format: "badge" },
        { key: "createdAt", label: "Submitted", format: "relative_time" },
        { key: "actions", label: "", format: "element" },
      ],
      rows: buildValuationRows(result.items, filterStatus),
    },
  );

  if (isPaginated) {
    blocks.push({
      type: "actions",
      elements: [
        {
          type: "button",
          action_id: "filter_status",
          label: "← First page",
          value: filterStatus ?? "all",
          style: "secondary",
        },
      ],
    });
  }

  return blocks;
}

export function buildDetailBlocks(id, item, options = {}) {
  const { filterStatus, banner } = options;
  const currentStatus = item.status ?? "new";

  const blocks = [{ type: "header", text: `Valuation Request: ${item.name || id}` }];

  if (banner) {
    blocks.push({
      type: "banner",
      variant: banner.variant ?? "default",
      title: banner.title,
      ...(banner.description ? { description: banner.description } : {}),
    });
  }

  const fields = [
    { label: "Request ID", value: id },
    { label: "Status", value: STATUS_LABELS[currentStatus] ?? currentStatus },
    { label: "Name", value: item.name || "—" },
    { label: "Email", value: item.email || "—" },
    { label: "Phone", value: item.phone || "—" },
    { label: "Property Address", value: item.address || "—" },
    { label: "Property Type", value: item.propertyType || "—" },
    { label: "Bedrooms", value: item.bedrooms || "—" },
    { label: "Condition", value: item.condition || "—" },
    { label: "Submitted", value: item.createdAt || "—" },
  ];
  if (item.updatedAt) {
    fields.push({ label: "Updated", value: item.updatedAt });
  }

  blocks.push({ type: "fields", fields });

  if (item.notes) {
    blocks.push(
      { type: "divider" },
      { type: "section", text: `Notes:\n${item.notes}` },
    );
  }

  blocks.push(
    { type: "divider" },
    {
      type: "actions",
      elements: VALUATION_STATUSES.map((status) => ({
        type: "button",
        action_id: "set_status",
        label: `Mark ${STATUS_LABELS[status]}`,
        style: currentStatus === status ? "primary" : "secondary",
        value: {
          id,
          status,
          ...(filterStatus ? { filterStatus } : {}),
        },
      })),
    },
    {
      type: "actions",
      elements: [
        {
          type: "button",
          action_id: "back_to_list",
          label: "← Back to list",
          style: "secondary",
          value: filterStatus ? { filterStatus } : {},
        },
        {
          type: "button",
          action_id: "delete_valuation",
          label: "Delete request",
          style: "danger",
          value: {
            id,
            ...(filterStatus ? { filterStatus } : {}),
          },
          confirm: {
            title: "Delete valuation request?",
            text: "This permanently removes the valuation request from storage and cannot be undone.",
            confirm: "Delete",
            deny: "Cancel",
            style: "danger",
          },
        },
      ],
    },
  );

  return blocks;
}

async function readCounts(store) {
  if (typeof store.count !== "function") return undefined;
  const [total, newCount] = await Promise.all([
    store.count(),
    store.count({ status: "new" }),
  ]);
  return { total, newCount };
}

async function loadListView(ctx, { filterStatus, cursor, banner } = {}) {
  const queryOptions = {
    orderBy: { createdAt: "desc" },
    limit: ADMIN_PAGE_SIZE,
    ...(filterStatus ? { where: { status: filterStatus } } : {}),
    ...(cursor ? { cursor } : {}),
  };
  const [result, counts] = await Promise.all([
    ctx.storage.valuations.query(queryOptions),
    readCounts(ctx.storage.valuations),
  ]);
  return {
    blocks: buildListBlocks(result, {
      filterStatus,
      counts,
      isPaginated: Boolean(cursor),
      banner,
    }),
  };
}

/** @type {import("emdash/plugin").SandboxedPlugin} */
export default {
  routes: {
    // Public: called by the injected /valuation page on form submit
    submit: {
      public: true,
      methods: ["POST"],
      handler: async (routeCtx, ctx) => {
        // EmDash pre-parses the POST body into routeCtx.input — do not call
        // routeCtx.request.json() as the body stream will already be consumed.
        if (!(await consumeRateLimit(ctx.storage.rate_limits, routeCtx.requestMeta?.ip, VALUATION_RATE_LIMIT))) {
          throw new PluginRouteError("RATE_LIMITED", "Too many requests. Please try again later.", 429);
        }

        const validation = validateValuationSubmission(routeCtx.input);
        if (!validation.ok) {
          // PluginRouteError carries the status through EmDash's route
          // dispatcher; a thrown Response is reported as a 500.
          throw new PluginRouteError("VALIDATION_ERROR", validation.message, 422);
        }

        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        await ctx.storage.valuations.put(id, {
          ...validation.value,
          status: "new",
          createdAt: new Date().toISOString(),
        });

        ctx.log.info("pwb-valuation: new request submitted", { id });
        return { success: true, id };
      },
    },

    // Admin-only: cursor-paginated JSON list for external tooling or integrations
    list: {
      methods: ["GET"],
      handler: async (routeCtx, ctx) => {
        const { limit, cursor, status } = parseListQuery(routeCtx.input);
        const queryOptions = {
          orderBy: { createdAt: "desc" },
          limit,
          ...(status ? { where: { status } } : {}),
          ...(cursor ? { cursor } : {}),
        };
        const result = await ctx.storage.valuations.query(queryOptions);
        return {
          items: result.items.map((item) => ({ id: item.id, ...item.data })),
          hasMore: Boolean(result.hasMore),
          nextCursor: result.hasMore ? (result.cursor ?? null) : null,
        };
      },
    },

    // Admin-only: update the workflow status of a valuation request
    status: {
      methods: ["POST", "PATCH"],
      handler: async (routeCtx, ctx) => {
        const body = isRecord(routeCtx.input) ? routeCtx.input : {};
        const id = parseIdParam(body.id);
        const status = typeof body.status === "string" ? body.status.trim() : "";

        if (!id) {
          throw new PluginRouteError("VALIDATION_ERROR", "id is required", 422);
        }
        if (!STATUS_SET.has(status)) {
          throw new PluginRouteError(
            "VALIDATION_ERROR",
            `status must be one of: ${VALUATION_STATUSES.join(", ")}`,
            422,
          );
        }

        const existing = await ctx.storage.valuations.get(id);
        if (!existing) {
          throw new PluginRouteError("NOT_FOUND", "Valuation request not found", 404);
        }

        const updated = {
          ...existing,
          status,
          updatedAt: new Date().toISOString(),
        };
        await ctx.storage.valuations.put(id, updated);
        ctx.log.info("pwb-valuation: status updated", { id, status });
        return { success: true, item: { id, ...updated } };
      },
    },

    // Admin-only: permanently delete a valuation request (retention / cleanup)
    delete: {
      methods: ["POST", "DELETE"],
      handler: async (routeCtx, ctx) => {
        const body = isRecord(routeCtx.input) ? routeCtx.input : {};
        const id = parseIdParam(body.id);
        if (!id) {
          throw new PluginRouteError("VALIDATION_ERROR", "id is required", 422);
        }

        const deleted = await ctx.storage.valuations.delete(id);
        if (!deleted) {
          throw new PluginRouteError("NOT_FOUND", "Valuation request not found", 404);
        }

        ctx.log.info("pwb-valuation: request deleted", { id });
        return { success: true, deleted: true, id };
      },
    },

    // Block Kit handler for the admin UI page
    admin: {
      handler: async (routeCtx, ctx) => {
        const interaction = isRecord(routeCtx.input) ? routeCtx.input : {};
        const actionId = typeof interaction.action_id === "string" ? interaction.action_id : "";
        const value = interaction.value;

        if (actionId === "filter_status") {
          const filterStatus = normalizeStatusFilter(value);
          return loadListView(ctx, { filterStatus });
        }

        if (actionId === "paginate_valuations") {
          const filterStatus = extractFilterFromBlockId(interaction.block_id);
          const cursor =
            isRecord(value) && typeof value.cursor === "string" && value.cursor.length > 0
              ? value.cursor
              : undefined;
          return loadListView(ctx, { filterStatus, cursor });
        }

        if (actionId === "view_valuation") {
          const id = parseIdParam(isRecord(value) ? value.id : value);
          const filterStatus = normalizeStatusFilter(isRecord(value) ? value.filterStatus : undefined);
          if (!id) {
            return loadListView(ctx, {
              filterStatus,
              banner: { variant: "error", title: "Invalid valuation request ID." },
            });
          }
          const existing = await ctx.storage.valuations.get(id);
          if (!existing) {
            return loadListView(ctx, {
              filterStatus,
              banner: { variant: "error", title: "Valuation request not found." },
            });
          }
          return { blocks: buildDetailBlocks(id, existing, { filterStatus }) };
        }

        if (actionId === "set_status") {
          const id = parseIdParam(isRecord(value) ? value.id : undefined);
          const nextStatus = normalizeStatusFilter(isRecord(value) ? value.status : undefined);
          const filterStatus = normalizeStatusFilter(isRecord(value) ? value.filterStatus : undefined);
          if (!id || !nextStatus) {
            return loadListView(ctx, {
              filterStatus,
              banner: { variant: "error", title: "Invalid status update request." },
            });
          }
          const existing = await ctx.storage.valuations.get(id);
          if (!existing) {
            return loadListView(ctx, {
              filterStatus,
              banner: { variant: "error", title: "Valuation request not found." },
            });
          }
          const updated = {
            ...existing,
            status: nextStatus,
            updatedAt: new Date().toISOString(),
          };
          await ctx.storage.valuations.put(id, updated);
          ctx.log.info("pwb-valuation: status updated", { id, status: nextStatus });
          return {
            blocks: buildDetailBlocks(id, updated, {
              filterStatus,
              banner: {
                variant: "default",
                title: `Status updated to ${STATUS_LABELS[nextStatus]}.`,
              },
            }),
          };
        }

        if (actionId === "delete_valuation") {
          const id = parseIdParam(isRecord(value) ? value.id : value);
          const filterStatus = normalizeStatusFilter(isRecord(value) ? value.filterStatus : undefined);
          if (!id) {
            return loadListView(ctx, {
              filterStatus,
              banner: { variant: "error", title: "Invalid valuation request ID." },
            });
          }
          const deleted = await ctx.storage.valuations.delete(id);
          if (!deleted) {
            return loadListView(ctx, {
              filterStatus,
              banner: { variant: "error", title: "Valuation request was already deleted." },
            });
          }
          ctx.log.info("pwb-valuation: request deleted", { id });
          return loadListView(ctx, {
            filterStatus,
            banner: { variant: "default", title: "Valuation request deleted." },
          });
        }

        if (actionId === "back_to_list") {
          const filterStatus = normalizeStatusFilter(isRecord(value) ? value.filterStatus : undefined);
          return loadListView(ctx, { filterStatus });
        }

        return loadListView(ctx);
      },
    },
  },
};
