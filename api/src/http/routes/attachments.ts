import { Router } from 'express'
import type { Services } from '../../services'
import { asyncHandler } from '../errors'
import { currentUser, requireAuth } from '../middlewares/auth'

export function attachmentRoutes({ attachments }: Pick<Services, 'attachments'>) {
  const router = Router()

  router.get(
    '/:id/download',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { attachment, dir } = await attachments.getForDownload(currentUser(res), req.params.id)
      const asciiName = attachment.originalName.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')
      res.setHeader('Content-Type', attachment.mimeType)
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(attachment.originalName)}`,
      )
      // Com root, o Express só recusa ponto no nome do arquivo. Com o caminho absoluto ele responderia
      // 404 quando qualquer pasta acima começa com ponto (.balcao/, .worktrees/).
      res.sendFile(attachment.storedName, { root: dir })
    }),
  )

  return router
}
