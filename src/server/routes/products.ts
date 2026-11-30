import { Elysia, t } from 'elysia'
import { db } from '../context'
import { notFound } from '../errors'
import {
  createCategory,
  createProduct,
  deleteCategory,
  findByCode,
  getProduct,
  getProductImage,
  listCategories,
  listProducts,
  removeProductImage,
  renameCategory,
  setProductImage,
  updateProduct,
} from '../services/products'
import type { Product, UserInfo } from '../../shared/types'
import { guard } from './guard'

/** staff never see cost prices: with the cost you can work out the shop's profit */
export const hideCost = (user: UserInfo, product: Product): Product => (user.role === 'owner' ? product : { ...product, cost: 0 })

const money = t.Integer({ minimum: 0, maximum: 100_000_000 })
const id = t.String({ maxLength: 64 })

const productFields = {
  name: t.String({ minLength: 1, maxLength: 120 }),
  code: t.Optional(t.Union([t.String({ maxLength: 120 }), t.Null()])),
  categoryId: t.Optional(t.Union([id, t.Null()])),
  unit: t.Optional(t.String({ maxLength: 20 })),
  price: money,
  cost: t.Optional(money),
  minStock: t.Optional(t.Integer({ minimum: 0, maximum: 1_000_000 })),
  active: t.Optional(t.Boolean()),
}

export const productRoutes = new Elysia({ prefix: '/api' })
  .use(guard)
  .guard({ auth: true }, (app) =>
    app
      .get('/products', async ({ query, user }) => (await listProducts(db(), query)).map((p) => hideCost(user, p)), {
        query: t.Object({
          q: t.Optional(t.String({ maxLength: 100 })),
          categoryId: t.Optional(id),
          status: t.Optional(t.Union([t.Literal('active'), t.Literal('inactive'), t.Literal('low'), t.Literal('all')])),
        }),
      })
      .get('/products/lookup', async ({ query, user }) => {
        const product = await findByCode(db(), query.code)
        return { product: product && hideCost(user, product) }
      }, {
        query: t.Object({ code: t.String({ minLength: 1, maxLength: 120 }) }),
      })
      .get('/products/:id', async ({ params, user }) => hideCost(user, await getProduct(db(), params.id)))
      .post('/products', ({ body, user }) => createProduct(db(), body, user.name), {
        owner: true,
        body: t.Object({ ...productFields, initialStock: t.Optional(t.Integer({ minimum: 0, maximum: 1_000_000 })) }),
      })
      .patch('/products/:id', ({ params, body }) => updateProduct(db(), params.id, body), {
        owner: true,
        body: t.Partial(t.Object(productFields)),
      })
      .put('/products/:id/image', async ({ params, body }) => setProductImage(db(), params.id, new Uint8Array(await body.image.arrayBuffer())), {
        owner: true,
        body: t.Object({ image: t.File({ maxSize: '2m' }) }),
      })
      .delete('/products/:id/image', ({ params }) => removeProductImage(db(), params.id), { owner: true })
      .get('/products/:id/image', async ({ params }) => {
        const image = await getProductImage(db(), params.id)
        if (!image) throw notFound('สินค้านี้ไม่มีรูป')
        return new Response(image.bytes, {
          headers: {
            'content-type': image.type,
            // the URL contains ?v=imageVersion, so the browser may keep it forever
            'cache-control': 'private, max-age=31536000, immutable',
            'x-content-type-options': 'nosniff',
          },
        })
      })
      .get('/categories', () => listCategories(db()))
      .post('/categories', ({ body }) => createCategory(db(), body.name), {
        owner: true,
        body: t.Object({ name: t.String({ minLength: 1, maxLength: 60 }) }),
      })
      .patch('/categories/:id', ({ params, body }) => renameCategory(db(), params.id, body.name), {
        owner: true,
        body: t.Object({ name: t.String({ minLength: 1, maxLength: 60 }) }),
      })
      .delete(
        '/categories/:id',
        async ({ params }) => {
          await deleteCategory(db(), params.id)
          return { ok: true }
        },
        { owner: true },
      ),
  )
