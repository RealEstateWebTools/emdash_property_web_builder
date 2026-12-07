import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PluginRouteError } from 'emdash'
import plugin, {
  ALLOWED_BEDROOMS,
  ALLOWED_CONDITIONS,
  ALLOWED_PROPERTY_TYPES,
  VALUATION_LIMITS,
  VALUATION_STATUSES,
  buildDetailBlocks,
  buildListBlocks,
  buildValuationRows,
} from './sandbox-entry.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeMockCtx(storedItems = [], { hasMore = false, cursor = undefined } = {}) {
  const byId = new Map(storedItems.map((item) => [item.id, { ...item.data }]))
  return {
    storage: {
      valuations: {
        get: vi.fn(async (id) => (byId.has(id) ? { ...byId.get(id) } : null)),
        put: vi.fn(async (id, data) => {
          byId.set(id, { ...data })
        }),
        delete: vi.fn(async (id) => byId.delete(id)),
        count: vi.fn(async (where) => {
          if (!where) return byId.size
          let n = 0
          for (const data of byId.values()) {
            if (Object.entries(where).every(([k, v]) => data[k] === v)) n += 1
          }
          return n
        }),
        query: vi.fn().mockResolvedValue({
          items: storedItems,
          hasMore,
          ...(cursor !== undefined ? { cursor } : {}),
        }),
      },
      rate_limits: {
        compareAndSet: vi.fn().mockResolvedValue({ applied: true }),
        updateIf: vi.fn().mockResolvedValue({ applied: true }),
        query: vi.fn().mockResolvedValue({ items: [], hasMore: false }),
        deleteMany: vi.fn().mockResolvedValue(0),
      },
    },
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  }
}

function makeRouteCtx(input, requestMeta) {
  return requestMeta ? { input, requestMeta } : { input }
}

// EmDash maps a thrown PluginRouteError to its HTTP status; a thrown Response
// is reported as a generic 500, so handlers must use PluginRouteError.
async function expectThrowsResponse(fn, expectedStatus) {
  try {
    await fn()
    expect.fail('Expected handler to throw a PluginRouteError')
  } catch (err) {
    expect(err).toBeInstanceOf(PluginRouteError)
    expect(err.status).toBe(expectedStatus)
    return { error: err.message, code: err.code }
  }
}

// ---------------------------------------------------------------------------
// buildValuationRows
// ---------------------------------------------------------------------------

describe('buildValuationRows', () => {
  it('maps storage items to display fields and a Manage button element', () => {
    const items = [
      {
        id: 'abc',
        data: {
          name: 'Jane Smith',
          email: 'jane@example.com',
          phone: '+1 555 000',
          address: '123 Main St',
          propertyType: 'villa',
          bedrooms: '4',
          condition: 'good',
          status: 'new',
          createdAt: '2024-01-01T00:00:00Z',
        },
      },
    ]
    const rows = buildValuationRows(items, 'new')
    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe('Jane Smith')
    expect(rows[0].email).toBe('jane@example.com')
    expect(rows[0].status).toBe('new')
    expect(rows[0].actions).toEqual({
      type: 'button',
      action_id: 'view_valuation',
      label: 'Manage',
      style: 'secondary',
      value: { id: 'abc', filterStatus: 'new' },
    })
  })

  it('falls back to em-dash for missing fields', () => {
    const rows = buildValuationRows([{ id: 'x', data: {} }])
    expect(rows[0].name).toBe('—')
    expect(rows[0].email).toBe('—')
    expect(rows[0].phone).toBe('—')
    expect(rows[0].address).toBe('—')
    expect(rows[0].status).toBe('new')
  })

  it('returns an empty array for empty input', () => {
    expect(buildValuationRows([])).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// buildListBlocks & buildDetailBlocks
// ---------------------------------------------------------------------------

describe('buildListBlocks', () => {
  it('returns empty-state message and status filters when there are no items', () => {
    const blocks = buildListBlocks({ items: [], hasMore: false })
    expect(blocks.some((b) => b.type === 'actions')).toBe(true)
    const section = blocks.find((b) => b.type === 'section')
    expect(section.text).toMatch(/no valuation/i)
  })

  it('returns a valid cursor-paginated table block when there are items', () => {
    const items = [
      {
        id: '1',
        data: {
          name: 'Alice',
          email: 'alice@example.com',
          phone: '',
          address: '1 High St',
          status: 'new',
          createdAt: '2024-06-01T00:00:00Z',
        },
      },
    ]
    const blocks = buildListBlocks({ items, hasMore: true, cursor: 'cur-2' }, { filterStatus: 'new' })
    const table = blocks.find((b) => b.type === 'table')
    expect(table).toBeDefined()
    expect(table.block_id).toBe('valuations-table:new')
    expect(table.page_action_id).toBe('paginate_valuations')
    expect(table.next_cursor).toBe('cur-2')
    expect(table.rows).toHaveLength(1)
    expect(table.rows[0].name).toBe('Alice')
    expect(table.columns.some((c) => c.key === 'actions' && c.format === 'element')).toBe(true)
  })

  it('omits next_cursor when hasMore is false', () => {
    const items = [
      { id: '1', data: { status: 'new', name: 'A', email: 'a@x.com', address: '1 St', createdAt: '' } },
    ]
    const blocks = buildListBlocks({ items, hasMore: false, cursor: 'stale' })
    const table = blocks.find((b) => b.type === 'table')
    expect(table.next_cursor).toBeUndefined()
  })

  it('includes a stats block showing total and new counts', () => {
    const items = [
      { id: '1', data: { status: 'new', name: 'A', email: 'a@x.com', address: '1 St', createdAt: '' } },
      { id: '2', data: { status: 'reviewed', name: 'B', email: 'b@x.com', address: '2 St', createdAt: '' } },
    ]
    const blocks = buildListBlocks({ items, hasMore: false })
    const stats = blocks.find((b) => b.type === 'stats')
    expect(stats).toBeDefined()
    expect(stats.items.find((s) => s.label === 'Total').value).toBe('2')
    expect(stats.items.find((s) => s.label === 'New').value).toBe('1')
  })

  it('uses global counts when supplied', () => {
    const items = [
      { id: '1', data: { status: 'reviewed', name: 'A', email: 'a@x.com', address: '1 St', createdAt: '' } },
    ]
    const blocks = buildListBlocks({ items, hasMore: true, cursor: 'c1' }, { counts: { total: 140, newCount: 12 } })
    const stats = blocks.find((b) => b.type === 'stats')
    expect(stats.items.find((s) => s.label === 'Total').value).toBe('140')
    expect(stats.items.find((s) => s.label === 'New').value).toBe('12')
  })
})

describe('buildDetailBlocks', () => {
  it('renders item fields, status actions, back button, and confirmed danger delete button', () => {
    const blocks = buildDetailBlocks(
      'val-1',
      {
        name: 'Jane Smith',
        email: 'jane@example.com',
        phone: '+34 600 000 000',
        address: '123 Main St',
        propertyType: 'villa',
        bedrooms: '4',
        condition: 'excellent',
        notes: 'Sea views from terrace',
        status: 'new',
        createdAt: '2026-01-01T10:00:00Z',
      },
      { filterStatus: 'new' },
    )

    const fieldsBlock = blocks.find((b) => b.type === 'fields')
    expect(fieldsBlock.fields.find((f) => f.label === 'Address' || f.label === 'Property Address').value).toBe('123 Main St')
    expect(blocks.some((b) => b.type === 'section' && b.text.includes('Sea views from terrace'))).toBe(true)

    const actionButtons = blocks.filter((b) => b.type === 'actions').flatMap((b) => b.elements)
    const statusButtons = actionButtons.filter((e) => e.action_id === 'set_status')
    expect(statusButtons).toHaveLength(VALUATION_STATUSES.length)

    const deleteButton = actionButtons.find((e) => e.action_id === 'delete_valuation')
    expect(deleteButton.style).toBe('danger')
    expect(deleteButton.confirm).toMatchObject({ style: 'danger' })
  })
})

// ---------------------------------------------------------------------------
// submit route
// ---------------------------------------------------------------------------

describe('submit route', () => {
  let ctx

  beforeEach(() => {
    ctx = makeMockCtx()
  })

  it('stores a valid submission, returns success, and does NOT log visitor PII', async () => {
    const routeCtx = makeRouteCtx({
      name: 'Jane Smith',
      email: 'jane@example.com',
      phone: '+1 555 000 0000',
      address: '123 Main St, Marbella',
      property_type: 'villa',
      bedrooms: '4',
      condition: 'good',
      notes: 'Three bed preferred\nSouth-facing garden',
    })

    const result = await plugin.routes.submit.handler(routeCtx, ctx)

    expect(result.success).toBe(true)
    expect(typeof result.id).toBe('string')
    expect(result.id.length).toBeGreaterThan(0)

    expect(ctx.storage.valuations.put).toHaveBeenCalledOnce()
    const [, stored] = ctx.storage.valuations.put.mock.calls[0]
    expect(stored.name).toBe('Jane Smith')
    expect(stored.email).toBe('jane@example.com')
    expect(stored.propertyType).toBe('villa')
    expect(stored.bedrooms).toBe('4')
    expect(stored.condition).toBe('good')
    expect(stored.status).toBe('new')
    expect(stored.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}/)

    expect(ctx.log.info).toHaveBeenCalledWith('pwb-valuation: new request submitted', { id: result.id })
    const loggedJson = JSON.stringify(ctx.log.info.mock.calls)
    expect(loggedJson).not.toContain('jane@example.com')
    expect(loggedJson).not.toContain('Jane Smith')
    expect(loggedJson).not.toContain('123 Main St')
  })

  it('trims whitespace from all fields before storing', async () => {
    const routeCtx = makeRouteCtx({
      name: '  Jane Smith  ',
      email: '  jane@example.com  ',
      address: '  123 Main St  ',
    })

    await plugin.routes.submit.handler(routeCtx, ctx)

    const [, stored] = ctx.storage.valuations.put.mock.calls[0]
    expect(stored.name).toBe('Jane Smith')
    expect(stored.email).toBe('jane@example.com')
    expect(stored.address).toBe('123 Main St')
  })

  it('accepts every documented enum value for property_type, bedrooms, and condition', async () => {
    for (const property_type of ALLOWED_PROPERTY_TYPES) {
      const res = await plugin.routes.submit.handler(
        makeRouteCtx({ name: 'Jane', email: 'jane@example.com', address: '1 St', property_type }),
        ctx,
      )
      expect(res.success).toBe(true)
    }
    for (const bedrooms of ALLOWED_BEDROOMS) {
      const res = await plugin.routes.submit.handler(
        makeRouteCtx({ name: 'Jane', email: 'jane@example.com', address: '1 St', bedrooms }),
        ctx,
      )
      expect(res.success).toBe(true)
    }
    for (const condition of ALLOWED_CONDITIONS) {
      const res = await plugin.routes.submit.handler(
        makeRouteCtx({ name: 'Jane', email: 'jane@example.com', address: '1 St', condition }),
        ctx,
      )
      expect(res.success).toBe(true)
    }
  })

  it('phone, selects, and notes are optional — accepts submission without them', async () => {
    const routeCtx = makeRouteCtx({
      name: 'Jane',
      email: 'jane@example.com',
      address: '123 Main St',
    })

    const result = await plugin.routes.submit.handler(routeCtx, ctx)
    expect(result.success).toBe(true)
  })

  it('rejects missing or whitespace-only required fields with 422', async () => {
    for (const payload of [
      { email: 'jane@example.com', address: '123 St' },
      { name: '   ', email: 'jane@example.com', address: '123 St' },
      { name: 'Jane', address: '123 St' },
      { name: 'Jane', email: 'jane@example.com' },
      { name: 42, email: null, address: undefined },
      null,
    ]) {
      const body = await expectThrowsResponse(
        () => plugin.routes.submit.handler(makeRouteCtx(payload), ctx),
        422,
      )
      expect(body.error).toMatch(/required/i)
    }
  })

  it('rejects malformed email addresses with 422', async () => {
    const invalidEmails = [
      'not-an-email',
      'jane@localhost',
      'jane @example.com',
      'jane..doe@example.com',
      'jane@.example.com',
      'jane@example.com.',
      `${'a'.repeat(65)}@example.com`,
      `${'a'.repeat(60)}@${'b'.repeat(200)}.com`,
      'jane@example.com\r\nBcc: evil@example.com',
    ]
    for (const email of invalidEmails) {
      const body = await expectThrowsResponse(
        () => plugin.routes.submit.handler(makeRouteCtx({ name: 'Jane', email, address: '123 St' }), ctx),
        422,
      )
      expect(body.error).toMatch(/email/i)
    }
  })

  it('rejects fields exceeding maximum length or containing control characters with 422', async () => {
    await expectThrowsResponse(
      () => plugin.routes.submit.handler(makeRouteCtx({
        name: 'a'.repeat(VALUATION_LIMITS.name + 1),
        email: 'jane@example.com',
        address: '123 St',
      }), ctx),
      422,
    )
    await expectThrowsResponse(
      () => plugin.routes.submit.handler(makeRouteCtx({
        name: 'Jane\nInjected',
        email: 'jane@example.com',
        address: '123 St',
      }), ctx),
      422,
    )
    await expectThrowsResponse(
      () => plugin.routes.submit.handler(makeRouteCtx({
        name: 'Jane',
        email: 'jane@example.com',
        phone: '1'.repeat(VALUATION_LIMITS.phone + 1),
        address: '123 St',
      }), ctx),
      422,
    )
    await expectThrowsResponse(
      () => plugin.routes.submit.handler(makeRouteCtx({
        name: 'Jane',
        email: 'jane@example.com',
        address: 'a'.repeat(VALUATION_LIMITS.address + 1),
      }), ctx),
      422,
    )
    await expectThrowsResponse(
      () => plugin.routes.submit.handler(makeRouteCtx({
        name: 'Jane',
        email: 'jane@example.com',
        address: '123 St',
        notes: 'x'.repeat(VALUATION_LIMITS.notes + 1),
      }), ctx),
      422,
    )
    await expectThrowsResponse(
      () => plugin.routes.submit.handler(makeRouteCtx({
        name: 'Jane',
        email: 'jane@example.com',
        address: '123 St',
        notes: 'bad\0null',
      }), ctx),
      422,
    )
  })

  it('rejects invalid enumerated values with 422', async () => {
    const badType = await expectThrowsResponse(
      () => plugin.routes.submit.handler(makeRouteCtx({
        name: 'Jane',
        email: 'jane@example.com',
        address: '123 St',
        property_type: 'castle',
      }), ctx),
      422,
    )
    expect(badType.error).toMatch(/property_type/i)

    const badBeds = await expectThrowsResponse(
      () => plugin.routes.submit.handler(makeRouteCtx({
        name: 'Jane',
        email: 'jane@example.com',
        address: '123 St',
        bedrooms: '99',
      }), ctx),
      422,
    )
    expect(badBeds.error).toMatch(/bedrooms/i)

    const badCondition = await expectThrowsResponse(
      () => plugin.routes.submit.handler(makeRouteCtx({
        name: 'Jane',
        email: 'jane@example.com',
        address: '123 St',
        condition: 'demolished',
      }), ctx),
      422,
    )
    expect(badCondition.error).toMatch(/condition/i)
  })
})

// ---------------------------------------------------------------------------
// list route (cursor pagination + filtering)
// ---------------------------------------------------------------------------

describe('list route', () => {
  it('returns items with id spread, hasMore, and nextCursor', async () => {
    const stored = [
      { id: 'abc123', data: { name: 'Jane', email: 'jane@x.com', status: 'new', createdAt: '' } },
    ]
    const ctx = makeMockCtx(stored, { hasMore: true, cursor: 'cursor-page-2' })

    const result = await plugin.routes.list.handler(makeRouteCtx({}), ctx)

    expect(result.items).toHaveLength(1)
    expect(result.items[0].id).toBe('abc123')
    expect(result.items[0].name).toBe('Jane')
    expect(result.hasMore).toBe(true)
    expect(result.nextCursor).toBe('cursor-page-2')
    expect(ctx.storage.valuations.query).toHaveBeenCalledWith({
      orderBy: { createdAt: 'desc' },
      limit: 50,
    })
  })

  it('passes cursor, limit, and status filter to storage query', async () => {
    const ctx = makeMockCtx([], { hasMore: false })
    const result = await plugin.routes.list.handler(
      makeRouteCtx({ cursor: 'tok-9', limit: '25', status: 'contacted' }),
      ctx,
    )

    expect(ctx.storage.valuations.query).toHaveBeenCalledWith({
      orderBy: { createdAt: 'desc' },
      limit: 25,
      where: { status: 'contacted' },
      cursor: 'tok-9',
    })
    expect(result.nextCursor).toBeNull()
  })

  it('rejects invalid limit, status, or cursor with 422', async () => {
    const ctx = makeMockCtx([])
    await expectThrowsResponse(() => plugin.routes.list.handler(makeRouteCtx({ limit: '0' }), ctx), 422)
    await expectThrowsResponse(() => plugin.routes.list.handler(makeRouteCtx({ limit: '101' }), ctx), 422)
    await expectThrowsResponse(() => plugin.routes.list.handler(makeRouteCtx({ limit: 'abc' }), ctx), 422)
    await expectThrowsResponse(() => plugin.routes.list.handler(makeRouteCtx({ status: 'bogus' }), ctx), 422)
    await expectThrowsResponse(() => plugin.routes.list.handler(makeRouteCtx({ cursor: 123 }), ctx), 422)
  })
})

// ---------------------------------------------------------------------------
// status & delete routes
// ---------------------------------------------------------------------------

describe('status route', () => {
  it('updates status, sets updatedAt, and logs only id and status', async () => {
    const ctx = makeMockCtx([
      {
        id: 'val-1',
        data: {
          name: 'Jane',
          email: 'jane@example.com',
          address: '1 St',
          status: 'new',
          createdAt: '2026-01-01T00:00:00Z',
        },
      },
    ])

    const res = await plugin.routes.status.handler(makeRouteCtx({ id: 'val-1', status: 'contacted' }), ctx)
    expect(res.success).toBe(true)
    expect(res.item.status).toBe('contacted')
    expect(res.item.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}/)
    expect(ctx.storage.valuations.put).toHaveBeenCalledWith(
      'val-1',
      expect.objectContaining({ status: 'contacted', email: 'jane@example.com' }),
    )
    expect(ctx.log.info).toHaveBeenCalledWith('pwb-valuation: status updated', { id: 'val-1', status: 'contacted' })
  })

  it('returns 404 when valuation request does not exist', async () => {
    const ctx = makeMockCtx([])
    await expectThrowsResponse(
      () => plugin.routes.status.handler(makeRouteCtx({ id: 'missing', status: 'reviewed' }), ctx),
      404,
    )
  })

  it('rejects missing id or unknown status with 422', async () => {
    const ctx = makeMockCtx([])
    await expectThrowsResponse(() => plugin.routes.status.handler(makeRouteCtx({ status: 'reviewed' }), ctx), 422)
    await expectThrowsResponse(() => plugin.routes.status.handler(makeRouteCtx({ id: 'val-1', status: 'spam' }), ctx), 422)
  })
})

describe('delete route', () => {
  it('deletes an existing valuation request and logs only id', async () => {
    const ctx = makeMockCtx([
      { id: 'val-1', data: { name: 'Jane', email: 'jane@example.com', address: '1 St', status: 'new' } },
    ])

    const res = await plugin.routes.delete.handler(makeRouteCtx({ id: 'val-1' }), ctx)
    expect(res).toEqual({ success: true, deleted: true, id: 'val-1' })
    expect(ctx.storage.valuations.delete).toHaveBeenCalledWith('val-1')
    expect(ctx.log.info).toHaveBeenCalledWith('pwb-valuation: request deleted', { id: 'val-1' })
  })

  it('returns 404 when valuation request does not exist', async () => {
    const ctx = makeMockCtx([])
    await expectThrowsResponse(() => plugin.routes.delete.handler(makeRouteCtx({ id: 'missing' }), ctx), 404)
  })

  it('rejects missing id with 422', async () => {
    const ctx = makeMockCtx([])
    await expectThrowsResponse(() => plugin.routes.delete.handler(makeRouteCtx({}), ctx), 422)
  })
})

// ---------------------------------------------------------------------------
// admin route (Block Kit workflows)
// ---------------------------------------------------------------------------

describe('admin route', () => {
  it('returns a blocks array and queries storage ordered by createdAt desc with limit 50', async () => {
    const ctx = makeMockCtx([])
    const result = await plugin.routes.admin.handler(makeRouteCtx({}), ctx)
    expect(Array.isArray(result.blocks)).toBe(true)
    expect(ctx.storage.valuations.query).toHaveBeenCalledWith({
      orderBy: { createdAt: 'desc' },
      limit: 50,
    })
  })

  it('handles cursor pagination and preserves status filter from block_id', async () => {
    const ctx = makeMockCtx(
      [{ id: 'val-51', data: { name: 'Bob', email: 'bob@x.com', address: '2 St', status: 'reviewed', createdAt: '' } }],
      { hasMore: false },
    )

    const result = await plugin.routes.admin.handler(
      makeRouteCtx({
        type: 'block_action',
        action_id: 'paginate_valuations',
        block_id: 'valuations-table:reviewed',
        value: { cursor: 'cur-page-2' },
      }),
      ctx,
    )

    expect(ctx.storage.valuations.query).toHaveBeenCalledWith({
      orderBy: { createdAt: 'desc' },
      limit: 50,
      where: { status: 'reviewed' },
      cursor: 'cur-page-2',
    })
    const buttons = result.blocks.filter((b) => b.type === 'actions').flatMap((b) => b.elements)
    expect(buttons.some((btn) => btn.label === '← First page' && btn.value === 'reviewed')).toBe(true)
  })

  it('filters by status via filter_status action', async () => {
    const ctx = makeMockCtx([])
    await plugin.routes.admin.handler(
      makeRouteCtx({ type: 'block_action', action_id: 'filter_status', value: 'contacted' }),
      ctx,
    )
    expect(ctx.storage.valuations.query).toHaveBeenCalledWith({
      orderBy: { createdAt: 'desc' },
      limit: 50,
      where: { status: 'contacted' },
    })
  })

  it('opens detail view, updates status, and deletes a valuation request', async () => {
    const ctx = makeMockCtx([
      {
        id: 'val-1',
        data: {
          name: 'Jane',
          email: 'jane@example.com',
          address: '1 St',
          status: 'new',
          createdAt: '2026-01-01T00:00:00Z',
        },
      },
    ])

    const detail = await plugin.routes.admin.handler(
      makeRouteCtx({ type: 'block_action', action_id: 'view_valuation', value: { id: 'val-1' } }),
      ctx,
    )
    expect(detail.blocks[0].text).toContain('Jane')

    const updated = await plugin.routes.admin.handler(
      makeRouteCtx({ type: 'block_action', action_id: 'set_status', value: { id: 'val-1', status: 'completed' } }),
      ctx,
    )
    expect(ctx.storage.valuations.put).toHaveBeenCalledWith(
      'val-1',
      expect.objectContaining({ status: 'completed' }),
    )
    expect(updated.blocks.some((b) => b.type === 'banner' && b.title.includes('Completed'))).toBe(true)

    const afterDelete = await plugin.routes.admin.handler(
      makeRouteCtx({ type: 'block_action', action_id: 'delete_valuation', value: { id: 'val-1' } }),
      ctx,
    )
    expect(ctx.storage.valuations.delete).toHaveBeenCalledWith('val-1')
    expect(afterDelete.blocks.some((b) => b.type === 'banner' && /deleted/i.test(b.title))).toBe(true)
  })

  it('returns an error banner cleanly when viewing or deleting a missing valuation', async () => {
    const ctx = makeMockCtx([])
    const viewRes = await plugin.routes.admin.handler(
      makeRouteCtx({ type: 'block_action', action_id: 'view_valuation', value: { id: 'nope' } }),
      ctx,
    )
    expect(viewRes.blocks.some((b) => b.type === 'banner' && b.variant === 'error')).toBe(true)

    const delRes = await plugin.routes.admin.handler(
      makeRouteCtx({ type: 'block_action', action_id: 'delete_valuation', value: { id: 'nope' } }),
      ctx,
    )
    expect(delRes.blocks.some((b) => b.type === 'banner' && b.variant === 'error')).toBe(true)
  })
})
