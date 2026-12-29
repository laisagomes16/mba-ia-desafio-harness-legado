import { Router } from 'express'
import type { Services } from '../../services'
import { asyncHandler } from '../errors'
import { requireAuth, requireRole } from '../middlewares/auth'

export function statsRoutes({ stats }: Pick<Services, 'stats'>) {
  const router = Router()

  router.get(
    '/',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      res.json(await stats.summary())
    }),
  )

  return router
}
