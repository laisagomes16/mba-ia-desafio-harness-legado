import { describe, expect, it } from 'vitest'
import { StatsService } from './stats-service'

describe('StatsService', () => {
  it('preenche com zero o que não veio e conta sem triagem à parte', async () => {
    const service = new StatsService({
      countByStatus: async () => [{ value: 'open', count: 3 }],
      countByCategory: async () => [
        { value: 'billing', count: 1 },
        { value: null, count: 2 },
      ],
      countByPriority: async () => [
        { value: 'urgent', count: 1 },
        { value: null, count: 2 },
      ],
    })
    expect(await service.summary()).toEqual({
      byStatus: { open: 3, in_progress: 0, resolved: 0 },
      byCategory: { billing: 1, technical: 0, account: 0, other: 0, untriaged: 2 },
      byPriority: { low: 0, medium: 0, high: 0, urgent: 1, untriaged: 2 },
    })
  })
})
